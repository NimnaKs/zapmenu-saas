-- V4: append-only operations log and atomic manual plan approval.
create table public.menutap_audit_log (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null,
 actor_id uuid,
 action text not null,
 details jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index menutap_audit_date_idx on public.menutap_audit_log(created_at desc,id);
alter table public.menutap_audit_log enable row level security;
revoke all on public.menutap_audit_log from public,anon,authenticated;
grant select on public.menutap_audit_log to authenticated;
create policy "Platform admins read audit" on public.menutap_audit_log for select to authenticated
using ((select exists(select 1 from public.menutap_admins where user_id=(select auth.uid()))));
create function menutap_private.audit_change() returns trigger
language plpgsql security definer set search_path='' as $$
declare rid uuid; event text; payload jsonb;
begin
 case tg_table_name
 when 'menutap_restaurants' then
  rid:=new.id;
  if tg_op='INSERT' then event:='restaurant.created';payload:=jsonb_build_object('slug',new.slug);
  elsif new.suspended is distinct from old.suspended then event:='restaurant.suspension';payload:=jsonb_build_object('suspended',new.suspended);
  elsif new.published is distinct from old.published then event:='restaurant.publication';payload:=jsonb_build_object('published',new.published);
  else return new;end if;
 when 'menutap_subscriptions' then
  rid:=new.restaurant_id;event:='subscription.changed';payload:=jsonb_build_object('plan',new.plan,'expires_at',new.expires_at);
 when 'menutap_upgrade_requests' then
  rid:=new.restaurant_id;event:='request.'||new.status;payload:=jsonb_build_object('plan',new.requested_plan,'request_id',new.id);
 when 'menutap_payments' then
  rid:=new.restaurant_id;event:='payment.recorded';payload:=jsonb_build_object('amount_cents',new.amount_cents,'currency',new.currency,'receipt_id',new.id);
 else return new;
 end case;
 insert into public.menutap_audit_log(restaurant_id,actor_id,action,details) values(rid,auth.uid(),event,payload);
 return new;
end $$;
revoke all on function menutap_private.audit_change() from public,anon,authenticated;
create trigger menutap_audit_restaurant after insert or update on public.menutap_restaurants for each row execute function menutap_private.audit_change();
create trigger menutap_audit_subscription after insert or update on public.menutap_subscriptions for each row execute function menutap_private.audit_change();
create trigger menutap_audit_request after insert or update on public.menutap_upgrade_requests for each row execute function menutap_private.audit_change();
create trigger menutap_audit_payment after insert on public.menutap_payments for each row execute function menutap_private.audit_change();

-- Invoker preserves RLS; status update and plan activation commit together.
create function public.menutap_approve_request(p_request uuid,p_expiry timestamptz) returns void
language plpgsql security invoker set search_path='' as $$
declare req public.menutap_upgrade_requests%rowtype;
begin
 if not exists(select 1 from public.menutap_admins where user_id=(select auth.uid())) then
  raise exception 'Administrator access required' using errcode='42501';
 end if;
 if p_expiry is not null and p_expiry<=now() then raise exception 'Expiry must be in the future';end if;
 update public.menutap_upgrade_requests set status='approved' where id=p_request and status='pending' returning * into req;
 if not found then raise exception 'Request is no longer pending';end if;
 if exists(select 1 from public.menutap_restaurants where id=req.restaurant_id and suspended) then raise exception 'Restore the restaurant before approving';end if;
 insert into public.menutap_subscriptions(restaurant_id,plan,expires_at,updated_at)
 values(req.restaurant_id,req.requested_plan,p_expiry,now())
 on conflict(restaurant_id) do update set plan=excluded.plan,expires_at=excluded.expires_at,updated_at=excluded.updated_at;
end $$;
revoke all on function public.menutap_approve_request(uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.menutap_approve_request(uuid,timestamptz) to authenticated;
