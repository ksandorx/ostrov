-- Apply once to the private PostgREST database used by the game server.
begin;
create table if not exists public.ostrov_harbor (
  id smallint primary key check (id=1),
  revision bigint not null default 0 check (revision>=0),
  state jsonb not null check (jsonb_typeof(state)='object')
);
alter table public.ostrov_harbor enable row level security;
revoke all on public.ostrov_harbor from public, anon, authenticated, service_role;
grant select, update on public.ostrov_harbor to service_role;
insert into public.ostrov_harbor(id,state)
values (1,'{"users":{},"stones":{},"lots":{},"reports":[],"gifts":[]}'::jsonb)
on conflict(id) do nothing;
commit;
