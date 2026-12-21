begin;

alter table public.documents
    add constraint documents_id_owner_unique unique (id, owner_id);

create table public.document_shares (
                                        document_id uuid not null,
                                        owner_id uuid not null,
                                        shared_with uuid not null references auth.users(id) on delete cascade,
                                        primary key (document_id, shared_with),
                                        foreign key (document_id, owner_id)
                                            references public.documents(id, owner_id) on delete cascade,
                                        check (owner_id <> shared_with)
);

create index document_shares_recipient_idx
    on public.document_shares (shared_with, document_id);

alter table public.document_shares enable row level security;
revoke all on public.document_shares from public, anon, authenticated;
grant select, insert on public.document_shares to authenticated;

create policy shares_select_participant
  on public.document_shares for select to authenticated
                                           using ((select auth.uid()) in (owner_id, shared_with));

create policy shares_insert_own
  on public.document_shares for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy documents_select_shared
  on public.documents for select to authenticated
                                            using (exists (
                                            select 1 from public.document_shares s
                                            where s.document_id = documents.id
                                            and s.shared_with = (select auth.uid())
                                            ));

create function public.share_demo_document(doc_id uuid, recipient_id uuid)
    returns void
    language sql
    security invoker
set search_path = ''
as $$
  insert into public.document_shares (document_id, owner_id, shared_with)
  values (doc_id, auth.uid(), recipient_id)
  on conflict (document_id, shared_with) do nothing;
$$;

revoke all on function public.share_demo_document(uuid, uuid) from public, anon;
grant execute on function public.share_demo_document(uuid, uuid) to authenticated;

commit;