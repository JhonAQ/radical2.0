"use client";

import { useEffect, useState } from "react";
import { motion, MotionConfig } from "framer-motion";
import { BrandLogo } from "@/components/common/BrandLogo";
import { inkOn, limaTime, rankTeams, reasonLabel, signed, type ScoreBoard } from "@/utils/scores";

const REFRESH_MS = 8000;

/** Marcador en vivo: una franja por grupo, del primero al último. Sirve igual en el celular y proyectado. */
export function Scoreboard({ initial }: { initial: ScoreBoard | null }) {
  const [board, setBoard] = useState(initial);
  const [offline, setOffline] = useState(!initial);

  useEffect(() => {
    let alive = true;
    async function refresh() {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/puntos");
        if (!response.ok) throw new Error(String(response.status));
        const next = (await response.json()) as ScoreBoard;
        if (!alive) return;
        setBoard(next);
        setOffline(false);
      } catch {
        if (alive) setOffline(true);
      }
    }
    const timer = window.setInterval(refresh, REFRESH_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const ranked = board ? rankTeams(board.teams) : [];
  const started = ranked.some((t) => t.total !== 0);

  return (
    <MotionConfig reducedMotion="user">
      <main className="flex min-h-svh flex-col bg-[#0b2d36] text-[#f8f1e3]">
        <header className="flex items-center justify-between gap-4 px-4 py-3 sm:px-8 sm:py-4">
          <h1 className="font-bebas text-3xl leading-none tracking-wide sm:text-5xl">Puntaje de los grupos</h1>
          <BrandLogo variant="secundario" width={110} className="shrink-0" priority />
        </header>

        {offline && (
          <p role="status" className="bg-[#ffc629] px-4 py-2 text-sm font-bold text-[#0b2d36] sm:px-8">
            {board ? "Sin conexión: este es el último puntaje que llegó." : "No se pudo cargar el puntaje. Reintentando…"}
          </p>
        )}

        <ol className="flex flex-1 flex-col">
          {ranked.map((team) => (
            <motion.li
              key={team.id}
              layout
              transition={{ type: "spring", stiffness: 220, damping: 30 }}
              style={{ backgroundColor: team.color, color: inkOn(team.color) }}
              className="flex min-h-24 flex-1 items-center gap-4 px-4 sm:gap-8 sm:px-8"
            >
              {started && (
                <span className="w-[1.2em] shrink-0 font-bebas text-4xl leading-none tabular-nums sm:text-6xl">
                  <span className="sr-only">Puesto </span>
                  {team.place}
                </span>
              )}
              <span className="min-w-0 flex-1 break-words font-bebas text-[clamp(2rem,6vw,5.5rem)] leading-[0.95]">{team.name}</span>
              <span className="shrink-0 font-bebas text-[clamp(3.25rem,11vw,9rem)] leading-none tabular-nums">
                {team.total}
                <span className="sr-only"> puntos</span>
              </span>
            </motion.li>
          ))}
        </ol>

        {board && (
          <section aria-label="Últimos puntos" className="px-4 py-3 sm:px-8 sm:py-4">
            {board.recent.length === 0 ? (
              <p className="text-sm">Todavía no hay puntos. Aparecerán aquí apenas se anoten.</p>
            ) : (
              <ul className="flex gap-x-7 gap-y-2 max-sm:flex-col sm:flex-wrap">
                {board.recent.map((entry) => {
                  const team = board.teams.find((t) => t.id === entry.teamId);
                  return (
                    <li key={entry.id} className="flex items-center gap-2 text-sm sm:text-base">
                      <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: team?.color }} aria-hidden />
                      <strong className="tabular-nums">{signed(entry.points)}</strong>
                      <span>
                        {team?.name}, {reasonLabel(entry.reason).toLowerCase()}
                      </span>
                      <time dateTime={entry.at} suppressHydrationWarning className="text-[#a9c6c6] max-sm:ml-auto">
                        {limaTime(entry.at)}
                      </time>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </main>
    </MotionConfig>
  );
}
