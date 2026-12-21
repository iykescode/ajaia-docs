begin;

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default 'Untitled document'
    constraint documents_title_length check (char_length(title) between 1 and 200),
  content jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The app validates the full editor schema; this guards the JSON document envelope.
  constraint documents_content_is_document check (
    coalesce(
      jsonb_typeof(content) = 'object'
      and content ->> 'type' = 'doc'
      and jsonb_typeof(content -> 'content') = 'array',
      false
    )
  )
);

create index documents_owner_updated_at_idx
  on public.documents (owner_id, updated_at desc);

create function public.set_document_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_at = old.created_at;
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_document_updated_at() from public, anon, authenticated;

create trigger documents_updated_at
  before update on public.documents
  for each row execute function public.set_document_updated_at();

alter table public.documents enable row level security;
alter table public.documents force row level security;

-- No anonymous or delete access is needed for this slice. Authenticated requests
-- still need to satisfy the policies below, including direct REST requests.
revoke all on table public.documents from public, anon, authenticated;
grant select, insert, update on table public.documents to authenticated;
grant all on table public.documents to service_role;

create policy documents_select_own
  on public.documents for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy documents_insert_own
  on public.documents for insert to authenticated
  with check ((select auth.uid()) = owner_id);

-- USING limits existing rows; WITH CHECK prevents transferring ownership.
create policy documents_update_own
  on public.documents for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

commit;
