import type { SupabaseClient } from "@supabase/supabase-js";
import { emailsForUsers, serviceClient } from "./supabase/service";
import type { ScoreBoard, ScoreReason, ScoreSnapshot, TeamTotal } from "./scores";

/**
 * Datos del marcador público. Se leen con la clave de servidor para no abrir las
 * tablas a visitantes; solo salen totales y motivos, nunca notas ni quién anotó.
 */
export async function loadBoard(): Promise<ScoreBoard | null> {
  const client = serviceClient();
  if (!client) return null;
  const [totals, recent] = await Promise.all([
    client.from("score_totals").select("id,name,color,total").order("id"),
    client
      .from("score_entries")
      .select("id,team_id,points,reason,created_at")
      .is("voided_at", null)
      .order("created_at", { ascending: false })
      .limit(6),
  ]);
  if (totals.error || recent.error) return null;
  return {
    teams: totals.data as TeamTotal[],
    recent: recent.data.map((e) => ({
      id: e.id,
      teamId: e.team_id,
      points: e.points,
      reason: e.reason as ScoreReason,
      at: e.created_at,
    })),
  };
}

export type ScorerAccess = { id: string; name: string };

/**
 * Persona dueña de un enlace para anotar, o null si no existe o fue desactivado.
 * Si la base falla lanza error: no debe confundirse una caída con un enlace desactivado.
 */
export async function findScorer(client: SupabaseClient, token: string): Promise<ScorerAccess | null> {
  if (!/^[\w-]{32,64}$/.test(token)) return null;
  const { data, error } = await client.from("score_scorers").select("id,name").eq("token", token).is("revoked_at", null).maybeSingle();
  if (error) throw new Error("No se pudo comprobar el enlace");
  return data;
}

type EntryRow = {
  request_id: string;
  team_id: number;
  points: number;
  reason: string;
  note: string | null;
  created_at: string;
  actor_id: string | null;
  scorer_id: string | null;
  voided_at: string | null;
  score_scorers: { name: string } | null;
};

/**
 * Totales y últimas anotaciones para quien anota. Con `scorerId` (enlace personal) solo
 * puede anular lo suyo y no ve correos; sin él (admin) puede anular todo.
 */
export async function loadSnapshot(client: SupabaseClient, scorerId?: string): Promise<ScoreSnapshot> {
  const at = new Date().toISOString();
  const [totals, entries] = await Promise.all([
    client.from("score_totals").select("id,name,color,total").order("id"),
    client
      .from("score_entries")
      .select("request_id,team_id,points,reason,note,created_at,actor_id,scorer_id,voided_at,score_scorers(name)")
      .order("created_at", { ascending: false })
      .limit(40),
  ]);
  if (totals.error || entries.error) throw new Error("No se pudo leer el puntaje");
  const rows = entries.data as unknown as EntryRow[];
  const emails = scorerId ? new Map<string, string>() : await emailsForUsers(rows.flatMap((e) => e.actor_id ?? []));
  return {
    at,
    teams: totals.data as TeamTotal[],
    entries: rows.map((e) => ({
      id: e.request_id,
      teamId: e.team_id,
      points: e.points,
      reason: e.reason as ScoreReason,
      note: e.note,
      at: e.created_at,
      by: e.score_scorers?.name ?? emails.get(e.actor_id ?? "") ?? "Administración",
      voided: Boolean(e.voided_at),
      canVoid: !e.voided_at && (!scorerId || e.scorer_id === scorerId),
    })),
  };
}
