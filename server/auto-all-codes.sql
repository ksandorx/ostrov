create table if not exists public.ostrov_auto_codes (
  digest text primary key,
  seconds integer not null check (seconds between 900 and 2592000),
  used_by text,
  used_at timestamptz
);
create table if not exists public.ostrov_auto_passes (
  vk_id text primary key,
  expires_at timestamptz not null
);
alter table public.ostrov_auto_codes enable row level security;
alter table public.ostrov_auto_passes enable row level security;
create or replace function public.ostrov_redeem_auto(p_digest text, p_vk_id text)
returns timestamptz language plpgsql set search_path = public as $$
declare
  duration_seconds integer;
  expiration timestamptz;
begin
  update ostrov_auto_codes set used_by = p_vk_id, used_at = now()
    where digest = p_digest and used_by is null returning seconds into duration_seconds;
  if duration_seconds is null then
    if exists (select 1 from ostrov_auto_codes where digest = p_digest and used_by = p_vk_id) then
      return (select expires_at from ostrov_auto_passes where vk_id = p_vk_id);
    end if;
    return null;
  end if;
  insert into ostrov_auto_passes(vk_id, expires_at)
    values (p_vk_id, now() + make_interval(secs => duration_seconds))
    on conflict (vk_id) do update set expires_at =
      greatest(ostrov_auto_passes.expires_at, now()) + make_interval(secs => duration_seconds)
    returning expires_at into expiration;
  return expiration;
end;
$$;
revoke all on function public.ostrov_redeem_auto(text,text) from public, anon, authenticated;
grant execute on function public.ostrov_redeem_auto(text,text) to service_role;
