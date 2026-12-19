create table public.menutap_admins (
 user_id uuid primary key references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table public.menutap_admins enable row level security;
revoke all on public.menutap_admins from anon, authenticated;
grant select on public.menutap_admins to authenticated;
create policy "Admin reads own assignment" on public.menutap_admins for select to authenticated using (user_id=(select auth.uid()));

alter table public.menutap_restaurants add column suspended boolean not null default false;
grant update(suspended) on public.menutap_restaurants to authenticated;
alter policy "Public reads published menus" on public.menutap_restaurants using (published and not suspended);
create policy "Platform admins read restaurants" on public.menutap_restaurants for select to authenticated using ((select exists(select 1 from public.menutap_admins where user_id=(select auth.uid()))));
create policy "Platform admins update restaurants" on public.menutap_restaurants for update to authenticated using ((select exists(select 1 from public.menutap_admins where user_id=(select auth.uid())))) with check ((select exists(select 1 from public.menutap_admins where user_id=(select auth.uid()))));

create table public.menutap_subscriptions (
 restaurant_id uuid primary key references public.menutap_restaurants(id) on delete cascade,
 plan text not null default 'starter' check (plan in ('starter','pro','business')),
 expires_at timestamptz,
 updated_at timestamptz not null default now(),
 check (plan<>'starter' or expires_at is null)
);
alter table public.menutap_subscriptions enable row level security;
revoke all on public.menutap_subscriptions from anon, authenticated;
grant select,insert,update on public.menutap_subscriptions to authenticated;
create policy "Owners read own subscription" on public.menutap_subscriptions for select to authenticated using (restaurant_id in (select id from public.menutap_restaurants where owner_id=(select auth.uid())));
create policy "Admins manage subscriptions" on public.menutap_subscriptions for all to authenticated using ((select exists(select 1 from public.menutap_admins where user_id=(select auth.uid())))) with check ((select exists(select 1 from public.menutap_admins where user_id=(select auth.uid()))));

-- Existing restaurants are grandfathered to complimentary Pro; no payment is implied.
insert into public.menutap_subscriptions(restaurant_id,plan) select id,'pro' from public.menutap_restaurants;

create schema if not exists menutap_private;
revoke all on schema menutap_private from public,anon,authenticated;
create function menutap_private.enforce_entitlements() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
 is_admin boolean := exists(select 1 from public.menutap_admins where user_id=(select auth.uid()));
 effective text := 'starter';
 old_count integer := 0;
 old_r jsonb := '{}'::jsonb;
 new_r jsonb := new.menu->'restaurant';
begin
 if tg_op='UPDATE' then
  if new.suspended is distinct from old.suspended and not is_admin then
   raise exception 'Only platform administrators may suspend a restaurant' using errcode='42501';
  end if;
  if is_admin and old.owner_id is distinct from auth.uid() then
   if new.menu is distinct from old.menu or new.published is distinct from old.published or new.version is distinct from old.version then
    raise exception 'Administrator can only change account suspension' using errcode='42501';
   end if;
   return new;
  end if;
  if old.suspended then raise exception 'This restaurant is suspended' using errcode='42501';end if;
  old_count := jsonb_array_length(old.menu->'items');
  old_r := old.menu->'restaurant';
  select case when plan<>'starter' and (expires_at is null or expires_at>now()) then plan else 'starter' end into effective from public.menutap_subscriptions where restaurant_id=old.id;
  effective:=coalesce(effective,'starter');
 end if;
 if jsonb_typeof(new.menu->'items') is distinct from 'array' or jsonb_typeof(new_r) is distinct from 'object' or jsonb_typeof(new.menu->'categories') is distinct from 'array' then raise exception 'Invalid menu format';end if;
 if effective='starter' then
  if jsonb_array_length(new.menu->'items')>greatest(10,old_count) then raise exception 'Starter allows 10 menu items. Upgrade to add more.' using errcode='23514';end if;
  if coalesce(new_r->>'template','modern')<>'modern' and new_r->>'template' is distinct from old_r->>'template' then raise exception 'Premium menu templates require Pro or Business' using errcode='23514';end if;
  if coalesce(new_r->>'logo','')<>'' and new_r->>'logo' is distinct from old_r->>'logo' then raise exception 'Custom branding requires Pro or Business' using errcode='23514';end if;
  if coalesce(new_r->>'cover','')<>'' and new_r->>'cover' is distinct from old_r->>'cover' then raise exception 'Custom branding requires Pro or Business' using errcode='23514';end if;
  if jsonb_typeof(coalesce(new_r->'languages','["en"]'::jsonb)) is distinct from 'array' then raise exception 'Invalid language list';end if;
  if exists(select 1 from jsonb_array_elements_text(coalesce(new_r->'languages','["en"]'::jsonb)) l where l<>'en' and not (coalesce(old_r->'languages','[]'::jsonb) ? l)) then raise exception 'Additional menu languages require Pro or Business' using errcode='23514';end if;
 end if;
 return new;
end $$;
revoke all on function menutap_private.enforce_entitlements() from public,anon,authenticated;
create trigger menutap_entitlements before insert or update on public.menutap_restaurants for each row execute function menutap_private.enforce_entitlements();

create table public.menutap_upgrade_requests (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.menutap_restaurants(id) on delete cascade,
 requested_plan text not null check (requested_plan in ('pro','business')),
 status text not null default 'pending' check (status in ('pending','approved','declined')),
 created_at timestamptz not null default now()
);
create index menutap_upgrade_restaurant_idx on public.menutap_upgrade_requests(restaurant_id,created_at desc);
create unique index menutap_upgrade_pending_idx on public.menutap_upgrade_requests(restaurant_id) where status='pending';
alter table public.menutap_upgrade_requests enable row level security;
revoke all on public.menutap_upgrade_requests from anon,authenticated;
grant select on public.menutap_upgrade_requests to authenticated;
grant insert(restaurant_id,requested_plan) on public.menutap_upgrade_requests to authenticated;
grant update(status) on public.menutap_upgrade_requests to authenticated;
create policy "Owners read upgrade requests" on public.menutap_upgrade_requests for select to authenticated using (restaurant_id in (select id from public.menutap_restaurants where owner_id=(select auth.uid())));
create policy "Owners request upgrade" on public.menutap_upgrade_requests for insert to authenticated with check (status='pending' and restaurant_id in (select id from public.menutap_restaurants where owner_id=(select auth.uid()) and not suspended));
create policy "Admins read upgrade requests" on public.menutap_upgrade_requests for select to authenticated using ((select exists(select 1 from public.menutap_admins where user_id=(select auth.uid()))));
create policy "Admins process upgrade requests" on public.menutap_upgrade_requests for update to authenticated using ((select exists(select 1 from public.menutap_admins where user_id=(select auth.uid())))) with check ((select exists(select 1 from public.menutap_admins where user_id=(select auth.uid()))));

create table public.menutap_payments (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.menutap_restaurants(id) on delete restrict,
 amount_cents integer not null check (amount_cents between 1 and 10000000),
 currency text not null default 'USD' check (currency='USD'),
 reference text not null check (char_length(reference) between 1 and 120),
 paid_at timestamptz not null check (paid_at<=now()),
 recorded_at timestamptz not null default now(),
 unique(restaurant_id,reference)
);
create index menutap_payments_restaurant_paid_idx on public.menutap_payments(restaurant_id,paid_at desc);
create index menutap_payments_date_idx on public.menutap_payments(paid_at desc);
alter table public.menutap_payments enable row level security;
revoke all on public.menutap_payments from anon,authenticated;
grant select on public.menutap_payments to authenticated;
grant insert(restaurant_id,amount_cents,reference,paid_at) on public.menutap_payments to authenticated;
create policy "Owners read own receipts" on public.menutap_payments for select to authenticated using (restaurant_id in (select id from public.menutap_restaurants where owner_id=(select auth.uid())));
create policy "Admins read receipts" on public.menutap_payments for select to authenticated using ((select exists(select 1 from public.menutap_admins where user_id=(select auth.uid()))));
create policy "Admins record receipts" on public.menutap_payments for insert to authenticated with check ((select exists(select 1 from public.menutap_admins where user_id=(select auth.uid()))));

create table public.menutap_menu_views (
 id uuid primary key default gen_random_uuid(),
 slug text not null references public.menutap_restaurants(slug) on delete cascade,
 source text not null check (source in ('qr','direct')),
 table_label text check (char_length(table_label)<=20),
 created_at timestamptz not null default now()
);
create index menutap_views_slug_date_idx on public.menutap_menu_views(slug,created_at desc);
create index menutap_views_date_idx on public.menutap_menu_views(created_at desc);
alter table public.menutap_menu_views enable row level security;
revoke all on public.menutap_menu_views from anon,authenticated;
grant insert(slug,source,table_label) on public.menutap_menu_views to anon,authenticated;
grant select on public.menutap_menu_views to authenticated;
create policy "Guest records published menu open" on public.menutap_menu_views for insert to anon,authenticated with check (slug in (select slug from public.menutap_restaurants where published and not suspended));
-- Anonymous needs only access to the suspension flag for this policy; unpublished or suspended rows remain hidden.
grant select(suspended) on public.menutap_restaurants to anon;
create policy "Paid owners read views" on public.menutap_menu_views for select to authenticated using (slug in (select r.slug from public.menutap_restaurants r join public.menutap_subscriptions s on r.id=s.restaurant_id where r.owner_id=(select auth.uid()) and s.plan in ('pro','business') and (s.expires_at is null or s.expires_at>now())));
create policy "Admins read menu views" on public.menutap_menu_views for select to authenticated using ((select exists(select 1 from public.menutap_admins where user_id=(select auth.uid()))));

create function public.menutap_view_summary(p_slug text default null) returns table(day date,opens bigint,qr_opens bigint)
language sql stable security invoker set search_path='' as $$
 select (v.created_at at time zone 'UTC')::date,count(*),count(*) filter(where v.source='qr')
 from public.menutap_menu_views v where v.created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC' - interval '29 days' and (p_slug is null or v.slug=p_slug)
 group by 1 order by 1
$$;
revoke all on function public.menutap_view_summary(text) from public,anon,authenticated;
grant execute on function public.menutap_view_summary(text) to authenticated;
