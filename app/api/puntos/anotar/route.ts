import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isRequestId, MAX_SYNC, parseScoreAdd, type SyncRequest, type SyncResponse } from "@/utils/scores";
import { findScorer, loadSnapshot } from "@/utils/scores-server";
import { createClient } from "@/utils/supabase/server";
import { serviceClient } from "@/utils/supabase/service";

export const dynamic = "force-dynamic";

const fail = (error: string, status: number) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

type Who = { client: SupabaseClient; scorerId?: string; userId?: string };

async function identify(token: string | undefined): Promise<Who | null> {
  if (token !== undefined) {
    const client = serviceClient();
    if (!client) throw new Error("Falta la clave de servidor");
    const scorer = await findScorer(client, String(token));
    return scorer && { client, scorerId: scorer.id };
  }
  const client = createClient(await cookies());
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user) return null;
  const { data } = await client.from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle();
  return data ? { client, userId: user.id } : null;
}

/**
 * Recibe lo que el celular tenga pendiente y devuelve el puntaje al día. Es una ruta y no
 * una Server Action porque una página guardada sin internet debe poder subir sus datos
 * aunque mientras tanto se haya publicado otra versión del sitio.
 * Se puede repetir sin riesgo: cada anotación lleva su id y no entra dos veces.
 */
export async function POST(request: Request) {
  // Exigir JSON obliga a otros sitios a pasar por CORS: no pueden usar la sesión del admin.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail("Formato no válido.", 415);
  const body = (await request.json().catch(() => null)) as SyncRequest | null;
  if (!body || !Array.isArray(body.adds) || !Array.isArray(body.voids) || body.adds.length + body.voids.length > MAX_SYNC)
    return fail("Datos no válidos.", 400);

  try {
    const who = await identify(body.token);
    if (!who)
      return fail(body.token === undefined ? "Tu sesión venció. Vuelve a entrar al panel." : "Este enlace fue desactivado. Pide uno nuevo al equipo.", 401);
    const { client, scorerId, userId } = who;

    const now = Date.now();
    const rejected: string[] = [];
    const rows = body.adds.flatMap((add) => {
      const row = parseScoreAdd(add, now);
      if (!row) rejected.push(String(add?.id));
      return row ? [{ ...row, ...(scorerId ? { scorer_id: scorerId } : { actor_id: userId }) }] : [];
    });
    const insert = (list: typeof rows) =>
      client.from("score_entries").upsert(list, { onConflict: "request_id", ignoreDuplicates: true });
    if (rows.length && (await insert(rows)).error) {
      // Una anotación mala no debe trabar a las demás: se separa la que la base rechaza (23xxx).
      for (const row of rows) {
        const { error } = await insert([row]);
        if (error?.code?.startsWith("23")) rejected.push(row.request_id);
        else if (error) throw error;
      }
    }

    const voids = body.voids.filter(isRequestId);
    if (voids.length) {
      let query = client
        .from("score_entries")
        .update({ voided_at: new Date(now).toISOString(), voided_by: userId ?? null })
        .in("request_id", voids)
        .is("voided_at", null);
      if (scorerId) query = query.eq("scorer_id", scorerId);
      const { error } = await query;
      if (error) throw error;
    }

    const response: SyncResponse = { snapshot: await loadSnapshot(client, scorerId), rejected };
    return Response.json(response, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("puntos/anotar", error);
    return fail("El servidor no respondió bien.", 503);
  }
}
