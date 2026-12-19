-- One original restaurant per owner; Business groups can add independent branch menus.
alter table public.menutap_restaurants add column branch_of uuid references public.menutap_restaurants(id) on delete cascade;
alter table public.menutap_restaurants add column group_suspended boolean not null default false;
alter table public.menutap_restaurants drop constraint menutap_restaurants_owner_id_key;
create unique index menutap_one_primary_per_owner on public.menutap_restaurants(owner_id) where branch_of is null;
create index menutap_owner_locations_idx on public.menutap_restaurants(owner_id);
create index menutap_branch_root_idx on public.menutap_restaurants(branch_of);
grant insert(branch_of) on public.menutap_restaurants to authenticated;
grant select(group_suspended) on public.menutap_restaurants to anon;
alter policy "Public reads published menus" on public.menutap_restaurants using (published and not suspended and not group_suspended);
alter policy "Guest records published menu open" on public.menutap_menu_views with check (slug in (select slug from public.menutap_restaurants where published and not suspended and not group_suspended));
alter policy "Paid owners read views" on public.menutap_menu_views using (slug in (select r.slug from public.menutap_restaurants r join public.menutap_subscriptions s on s.restaurant_id=coalesce(r.branch_of,r.id) where r.owner_id=(select auth.uid()) and s.plan in ('pro','business') and (s.expires_at is null or s.expires_at>now())));
alter policy "Guests submit feedback on enabled live menus" on public.menutap_feedback with check (exists(select 1 from public.menutap_restaurants r where r.slug=menutap_feedback.slug and r.published and not r.suspended and not r.group_suspended and r.menu->'restaurant'->'engagement'->'feedbackEnabled'='true'::jsonb));

create table public.menutap_staff (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.menutap_restaurants(id) on delete cascade,
 email text not null check(email=lower(btrim(email)) and char_length(email) between 3 and 254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
 user_id uuid references auth.users(id) on delete cascade,
 role text not null check(role in ('manager','editor','viewer')),
 created_at timestamptz not null default now(),
 unique(restaurant_id,email),
 unique(restaurant_id,user_id)
);
create index menutap_staff_user_idx on public.menutap_staff(user_id);
alter table public.menutap_staff enable row level security;
revoke all on public.menutap_staff from public,anon,authenticated;
grant select,delete on public.menutap_staff to authenticated;
grant insert(restaurant_id,email,role),update(role,user_id) on public.menutap_staff to authenticated;

-- Private helpers must not expose arbitrary tenant data; each consults the current authenticated identity.
grant usage on schema menutap_private to authenticated;
create function menutap_private.owns_location(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.menutap_restaurants r where r.id=p_id and r.owner_id=auth.uid())
$$;
create function menutap_private.active_business_owner(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.menutap_restaurants r join public.menutap_subscriptions s on s.restaurant_id=coalesce(r.branch_of,r.id)
 where r.id=p_id and r.owner_id=auth.uid() and not r.suspended and not r.group_suspended and s.plan='business' and (s.expires_at is null or s.expires_at>now()))
$$;
create function menutap_private.verified_email() returns text
language sql stable security definer set search_path='' as $$
 select lower(u.email) from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null
$$;
create function menutap_private.staff_role(p_id uuid) returns text
language sql stable security definer set search_path='' as $$
 select m.role from public.menutap_staff m join public.menutap_restaurants r on r.id=m.restaurant_id
 join public.menutap_subscriptions s on s.restaurant_id=coalesce(r.branch_of,r.id)
 where auth.uid() is not null and m.restaurant_id=p_id and m.user_id=auth.uid() and not r.suspended and not r.group_suspended and s.plan='business' and (s.expires_at is null or s.expires_at>now())
$$;
revoke all on function menutap_private.owns_location(uuid),menutap_private.active_business_owner(uuid),menutap_private.verified_email(),menutap_private.staff_role(uuid) from public,anon,authenticated;
grant execute on function menutap_private.owns_location(uuid),menutap_private.active_business_owner(uuid),menutap_private.verified_email(),menutap_private.staff_role(uuid) to authenticated;

create policy "Owners read staff" on public.menutap_staff for select to authenticated using (menutap_private.owns_location(restaurant_id));
create policy "Staff read own assignments and invitations" on public.menutap_staff for select to authenticated using (user_id=(select auth.uid()) or (user_id is null and email=(select menutap_private.verified_email())));
create policy "Business owners invite staff" on public.menutap_staff for insert to authenticated with check (user_id is null and menutap_private.active_business_owner(restaurant_id));
create policy "Business owners change staff roles" on public.menutap_staff for update to authenticated using (menutap_private.active_business_owner(restaurant_id)) with check (menutap_private.active_business_owner(restaurant_id));
create policy "Invitees accept own invitation" on public.menutap_staff for update to authenticated using (user_id is null and email=(select menutap_private.verified_email())) with check (user_id=(select auth.uid()) and email=(select menutap_private.verified_email()));
create policy "Owners revoke staff" on public.menutap_staff for delete to authenticated using (menutap_private.owns_location(restaurant_id));
create policy "Assigned active staff read locations" on public.menutap_restaurants for select to authenticated using (menutap_private.staff_role(id) is not null);
create policy "Assigned editors and managers update locations" on public.menutap_restaurants for update to authenticated using (menutap_private.staff_role(id) in ('editor','manager')) with check (menutap_private.staff_role(id) in ('editor','manager'));

create function menutap_private.guard_staff() returns trigger
language plpgsql security definer set search_path='' as $$
declare active_group boolean;
begin
 if auth.uid() is null then raise exception 'Authentication required' using errcode='42501';end if;
 if tg_op='INSERT' then
  if not menutap_private.active_business_owner(new.restaurant_id) or new.user_id is not null then raise exception 'Business owner required' using errcode='42501';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.restaurant_id::text,6731));
  if (select count(*) from public.menutap_staff where restaurant_id=new.restaurant_id)>=20 then raise exception 'Maximum 20 staff invitations or memberships per location';end if;
  return new;
 end if;
 if menutap_private.active_business_owner(old.restaurant_id) then
  if new.user_id is distinct from old.user_id then raise exception 'Only the invited account can accept' using errcode='42501';end if;
  return new;
 end if;
 select exists(select 1 from public.menutap_restaurants r join public.menutap_subscriptions s on s.restaurant_id=coalesce(r.branch_of,r.id) where r.id=old.restaurant_id and not r.suspended and not r.group_suspended and s.plan='business' and (s.expires_at is null or s.expires_at>now())) into active_group;
 if not active_group or old.user_id is not null or old.email is distinct from menutap_private.verified_email() or new.user_id is distinct from auth.uid() or new.role is distinct from old.role then raise exception 'Invitation cannot be accepted' using errcode='42501';end if;
 return new;
end $$;
revoke all on function menutap_private.guard_staff() from public,anon,authenticated;
create trigger menutap_guard_staff before insert or update on public.menutap_staff for each row execute function menutap_private.guard_staff();

-- Preserve all earlier Starter entitlements, ownership, and suspension rules.
create or replace function menutap_private.enforce_entitlements() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
 uid uuid:=auth.uid();
 is_admin boolean:=exists(select 1 from public.menutap_admins where user_id=uid);
 staff text;
 effective text:='starter';
 old_count integer:=0;
 old_r jsonb:='{}'::jsonb;
 new_r jsonb:=new.menu->'restaurant';
 root public.menutap_restaurants%rowtype;
begin
 if tg_op='INSERT' then
  if new.owner_id is distinct from uid or new.suspended or new.group_suspended or new.published then raise exception 'Invalid restaurant creation' using errcode='42501';end if;
  if new.branch_of is not null then
   select * into root from public.menutap_restaurants where id=new.branch_of and owner_id=uid and branch_of is null for update;
   if not found or root.suspended or root.group_suspended then raise exception 'Primary restaurant unavailable' using errcode='42501';end if;
   if not menutap_private.active_business_owner(root.id) then raise exception 'An active Business plan is required' using errcode='42501';end if;
   if (select count(*) from public.menutap_restaurants where branch_of=root.id)>=9 then raise exception 'Maximum 10 locations per Business group';end if;
   effective:='business';
  end if;
 else
  if new.branch_of is distinct from old.branch_of or new.owner_id is distinct from old.owner_id or new.slug is distinct from old.slug then raise exception 'Restaurant identity cannot be changed' using errcode='42501';end if;
  if new.suspended is distinct from old.suspended or new.group_suspended is distinct from old.group_suspended then
   if not is_admin then raise exception 'Only platform administrators may suspend a restaurant' using errcode='42501';end if;
   if new.menu is distinct from old.menu or new.published is distinct from old.published or new.version is distinct from old.version then raise exception 'Suspension updates must be separate from menu edits' using errcode='42501';end if;
   return new;
  end if;
  if old.owner_id is distinct from uid then
   staff:=menutap_private.staff_role(old.id);
   if staff not in ('manager','editor') or staff is null then
    if is_admin and new.menu is not distinct from old.menu and new.published is not distinct from old.published and new.version is not distinct from old.version then return new;end if;
    raise exception 'No menu editing permission' using errcode='42501';
   end if;
   if staff='editor' and (new.published is distinct from old.published or new.menu-'items'-'categories'-'categoryTranslations' is distinct from old.menu-'items'-'categories'-'categoryTranslations') then raise exception 'Editors may edit only menu items and categories' using errcode='42501';end if;
   effective:='business';
  else
   select case when plan<>'starter' and (expires_at is null or expires_at>now()) then plan else 'starter' end into effective from public.menutap_subscriptions where restaurant_id=coalesce(old.branch_of,old.id);
   effective:=coalesce(effective,'starter');
   if old.branch_of is not null and effective<>'business' then raise exception 'Renew Business to edit additional locations' using errcode='42501';end if;
  end if;
  if old.suspended or old.group_suspended then raise exception 'This restaurant is suspended' using errcode='42501';end if;
  old_count:=jsonb_array_length(old.menu->'items');old_r:=old.menu->'restaurant';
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

-- Root suspension propagates, without overwriting individually suspended branch flags.
create function menutap_private.propagate_group_suspension() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.branch_of is null and new.suspended is distinct from old.suspended then
  if not exists(select 1 from public.menutap_admins where user_id=auth.uid()) then raise exception 'Administrator required' using errcode='42501';end if;
  update public.menutap_restaurants set group_suspended=new.suspended where branch_of=new.id and group_suspended is distinct from new.suspended;
 end if;return new;
end $$;
revoke all on function menutap_private.propagate_group_suspension() from public,anon,authenticated;
create trigger menutap_propagate_group_suspension after update of suspended on public.menutap_restaurants for each row execute function menutap_private.propagate_group_suspension();

-- Keep billing at the primary restaurant, not at individual branches.
create function menutap_private.primary_billing_only() returns trigger
language plpgsql security invoker set search_path='' as $$
begin if exists(select 1 from public.menutap_restaurants where id=new.restaurant_id and branch_of is not null) then raise exception 'Billing applies to the primary restaurant only';end if;return new;end $$;
revoke all on function menutap_private.primary_billing_only() from public,anon,authenticated;
create trigger menutap_primary_subscription before insert or update on public.menutap_subscriptions for each row execute function menutap_private.primary_billing_only();
create trigger menutap_primary_request before insert or update on public.menutap_upgrade_requests for each row execute function menutap_private.primary_billing_only();
create trigger menutap_primary_payment before insert on public.menutap_payments for each row execute function menutap_private.primary_billing_only();

-- Invoker staff dashboard discovers only active assignments, using the private helper.
create function public.menutap_my_staff_role(p_id uuid) returns text
language sql stable security invoker set search_path='' as $$ select menutap_private.staff_role(p_id) $$;
revoke all on function public.menutap_my_staff_role(uuid) from public,anon,authenticated;
grant execute on function public.menutap_my_staff_role(uuid) to authenticated;

create or replace function menutap_private.guard_feedback() returns trigger
language plpgsql security definer set search_path='' as $$
declare minute_count integer; day_count integer;
begin
 if not exists(select 1 from public.menutap_restaurants r where r.slug=new.slug and r.published and not r.suspended and not r.group_suspended and r.menu->'restaurant'->'engagement'->'feedbackEnabled'='true'::jsonb) then
   raise exception 'Feedback is not available for this menu' using errcode='42501';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.slug,4829));
 select count(*) into minute_count from public.menutap_feedback where slug=new.slug and created_at>=now()-interval '1 minute';
 if minute_count>=60 then raise exception 'Feedback rate limit reached. Try later.' using errcode='P0001';end if;
 select count(*) into day_count from public.menutap_feedback where slug=new.slug and created_at>=now()-interval '24 hours';
 if day_count>=1000 then raise exception 'Feedback daily limit reached. Try later.' using errcode='P0001';end if;
 new.comment:=btrim(new.comment);
 return new;
end $$;
revoke all on function menutap_private.guard_feedback() from public,anon,authenticated;
