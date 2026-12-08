-- Customer outreach history for the generator tracker.
--
-- Additive only. This creates a new table. It does not alter customers,
-- generators, generator_work_orders, or generator_search_view.
--
-- NOT APPLIED. This file is in the repo so Joe can apply it. Do not run it
-- until he approves. Applying it does not deploy the website.
--
-- Where: Supabase project "Isom Multi Company Time Tracker"
--        ref bbynofhxrweymlkawntz
--        https://supabase.com/dashboard/project/bbynofhxrweymlkawntz/sql/new
--
-- Apply:
--   1. Open the SQL editor link above.
--   2. Paste this file, including the statements and skipping this comment
--      block if you prefer. Running the whole file is safe: the rollback
--      is in a comment at the bottom and will not execute.
--   3. Run it once.
--   4. Confirm public.customer_contact_log exists and is empty.
--
-- The Netlify functions read and write this table with the service role,
-- the same way they use customers and generators. Until this table exists,
-- the customer list still loads and the Last contacted column stays empty.
--
-- Rollback (run only this, and only if you want to remove the new notes):
--
--   drop table if exists public.customer_contact_log;
--
-- That drop removes outreach notes only. Customers, generators, and work
-- orders stay as they are.

create table public.customer_contact_log (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  contacted_on date not null,
  note text not null,
  created_at timestamptz not null default now(),
  constraint customer_contact_log_note_not_blank check (length(btrim(note)) > 0)
);

comment on table public.customer_contact_log is
  'One row per outreach to a generator customer. New notes are inserted. Earlier rows are not updated.';

comment on column public.customer_contact_log.contacted_on is
  'The date Daryl reached the customer (call, email, visit, and so on).';

comment on column public.customer_contact_log.note is
  'What outreach was done on contacted_on.';

-- Latest-note lookups and "newest first" history for one customer.
create index customer_contact_log_customer_id_contacted_on_idx
  on public.customer_contact_log (customer_id, contacted_on desc, created_at desc);

-- Match customers, generators, and generator_work_orders:
-- RLS is enabled and there are no policies, so the anon and authenticated
-- Data API roles cannot read or write rows. The service role used by the
-- Netlify functions bypasses RLS, which is how those tables are accessed.
alter table public.customer_contact_log enable row level security;

grant select, insert, update, delete, truncate, references, trigger
  on table public.customer_contact_log
  to anon, authenticated, service_role;
