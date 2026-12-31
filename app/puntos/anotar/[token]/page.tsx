import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OfflineSetup } from "@/components/scores/OfflineSetup";
import { ScoreDesk } from "@/components/scores/ScoreDesk";
import { findScorer, loadSnapshot } from "@/utils/scores-server";
import { serviceClient } from "@/utils/supabase/service";

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const { token } = await params;
  return {
    title: "Anotar puntos | Radical 2.0",
    robots: { index: false, follow: false },
    referrer: "no-referrer",
    manifest: `/puntos/anotar/${encodeURIComponent(token)}/manifest`,
    appleWebApp: { capable: true, title: "Puntos", statusBarStyle: "default" },
  };
}

export default async function AnotarPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const client = serviceClient();
  // Error y no «enlace inválido»: así el celular sigue usando la copia que tiene guardada.
  if (!client) throw new Error("Falta la clave de servidor");
  const scorer = await findScorer(client, token);
  if (!scorer) notFound();

  return (
    <main className="min-h-svh bg-[#f4f6f2] px-4 pb-12 pt-5 text-[#10343d]">
      <div className="mx-auto max-w-lg">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight">Anotar puntos</h1>
            <p className="break-words text-sm text-[#5f7a75]">Anotas como {scorer.name}</p>
          </div>
          <Link href="/puntos" prefetch={false} className="shrink-0 py-2 text-sm font-bold text-[#007b80] underline underline-offset-4">
            Ver marcador
          </Link>
        </div>
        <OfflineSetup />
        <ScoreDesk owner={token} token={token} name={scorer.name} initial={await loadSnapshot(client, scorer.id)} />
      </div>
    </main>
  );
}
