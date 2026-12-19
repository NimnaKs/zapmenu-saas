-- Customer feedback: anonymous insert-only; tenant owners and platform admins read.
create table public.menutap_feedback (
 id uuid primary key,
 slug text not null references public.menutap_restaurants(slug) on delete cascade,
 rating smallint not null check(rating between 1 and 5),
 comment text not null default '' check(char_length(comment)<=500),
 table_label text check(char_length(table_label)<=20),
 created_at timestamptz not null default now()
);
create index menutap_feedback_slug_date_idx on public.menutap_feedback(slug,created_at desc);
alter table public.menutap_feedback enable row level security;
revoke all on public.menutap_feedback from public,anon,authenticated;
grant insert(id,slug,rating,comment,table_label) on public.menutap_feedback to anon,authenticated;
grant select,delete on public.menutap_feedback to authenticated;
create policy "Guests submit feedback on enabled live menus" on public.menutap_feedback for insert to anon,authenticated
with check (exists(select 1 from public.menutap_restaurants r where r.slug=menutap_feedback.slug and r.published and not r.suspended and r.menu->'restaurant'->'engagement'->'feedbackEnabled'='true'::jsonb));
create policy "Owners read own feedback" on public.menutap_feedback for select to authenticated
using (slug in (select slug from public.menutap_restaurants where owner_id=(select auth.uid())));
create policy "Platform admins read feedback" on public.menutap_feedback for select to authenticated
using ((select exists(select 1 from public.menutap_admins where user_id=(select auth.uid()))));
create policy "Owners delete own feedback" on public.menutap_feedback for delete to authenticated
using (slug in (select slug from public.menutap_restaurants where owner_id=(select auth.uid())));

-- This non-exposed trigger sees aggregate counts without granting guests any read access.
-- Serialize inserts for one slug, then enforce coarse per-restaurant abuse limits.
create function menutap_private.guard_feedback() returns trigger
language plpgsql security definer set search_path='' as $$
declare minute_count integer; day_count integer;
begin
 if not exists(select 1 from public.menutap_restaurants r where r.slug=new.slug and r.published and not r.suspended and r.menu->'restaurant'->'engagement'->'feedbackEnabled'='true'::jsonb) then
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
create trigger menutap_feedback_guard before insert on public.menutap_feedback for each row execute function menutap_private.guard_feedback();

-- Owner-only aggregates rely on RLS; empty results for callers without access.
create function public.menutap_feedback_summary(p_slug text,p_since timestamptz)
returns table(rating smallint,total bigint)
language sql stable security invoker set search_path='' as $$
 select f.rating,count(*) from public.menutap_feedback f where f.slug=p_slug and f.created_at>=p_since group by f.rating order by f.rating
$$;
revoke all on function public.menutap_feedback_summary(text,timestamptz) from public,anon,authenticated;
grant execute on function public.menutap_feedback_summary(text,timestamptz) to authenticated;
