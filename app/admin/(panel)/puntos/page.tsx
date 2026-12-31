import { cookies, headers } from "next/headers";
import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { loadSnapshot } from "@/utils/scores-server";
import { ScoreDesk } from "@/components/scores/ScoreDesk";
import { createScorer, revokeScorer, updateScoreTeams } from "../../actions";
import { adminButtonClass, adminInputClass } from "../../types";
import { ConfirmSubmitButton } from "../../components/ConfirmSubmitButton";
import { CopyLinkButton } from "../../components/CopyLinkButton";
import { FlashMessage } from "../../components/FlashMessage";
import { PageHeader } from "../../components/PageHeader";
import { PendingFieldset } from "../../components/PendingFieldset";

export const metadata = { title: "Puntos | Radical 2.0" };

export default async function PuntosAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; success?: string }>;
}) {
  const params = await searchParams;
  const client = createClient(await cookies());
  const {
    data: { user },
  } = await client.auth.getUser();
  // El layout ya muestra el acceso; aquí solo se evita consultar sin sesión.
  if (!user) return null;

  const head = await headers();
  const host = head.get("x-forwarded-host") || head.get("host") || "radical.ielp.org";
  const proto = head.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");

  const [snapshot, { data: scorers }] = await Promise.all([
    loadSnapshot(client).catch(() => null),
    client.from("score_scorers").select("id,name,token").is("revoked_at", null).order("created_at"),
  ]);

  if (!snapshot?.teams.length) {
    return (
      <p role="alert" className="max-w-xl rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">
        No se pudieron cargar los grupos. Recarga la página.
      </p>
    );
  }

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Puntos de los grupos"
        description="Anota juegos, puntualidad y sanciones. El marcador público se actualiza solo."
        actions={
          <Link href="/puntos" target="_blank" className="py-2 text-sm font-bold text-[#007b80] underline underline-offset-4">
            Abrir el marcador público
          </Link>
        }
      />
      <FlashMessage error={params.error} success={params.success} />

      <ScoreDesk owner={`admin-${user.id}`} name={user.email ?? "Administración"} initial={snapshot} wide>
          <section>
            <h2 className="text-lg font-bold text-[#0a3039]">Quién puede anotar</h2>
            <p className="mt-1 max-w-prose text-sm text-[#5f7a75]">
              Cada persona usa su propio enlace, sin cuenta ni contraseña, y funciona sin internet si lo abrió antes con señal. Solo puede anotar puntos: no ve inscripciones ni pagos.
            </p>
            {scorers && scorers.length > 0 && (
              <ul className="mt-3 divide-y divide-[#eef2ef] rounded-xl border border-[#e2e8e4] bg-white">
                {scorers.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
                    <span className="min-w-0 flex-1 break-words text-sm font-bold text-[#0a3039]">{s.name}</span>
                    <CopyLinkButton url={`${proto}://${host}/puntos/anotar/${s.token}`} />
                    <form action={revokeScorer}>
                      <input type="hidden" name="id" value={s.id} />
                      <ConfirmSubmitButton
                        message={`¿Desactivar el enlace de ${s.name}? Lo que ya anotó se conserva.`}
                        className="min-h-9 rounded-lg px-3 text-xs font-bold text-red-700 hover:bg-red-50"
                      >
                        Desactivar
                      </ConfirmSubmitButton>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <form action={createScorer} className="mt-3">
              <PendingFieldset className="flex flex-wrap items-end gap-2">
                <label className="min-w-48 flex-1 text-sm font-semibold text-[#0a3039]">
                  Nombre
                  <input name="name" required maxLength={60} autoComplete="off" className={`${adminInputClass} mt-1.5`} />
                </label>
                <button className={adminButtonClass}>Crear enlace</button>
              </PendingFieldset>
            </form>
          </section>

          <section>
            <h2 className="text-lg font-bold text-[#0a3039]">Nombres y colores</h2>
            <form action={updateScoreTeams} className="mt-3">
              <PendingFieldset className="space-y-2">
                {snapshot.teams.map((t) => (
                  <div key={t.id} className="flex items-center gap-2">
                    <input type="hidden" name="id" value={t.id} />
                    <input
                      type="color"
                      name={`color_${t.id}`}
                      defaultValue={t.color.toLowerCase()}
                      aria-label={`Color de ${t.name}`}
                      className="h-12 w-14 shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-white p-1"
                    />
                    <input
                      name={`name_${t.id}`}
                      defaultValue={t.name}
                      required
                      maxLength={40}
                      autoComplete="off"
                      aria-label={`Nombre del grupo ${t.id}`}
                      className={adminInputClass}
                    />
                  </div>
                ))}
                <button className={adminButtonClass}>Guardar grupos</button>
              </PendingFieldset>
            </form>
          </section>
      </ScoreDesk>
    </div>
  );
}
