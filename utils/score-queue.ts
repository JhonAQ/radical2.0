"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  MAX_SYNC,
  type ScoreEntry,
  type ScoreReason,
  type ScoreSnapshot,
  type SyncRequest,
  type SyncResponse,
} from "./scores";

/*
 * Anotar sin internet: todo se guarda primero en el celular y se sube después.
 * Cada anotación nace con su id, así que subirla dos veces no la duplica.
 */

/** `tried`: ya se intentó subir, así que el servidor podría tenerla aunque no hayamos visto la respuesta. */
type PendingAdd = {
  kind: "add";
  id: string;
  teamId: number;
  points: number;
  reason: ScoreReason;
  note: string;
  at: number;
  tried?: boolean;
  rejected?: boolean;
};
type PendingVoid = { kind: "void"; id: string };
type Pending = PendingAdd | PendingVoid;
type Stored = { ops: Pending[]; snapshot: ScoreSnapshot | null };

const RETRY_MS = 15_000;
const TIMEOUT_MS = 15_000;
const EMPTY: Stored = { ops: [], snapshot: null };
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function parse(raw: string | null): Stored {
  if (!raw) return EMPTY;
  try {
    const value = JSON.parse(raw) as Stored;
    return Array.isArray(value.ops) ? value : EMPTY;
  } catch {
    return EMPTY;
  }
}

/** Lanza error si el celular no deja guardar: quien llama no debe decir "anotado". */
function update(key: string, change: (stored: Stored) => Stored) {
  localStorage.setItem(key, JSON.stringify(change(parse(localStorage.getItem(key)))));
  listeners.forEach((listener) => listener());
}

export type SyncState = "idle" | "syncing" | "offline" | "closed";
export type DeskEntry = ScoreEntry & { pending: boolean; rejected?: boolean };

/** `owner` separa las anotaciones de cada persona si comparten celular. Sin `token` se usa la sesión de admin. */
export function useScoreQueue({ owner, token, initial, name }: { owner: string; token?: string; initial: ScoreSnapshot; name: string }) {
  const key = `radical-puntos:${owner}`;
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(key), () => null);
  const stored = useMemo(() => parse(raw), [raw]);
  const [state, setState] = useState<SyncState>("idle");
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  const sync = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      for (let more = true; more; ) {
        const batch = parse(localStorage.getItem(key)).ops.filter((o) => o.kind === "void" || !o.rejected).slice(0, MAX_SYNC);
        const adds = batch.filter((o) => o.kind === "add");
        const voids = batch.filter((o) => o.kind === "void");
        if (batch.length) setState("syncing");
        if (adds.length) {
          const sending = new Set(adds.map((o) => o.id));
          update(key, (s) => ({ ...s, ops: s.ops.map((o) => (o.kind === "add" && sending.has(o.id) ? { ...o, tried: true } : o)) }));
        }
        const body: SyncRequest = {
          token,
          adds: adds.map(({ id, teamId, points, reason, note, at }) => ({ id, teamId, points, reason, note, age: Date.now() - at })),
          voids: voids.map((o) => o.id),
        };
        const response = await fetch("/api/puntos/anotar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (response.status === 401) {
          setError(((await response.json()) as { error: string }).error);
          setState("closed");
          return;
        }
        if (!response.ok) throw new Error(String(response.status));
        const { snapshot, rejected } = (await response.json()) as SyncResponse;
        const sent = new Set(batch.map((o) => o.kind + o.id));
        const bad = new Set(rejected);
        // Se relee lo guardado: pudo anotarse algo más mientras se subía.
        update(key, (s) => ({
          snapshot,
          ops: s.ops.flatMap((o): Pending[] => {
            if (!sent.has(o.kind + o.id)) return [o];
            return o.kind === "add" && bad.has(o.id) ? [{ ...o, rejected: true }] : [];
          }),
        }));
        more = parse(localStorage.getItem(key)).ops.some((o) => o.kind === "void" || !o.rejected);
      }
      setError(null);
      setState("idle");
    } catch {
      setState("offline");
    } finally {
      running.current = false;
    }
  }, [key, token]);

  const waiting = stored.ops.filter((o) => o.kind === "void" || !o.rejected).length;

  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) void sync();
    };
    const first = window.setTimeout(sync, 0);
    window.addEventListener("online", sync);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener("online", sync);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [sync]);

  // Mientras quede algo por subir, o no se sepa si volvió la señal, se reintenta solo.
  useEffect(() => {
    if (state === "closed" || (!waiting && state !== "offline")) return;
    const timer = window.setInterval(sync, RETRY_MS);
    return () => window.clearInterval(timer);
  }, [waiting, state, sync]);

  function add(input: { teamId: number; points: number; reason: ScoreReason; note: string }) {
    update(key, (s) => ({ ...s, ops: [...s.ops, { kind: "add", id: newId(), at: Date.now(), ...input }] }));
    void sync();
  }

  function remove(id: string) {
    update(key, (s) => {
      const own = s.ops.find((o) => o.kind === "add" && o.id === id) as PendingAdd | undefined;
      // Nunca salió del celular (o el servidor la rechazó): basta con olvidarla.
      if (own && (!own.tried || own.rejected)) return { ...s, ops: s.ops.filter((o) => o !== own) };
      if (s.ops.some((o) => o.kind === "void" && o.id === id)) return s;
      return { ...s, ops: [...s.ops, { kind: "void", id }] };
    });
    void sync();
  }

  // Lo que se ve = lo último del servidor + lo pendiente en este celular.
  const base = stored.snapshot && stored.snapshot.at > initial.at ? stored.snapshot : initial;
  const known = new Set(base.entries.map((e) => e.id));
  const voids = new Set(stored.ops.filter((o) => o.kind === "void").map((o) => o.id));
  const adds = stored.ops.filter((o) => o.kind === "add").filter((o) => !known.has(o.id));
  const entries: DeskEntry[] = [
    ...adds.map((o) => ({
      id: o.id,
      teamId: o.teamId,
      points: o.reason === "sancion" ? -o.points : o.points,
      reason: o.reason,
      note: o.note.trim() || null,
      at: new Date(o.at).toISOString(),
      by: name,
      voided: voids.has(o.id),
      canVoid: !voids.has(o.id),
      pending: !o.rejected,
      rejected: o.rejected,
    })),
    ...base.entries.map((e) =>
      voids.has(e.id) && !e.voided ? { ...e, voided: true, canVoid: false, pending: true } : { ...e, pending: false },
    ),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const teams = base.teams.map((t) => ({
    ...t,
    total:
      t.total +
      entries.reduce((sum, e) => {
        if (e.teamId !== t.id || !e.pending) return sum;
        if (known.has(e.id)) return sum - e.points;
        return e.voided ? sum : sum + e.points;
      }, 0),
  }));

  return { teams, entries, waiting, state, error, savedAt: base.at, add, remove, sync };
}

/** crypto.randomUUID solo existe en https; en la red local (http) se arma a mano. */
function newId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const hex = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}
