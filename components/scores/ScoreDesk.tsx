"use client";

import { useState, type ReactNode } from "react";
import { CheckCircle2, CircleAlert, CloudUpload, WifiOff } from "lucide-react";
import { inkOn, limaTime, MAX_POINTS, reasonLabel, SCORE_REASONS, signed, type ScoreReason, type ScoreSnapshot, type TeamTotal } from "@/utils/scores";
import { useScoreQueue, type DeskEntry } from "@/utils/score-queue";

/** Mesa para anotar: la usan el panel y el enlace personal. Funciona sin internet y sube después. */
export function ScoreDesk({
  owner,
  token,
  name,
  initial,
  wide = false,
  children,
}: {
  owner: string;
  token?: string;
  name: string;
  initial: ScoreSnapshot;
  /** Dos columnas en computadora. */
  wide?: boolean;
  children?: ReactNode;
}) {
  const queue = useScoreQueue({ owner, token, initial, name });
  return (
    <div className={wide ? "grid items-start gap-8 lg:grid-cols-[minmax(0,30rem)_minmax(0,1fr)]" : "space-y-8"}>
      <div className="min-w-0 space-y-3">
        <SyncStatus queue={queue} />
        <ScorePad teams={queue.teams} onAdd={queue.add} />
      </div>
      <div className="min-w-0 space-y-8">
        <section>
          <h2 className="mb-3 text-lg font-bold text-[#0a3039]">Últimas anotaciones</h2>
          <ScoreHistory entries={queue.entries} teams={queue.teams} onRemove={queue.remove} />
        </section>
        {children}
      </div>
    </div>
  );
}

function SyncStatus({ queue }: { queue: ReturnType<typeof useScoreQueue> }) {
  const { state, waiting, error, savedAt, sync } = queue;
  const count = waiting === 1 ? "1 cambio por subir" : `${waiting} cambios por subir`;

  if (state === "closed")
    return (
      <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-800">
        <CircleAlert size={18} className="shrink-0" aria-hidden />
        <span>
          {error} {waiting > 0 && `Tienes ${count}: sigue guardado en este celular.`}
        </span>
      </p>
    );

  if (state === "offline" || waiting > 0)
    return (
      <div role="status" className="flex items-center gap-2 rounded-lg bg-[#fff1cc] px-3 py-2 text-sm font-semibold text-[#5c4300]">
        {state === "offline" ? <WifiOff size={18} className="shrink-0" aria-hidden /> : <CloudUpload size={18} className="shrink-0" aria-hidden />}
        <p className="min-w-0 flex-1">
          {state !== "offline"
            ? `Subiendo, ${count}…`
            : waiting > 0
              ? `Sin internet. ${count}: están guardados aquí y se subirán solos.`
              : "Sin internet. Puedes seguir anotando."}
        </p>
        {state === "offline" && (
          <button type="button" onClick={() => void sync()} className="min-h-10 shrink-0 rounded-lg px-2 font-bold underline underline-offset-4">
            Reintentar
          </button>
        )}
      </div>
    );

  return (
    <p role="status" className="flex items-center gap-2 px-1 text-sm text-[#46605f]">
      <CheckCircle2 size={16} className="shrink-0 text-[#0b7a5a]" aria-hidden />
      <span>
        Todo subido, <time dateTime={savedAt} suppressHydrationWarning>{limaTime(savedAt)}</time>
      </span>
    </p>
  );
}

/** Con el pulgar: grupo, motivo, puntos y guardar. */
function ScorePad({
  teams,
  onAdd,
}: {
  teams: TeamTotal[];
  onAdd: (input: { teamId: number; points: number; reason: ScoreReason; note: string }) => void;
}) {
  const [teamId, setTeamId] = useState<number | null>(null);
  const [reason, setReason] = useState<ScoreReason>("juego");
  const [points, setPoints] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const team = teams.find((t) => t.id === teamId);
  const amount = Number(points);
  const valid = Boolean(team) && Number.isInteger(amount) && amount >= 1 && amount <= MAX_POINTS;
  const penalty = reason === "sancion";
  const quick = SCORE_REASONS.find((r) => r.id === reason)!.quick;

  function save() {
    if (!team || !valid) return;
    try {
      onAdd({ teamId: team.id, points: amount, reason, note });
    } catch {
      return setMessage({ ok: false, text: "Este celular no dejó guardar la anotación. Apúntala en papel y libera espacio o sal del modo incógnito." });
    }
    setMessage({ ok: true, text: `Anotado: ${signed(penalty ? -amount : amount)} para ${team.name}.` });
    setTeamId(null);
    setPoints("");
    setNote("");
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      className="space-y-5 rounded-xl border border-[#e2e8e4] bg-white p-4 sm:p-5"
    >
      <div role="group" aria-label="Grupo" className="grid grid-cols-2 gap-2">
        {teams.map((t) => {
          const selected = t.id === teamId;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                setTeamId(t.id);
                setMessage(null);
              }}
              style={{ backgroundColor: t.color, color: inkOn(t.color) }}
              className={`flex min-h-20 min-w-0 flex-col items-start justify-between rounded-xl p-3 text-left transition-opacity focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[#082f39] ${
                selected ? "outline-3 outline-offset-2 outline-[#082f39]" : team ? "opacity-60" : ""
              }`}
            >
              <span className="max-w-full break-words text-base font-bold leading-tight">{t.name}</span>
              <span className="text-xl font-extrabold tabular-nums">{t.total}</span>
            </button>
          );
        })}
      </div>

      <div role="group" aria-label="Motivo" className="grid grid-cols-3 gap-2">
        {SCORE_REASONS.map((r) => (
          <button
            key={r.id}
            type="button"
            aria-pressed={r.id === reason}
            onClick={() => {
              setReason(r.id);
              setPoints("");
            }}
            className={`min-h-11 rounded-lg px-1 text-sm font-bold transition-colors ${
              r.id === reason ? "bg-[#082f39] text-white" : "bg-[#e7f0ed] text-[#2f4f4a]"
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      <div>
        <div role="group" aria-label="Puntos" className="flex flex-wrap gap-2">
          {quick.map((q) => (
            <button
              key={q}
              type="button"
              aria-pressed={points === String(q)}
              onClick={() => setPoints(String(q))}
              className={`min-h-12 min-w-16 flex-1 rounded-lg border text-base font-extrabold tabular-nums transition-colors ${
                points === String(q) ? "border-[#082f39] bg-[#082f39] text-white" : "border-[#cbd8d3] text-[#0a3039]"
              }`}
            >
              {signed(penalty ? -q : q)}
            </button>
          ))}
        </div>
        <label className="mt-3 flex items-center gap-3 text-sm font-semibold text-[#0a3039]">
          <span className="shrink-0">{penalty ? "Otra cantidad a restar" : "Otra cantidad"}</span>
          <input
            inputMode="numeric"
            value={points}
            onChange={(e) => setPoints(e.target.value.replace(/\D/g, "").slice(0, 4))}
            className="min-h-11 w-full min-w-0 rounded-lg border border-slate-300 px-3 text-base tabular-nums outline-none focus:border-[#00a7ad] focus:ring-2 focus:ring-[#00a7ad]/20"
          />
        </label>
      </div>

      <label className="block text-sm font-semibold text-[#0a3039]">
        Detalle (opcional)
        <input
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ej.: jalar la soga, 1.er puesto"
          className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-300 px-3 text-base font-normal outline-none focus:border-[#00a7ad] focus:ring-2 focus:ring-[#00a7ad]/20"
        />
      </label>

      <div>
        <button
          type="submit"
          disabled={!valid}
          className="min-h-14 w-full rounded-xl bg-[#ffbc1f] px-4 text-base font-extrabold text-[#082e39] transition-colors hover:bg-[#ffca44] disabled:bg-[#e7ecea] disabled:text-[#5f7a75]"
        >
          {amount > MAX_POINTS
            ? `El máximo es ${MAX_POINTS} puntos`
            : !team
              ? "Elige un grupo"
              : !valid
                ? "Elige los puntos"
                : `${penalty ? "Restar" : "Sumar"} ${amount} a ${team.name}`}
        </button>
        <div aria-live="polite">
          {message && (
            <p
              className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold ${
                message.ok ? "bg-[#e3f6ee] text-[#0b5a43]" : "bg-red-50 text-red-800"
              }`}
            >
              {message.ok ? <CheckCircle2 size={18} className="shrink-0" aria-hidden /> : <CircleAlert size={18} className="shrink-0" aria-hidden />}
              {message.text}
            </p>
          )}
        </div>
      </div>
    </form>
  );
}

function ScoreHistory({ entries, teams, onRemove }: { entries: DeskEntry[]; teams: TeamTotal[]; onRemove: (id: string) => void }) {
  const [asking, setAsking] = useState<string | null>(null);
  if (entries.length === 0) return <p className="text-sm text-[#5f7a75]">Todavía no hay anotaciones.</p>;

  return (
    <ul className="divide-y divide-[#eef2ef] rounded-xl border border-[#e2e8e4] bg-white">
      {entries.map((entry) => {
        const team = teams.find((t) => t.id === entry.teamId);
        return (
          <li key={entry.id} className="flex items-start gap-3 px-4 py-3">
            <span className="mt-1.5 size-3 shrink-0 rounded-full" style={{ backgroundColor: team?.color }} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-bold text-[#0a3039] ${entry.voided ? "line-through decoration-2" : ""}`}>
                <span className="tabular-nums">{signed(entry.points)}</span> {team?.name}, {reasonLabel(entry.reason).toLowerCase()}
              </p>
              {entry.note && <p className="break-words text-sm text-[#2f4f4a]">{entry.note}</p>}
              <p className="mt-0.5 break-words text-xs text-[#5f7a75]">
                {entry.voided && <strong>Anulado. </strong>}
                {entry.by}, <time dateTime={entry.at} suppressHydrationWarning>{limaTime(entry.at)}</time>
              </p>
              {entry.pending && <p className="mt-0.5 text-xs font-bold text-[#7a5900]">Por subir</p>}
              {entry.rejected && <p className="mt-0.5 text-xs font-bold text-red-700">El servidor no la aceptó y no cuenta. Anúlala y anótala otra vez.</p>}
            </div>
            {entry.canVoid && (
              <button
                type="button"
                onBlur={() => setAsking(null)}
                onClick={() => {
                  if (asking !== entry.id) return setAsking(entry.id);
                  onRemove(entry.id);
                  setAsking(null);
                }}
                className={`min-h-10 shrink-0 rounded-lg px-3 text-xs font-bold ${
                  asking === entry.id ? "bg-red-700 text-white" : "text-red-700 hover:bg-red-50"
                }`}
              >
                {asking === entry.id ? "Sí, anular" : "Anular"}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
