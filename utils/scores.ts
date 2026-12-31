/** Puntaje de los grupos: tipos y reglas que comparten el marcador, el panel y el enlace para anotar. */

export type ScoreReason = "juego" | "puntualidad" | "barra" | "orden" | "otro" | "sancion";

export const SCORE_REASONS: { id: ScoreReason; label: string; quick: number[] }[] = [
  { id: "juego", label: "Juego", quick: [100, 70, 50, 30, 20, 10] },
  { id: "puntualidad", label: "Puntualidad", quick: [20, 10] },
  { id: "barra", label: "Barra", quick: [30, 20, 10] },
  { id: "orden", label: "Orden", quick: [30, 20, 10] },
  { id: "otro", label: "Otro", quick: [50, 20, 10] },
  { id: "sancion", label: "Sanción", quick: [10, 20, 50] },
];

export const MAX_POINTS = 1000;

export type TeamTotal = { id: number; name: string; color: string; total: number };

export type ScoreBoard = {
  teams: TeamTotal[];
  recent: { id: number; teamId: number; points: number; reason: ScoreReason; at: string }[];
};

export type ScoreEntry = {
  id: string;
  teamId: number;
  points: number;
  reason: ScoreReason;
  note: string | null;
  at: string;
  by: string;
  voided: boolean;
  canVoid: boolean;
};

/** Lo último que se sabe del servidor. Se guarda en el celular para poder abrir sin internet. */
export type ScoreSnapshot = { at: string; teams: TeamTotal[]; entries: ScoreEntry[] };

/** `age`: hace cuántos ms se anotó. Se manda así y no como hora porque el reloj del celular puede estar mal. */
export type ScoreAdd = { id: string; teamId: number; points: number; reason: ScoreReason; note: string; age: number };
export type SyncRequest = { token?: string; adds: ScoreAdd[]; voids: string[] };
export type SyncResponse = { snapshot: ScoreSnapshot; rejected: string[] };

export const MAX_SYNC = 100;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const isRequestId = (id: unknown): id is string => typeof id === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

export const reasonLabel = (reason: string) => SCORE_REASONS.find((r) => r.id === reason)?.label ?? "Otro";

export const signed = (points: number) => (points > 0 ? `+${points}` : `−${Math.abs(points)}`);

/** Valida lo que llega del celular y lo deja listo para insertar. `points` llega siempre en positivo. */
export function parseScoreAdd(input: ScoreAdd, now: number) {
  const points = Number(input?.points);
  const teamId = Number(input?.teamId);
  const reason = SCORE_REASONS.find((r) => r.id === input?.reason)?.id;
  if (!reason || !Number.isInteger(teamId) || !Number.isInteger(points) || points < 1 || points > MAX_POINTS) return null;
  if (!isRequestId(input.id)) return null;
  const age = Math.min(Math.max(Number(input.age) || 0, 0), MAX_AGE_MS);
  return {
    request_id: input.id,
    team_id: teamId,
    points: reason === "sancion" ? -points : points,
    reason,
    note: String(input.note ?? "").trim().slice(0, 200) || null,
    created_at: new Date(now - age).toISOString(),
  };
}

/** Tinta legible sobre el color del grupo: la que tenga más contraste (WCAG). */
export function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const dark = 0.0225; // luminancia de #0b2d36
  return (l + 0.05) / (dark + 0.05) > 1.05 / (l + 0.05) ? "#0b2d36" : "#ffffff";
}

/** Ordena por puntaje; los empatados comparten puesto. */
export function rankTeams(teams: TeamTotal[]) {
  const sorted = [...teams].sort((a, b) => b.total - a.total || a.id - b.id);
  return sorted.map((t) => ({ ...t, place: sorted.findIndex((o) => o.total === t.total) + 1 }));
}

export const limaTime = (iso: string) =>
  new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
