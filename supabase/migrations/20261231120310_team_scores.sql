-- Puntaje de los grupos del campamento: 4 grupos, un historial de anotaciones y
-- enlaces personales para quien anota sin ser administrador.
-- El público no toca estas tablas: el marcador lo sirve la app desde el servidor.

create table public.score_teams (
  id smallint primary key check (id between 1 and 12),
  name text not null check (length(trim(name)) between 1 and 40),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  updated_at timestamptz not null default now()
);

insert into public.score_teams (id, name, color) values
  (1, 'Rojo', '#E2401B'),
  (2, 'Azul', '#1673C9'),
  (3, 'Amarillo', '#FFC629'),
  (4, 'Verde', '#2E9B4F');

create table public.score_scorers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 60),
  token text not null unique check (length(token) >= 32),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  revoked_at timestamptz
);

create table public.score_entries (
  id bigint generated always as identity primary key,
  -- Lo genera el celular: si se reintenta por mala señal, no se anota dos veces.
  request_id uuid not null unique,
  team_id smallint not null references public.score_teams(id),
  points integer not null check (points between -1000 and 1000 and points <> 0),
  reason text not null check (reason in ('juego', 'puntualidad', 'barra', 'orden', 'otro', 'sancion')),
  note text check (note is null or length(note) <= 200),
  -- Cuándo se anotó. Si no había internet, received_at (cuándo llegó) es posterior.
  created_at timestamptz not null default now(),
  received_at timestamptz not null default now(),
  actor_id uuid references auth.users(id) on delete set null,
  scorer_id uuid references public.score_scorers(id),
  voided_at timestamptz,
  voided_by uuid references auth.users(id) on delete set null,
  constraint score_entries_sign_check check ((reason = 'sancion') = (points < 0))
);

create index score_entries_team_idx on public.score_entries (team_id);
create index score_entries_created_idx on public.score_entries (created_at desc);
create index score_entries_scorer_idx on public.score_entries (scorer_id);

alter table public.score_teams enable row level security;
alter table public.score_scorers enable row level security;
alter table public.score_entries enable row level security;

revoke all on public.score_teams, public.score_scorers, public.score_entries from public, anon, authenticated;
grant select on public.score_teams, public.score_scorers, public.score_entries to authenticated;
grant update (name, color, updated_at) on public.score_teams to authenticated;
grant insert (name, token) on public.score_scorers to authenticated;
grant update (revoked_at) on public.score_scorers to authenticated;
-- Una anotación no se edita ni se borra: solo se anula, y queda en el historial.
grant insert (request_id, team_id, points, reason, note, created_at, actor_id) on public.score_entries to authenticated;
grant update (voided_at, voided_by) on public.score_entries to authenticated;
grant select, insert, update on public.score_teams, public.score_scorers, public.score_entries to service_role;

create policy score_teams_admin_read on public.score_teams for select to authenticated
  using (exists (select 1 from public.admin_users where user_id = (select auth.uid())));
create policy score_teams_admin_update on public.score_teams for update to authenticated
  using (exists (select 1 from public.admin_users where user_id = (select auth.uid())))
  with check (exists (select 1 from public.admin_users where user_id = (select auth.uid())));

create policy score_scorers_admin_read on public.score_scorers for select to authenticated
  using (exists (select 1 from public.admin_users where user_id = (select auth.uid())));
create policy score_scorers_admin_insert on public.score_scorers for insert to authenticated
  with check (
    exists (select 1 from public.admin_users where user_id = (select auth.uid()))
    and created_by = (select auth.uid()) and revoked_at is null
  );
create policy score_scorers_admin_update on public.score_scorers for update to authenticated
  using (exists (select 1 from public.admin_users where user_id = (select auth.uid())))
  with check (exists (select 1 from public.admin_users where user_id = (select auth.uid())));

create policy score_entries_admin_read on public.score_entries for select to authenticated
  using (exists (select 1 from public.admin_users where user_id = (select auth.uid())));
create policy score_entries_admin_insert on public.score_entries for insert to authenticated
  with check (
    exists (select 1 from public.admin_users where user_id = (select auth.uid()))
    and actor_id = (select auth.uid()) and scorer_id is null and voided_at is null
  );
create policy score_entries_admin_void on public.score_entries for update to authenticated
  using (voided_at is null and exists (select 1 from public.admin_users where user_id = (select auth.uid())))
  with check (
    exists (select 1 from public.admin_users where user_id = (select auth.uid()))
    and voided_at is not null and voided_by = (select auth.uid())
  );

-- Totales sumados en la base (la API corta las listas a 1000 filas).
create view public.score_totals with (security_invoker = true) as
  select t.id, t.name, t.color,
    coalesce(sum(e.points) filter (where e.voided_at is null), 0)::integer as total
  from public.score_teams t
  left join public.score_entries e on e.team_id = t.id
  group by t.id;

revoke all on public.score_totals from public, anon, authenticated;
grant select on public.score_totals to authenticated, service_role;
