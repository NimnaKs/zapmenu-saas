create or replace function menutap_private.enforce_entitlements() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
 is_admin boolean := exists(select 1 from public.menutap_admins where user_id=(select auth.uid()));
 effective text := 'starter';
 old_count integer := 0;
 old_r jsonb := '{}'::jsonb;
 new_r jsonb := new.menu->'restaurant';
begin
 if tg_op='UPDATE' then
  if new.suspended is distinct from old.suspended then
   if not is_admin then raise exception 'Only platform administrators may suspend a restaurant' using errcode='42501';end if;
   if new.menu is distinct from old.menu or new.published is distinct from old.published or new.version is distinct from old.version then raise exception 'Suspension updates must be separate from menu edits' using errcode='42501';end if;
   return new;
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
