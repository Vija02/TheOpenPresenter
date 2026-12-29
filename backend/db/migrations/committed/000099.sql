--! Previous: sha1:eb280b5155e8602a085ce4f862ec0aa7f12ba7c1
--! Hash: sha1:c9da87f37587cf682dea0d8916ba5a480e1712c4

--! split: 1-current.sql
-- Enter migration here

--! split: 100-reset.sql
drop table if exists app_private.ai_usage;

--! split: 300-ai-usage.sql
create table app_private.ai_usage (
  id uuid primary key default gen_random_uuid(),

  -- Shared by every call one request makes
  run_id uuid not null,

  -- Rows outlive their owner so totals stay right
  organization_id uuid
    references app_public.organizations (id) on delete set null,
  user_id uuid
    references app_public.users (id) on delete set null,
  feature text not null,
  -- The provider profile, e.g. `layout.vision`
  profile text,
  model text not null,
  status text not null
    check (status in ('completed', 'cancelled', 'failed')),

  -- Null when nothing was charged, e.g. the provider refused the call
  prompt_tokens integer,
  completion_tokens integer,
  total_tokens integer,
  reasoning_tokens integer,
  cached_prompt_tokens integer,
  cache_write_tokens integer,
  -- Guessed from the text, as the call ended before the provider counted
  tokens_estimated boolean not null,
  
  -- Our own sum from list prices. Rounds up, so it is not the bill.
  cost_usd numeric,
  provider_response_id text,
  duration_ms integer not null,
  created_at timestamptz not null default now()
);
create index on app_private.ai_usage (organization_id, created_at);
create index on app_private.ai_usage (user_id);
create index on app_private.ai_usage (created_at);
alter table app_private.ai_usage enable row level security;
