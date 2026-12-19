create table public.menutap_restaurants (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null unique references auth.users(id) on delete cascade default auth.uid(),
 slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 64 and slug <> 'demo'),
 menu jsonb not null check (jsonb_typeof(menu)='object' and jsonb_typeof(menu->'restaurant')='object' and jsonb_typeof(menu->'categories')='array' and jsonb_typeof(menu->'items')='array' and octet_length(menu::text) <= 524288),
 published boolean not null default false,
 version bigint not null default 1 check (version > 0),
 created_at timestamptz not null default now()
);
alter table public.menutap_restaurants enable row level security;
revoke all on public.menutap_restaurants from anon, authenticated;
grant select(slug,menu,published) on public.menutap_restaurants to anon;
grant select on public.menutap_restaurants to authenticated;
grant insert(slug,menu) on public.menutap_restaurants to authenticated;
grant update(menu,published,version) on public.menutap_restaurants to authenticated;
create policy "Public reads published menus" on public.menutap_restaurants for select to anon,authenticated using (published);
create policy "Owners read own restaurants" on public.menutap_restaurants for select to authenticated using (owner_id=(select auth.uid()));
create policy "Owners create own restaurants" on public.menutap_restaurants for insert to authenticated with check (owner_id=(select auth.uid()) and not published and (select coalesce((auth.jwt()->>'is_anonymous')::boolean,false))=false);
create policy "Owners update own restaurants" on public.menutap_restaurants for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('menutap-food','menutap-food',true,5242880,array['image/jpeg','image/png','image/webp']);
create policy "MenuTap owners upload own photos" on storage.objects for insert to authenticated with check (bucket_id='menutap-food' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy "MenuTap owners read own photo records" on storage.objects for select to authenticated using (bucket_id='menutap-food' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy "MenuTap owners delete own photos" on storage.objects for delete to authenticated using (bucket_id='menutap-food' and (storage.foldername(name))[1]=(select auth.uid())::text);
