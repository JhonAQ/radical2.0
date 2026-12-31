import { loadBoard } from "@/utils/scores-server";

export const dynamic = "force-dynamic";

/** Marcador en JSON. El CDN lo guarda 5 s: cien celulares mirando cuestan casi lo mismo que uno. */
export async function GET() {
  const board = await loadBoard();
  if (!board) return Response.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return Response.json(board, { headers: { "Cache-Control": "public, max-age=0, s-maxage=5, stale-while-revalidate=10" } });
}
