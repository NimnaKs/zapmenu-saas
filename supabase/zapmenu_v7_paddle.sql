-- ZapMenu V7: Paddle Billing mirror tables (customers, subscriptions, transactions)
-- Server-side webhooks write via the Supabase service-role client.
-- Authenticated users may read only their own mirrored billing records.

create table if not exists public.customers (
  customer_id text primary key,
  email text not null check (email = lower(btrim(email)) and char_length(email) between 3 and 254),
  user_id uuid references auth.users(id) on delete set null,
  last_event_occurred_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customers_email_idx on public.customers(email);
create index if not exists customers_user_id_idx on public.customers(user_id);

alter table public.customers enable row level security;
revoke all on public.customers from public, anon, authenticated;
grant select on public.customers to authenticated;

drop policy if exists "Users read own Paddle customer" on public.customers;
create policy "Users read own Paddle customer"
  on public.customers
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (user_id is null and email = (select lower(u.email) from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null))
  );

create table if not exists public.subscriptions (
  subscription_id text primary key,
  customer_id text not null references public.customers(customer_id) on delete cascade,
  status text not null check (status in ('active', 'trialing', 'past_due', 'paused', 'canceled')),
  price_id text not null,
  product_id text not null,
  scheduled_change_action text,
  scheduled_change_at timestamptz,
  current_billing_period_ends_at timestamptz,
  last_event_occurred_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists subscriptions_customer_id_idx on public.subscriptions(customer_id, updated_at desc);
create index if not exists subscriptions_status_idx on public.subscriptions(status);

alter table public.subscriptions enable row level security;
revoke all on public.subscriptions from public, anon, authenticated;
grant select on public.subscriptions to authenticated;

drop policy if exists "Users read own Paddle subscriptions" on public.subscriptions;
create policy "Users read own Paddle subscriptions"
  on public.subscriptions
  for select
  to authenticated
  using (
    customer_id in (
      select c.customer_id
      from public.customers c
      where c.user_id = (select auth.uid())
    )
  );

create table if not exists public.paddle_transactions (
  transaction_id text primary key,
  customer_id text references public.customers(customer_id) on delete set null,
  subscription_id text references public.subscriptions(subscription_id) on delete set null,
  status text not null,
  currency_code text,
  total text,
  billed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists paddle_transactions_customer_idx on public.paddle_transactions(customer_id, created_at desc);

alter table public.paddle_transactions enable row level security;
revoke all on public.paddle_transactions from public, anon, authenticated;
grant select on public.paddle_transactions to authenticated;

drop policy if exists "Users read own Paddle transactions" on public.paddle_transactions;
create policy "Users read own Paddle transactions"
  on public.paddle_transactions
  for select
  to authenticated
  using (
    customer_id in (
      select c.customer_id
      from public.customers c
      where c.user_id = (select auth.uid())
    )
  );
