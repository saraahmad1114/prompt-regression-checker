-- Optional Supabase schema (PRD stack). The $0 default in this repo is
-- file-based history (history/runs.json) — no account needed. Use this
-- schema only if Sara creates a free Supabase project and wants hosted
-- history; writes must happen server/CI-side with the service-role key,
-- never from the browser, and never with fork-PR secrets.

create table if not exists prompt_runs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  repo text not null,
  pr_number int,
  provider text not null,            -- e.g. 'Gemini (gemini-2.0-flash)' or 'MOCK ...'
  threshold numeric not null default 80,
  blocked boolean not null,
  old_pass_rate numeric not null,
  new_pass_rate numeric not null,
  old_latency_ms int,
  new_latency_ms int,
  est_cost_usd numeric               -- estimate; see README formula
);

create table if not exists prompt_case_results (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references prompt_runs(id) on delete cascade,
  case_id text not null,
  old_pass boolean not null,
  new_pass boolean not null,
  new_output text
);

create index if not exists prompt_runs_pr_idx on prompt_runs (repo, pr_number, created_at desc);

alter table prompt_runs enable row level security;
alter table prompt_case_results enable row level security;
-- No public policies by default: anon/authenticated get nothing.
-- Add a read-only policy only for a public demo with synthetic data, e.g.:
-- create policy "public read demo runs" on prompt_runs for select using (true);
-- create policy "public read demo cases" on prompt_case_results for select using (true);
