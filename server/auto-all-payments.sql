create table if not exists public.ostrov_auto_all_orders (
  vk_user_id text primary key check (vk_user_id ~ '^[1-9][0-9]*$'),
  order_key uuid not null unique,
  payment_id uuid unique,
  status text not null default 'pending' check (status in ('pending', 'paid', 'canceled', 'refunded')),
  created_at timestamptz not null default now()
);
alter table public.ostrov_auto_all_orders enable row level security;
revoke all on public.ostrov_auto_all_orders from anon, authenticated;
grant select, insert, update on public.ostrov_auto_all_orders to service_role;

create table if not exists public.ostrov_auto_all_order_history
  (like public.ostrov_auto_all_orders including defaults);
alter table public.ostrov_auto_all_order_history enable row level security;
revoke all on public.ostrov_auto_all_order_history from anon, authenticated;
grant select, insert on public.ostrov_auto_all_order_history to service_role;

create or replace function public.ostrov_archive_auto_all_order()
returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.ostrov_auto_all_order_history values (old.*);
  return new;
end;
$$;
drop trigger if exists ostrov_archive_auto_all_order on public.ostrov_auto_all_orders;
create trigger ostrov_archive_auto_all_order before update on public.ostrov_auto_all_orders
for each row when (old.order_key is distinct from new.order_key)
execute function public.ostrov_archive_auto_all_order();

create table if not exists public.ostrov_vk_auto_all_orders (
  order_id bigint not null,
  test boolean not null,
  vk_user_id text not null check (vk_user_id ~ '^[1-9][0-9]*$'),
  price integer not null check (price > 0),
  refunded boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (order_id, test)
);
create unique index if not exists ostrov_vk_auto_all_one_active
on public.ostrov_vk_auto_all_orders (vk_user_id, test) where not refunded;
alter table public.ostrov_vk_auto_all_orders enable row level security;
revoke all on public.ostrov_vk_auto_all_orders from anon, authenticated;
grant select, insert, update on public.ostrov_vk_auto_all_orders to service_role;
