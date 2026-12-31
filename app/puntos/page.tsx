import type { Metadata } from "next";
import { loadBoard } from "@/utils/scores-server";
import { Scoreboard } from "./Scoreboard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Puntaje de los grupos | Radical 2.0",
  description: "Marcador en vivo de los grupos de Radical 2.0.",
  robots: { index: false, follow: false },
};

export default async function PuntosPage() {
  return <Scoreboard initial={await loadBoard()} />;
}
