-- 결제 수단(현금/카드) + 영수증·스크린샷 증빙
alter table public.expenses add column method text not null default '현금' check (method in ('현금','카드'));

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  expense_id text,
  path text not null unique,
  caption text check (char_length(caption) <= 300),
  created_at timestamptz not null default now(),
  foreign key (trip_id, expense_id) references public.expenses(trip_id, id) on delete set null (expense_id)
);
create index receipts_trip_idx on public.receipts(trip_id);
alter table public.receipts enable row level security;
create policy rc_read on public.receipts for select to authenticated using (public.is_member(trip_id::text));
create policy rc_ins on public.receipts for insert to authenticated with check (
  user_id = auth.uid() and public.can_write(trip_id::text)
  and split_part(path,'/',1) = trip_id::text and split_part(path,'/',2) = auth.uid()::text);
create policy rc_upd on public.receipts for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_write(trip_id::text));
create policy rc_del on public.receipts for delete to authenticated using (user_id = auth.uid());
revoke all on public.receipts from anon;
revoke update on public.receipts from authenticated; grant update (caption, expense_id) on public.receipts to authenticated;

-- 영수증 전용 비공개 버킷 (사진 업로드 잠금과 무관, 멤버 이상만)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts','receipts', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','image/heif']);
create policy rc_obj_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.is_member((storage.foldername(name))[1]));
create policy rc_obj_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (storage.foldername(name))[2] = auth.uid()::text and public.can_write((storage.foldername(name))[1]));
create policy rc_obj_del on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[2] = auth.uid()::text);

alter publication supabase_realtime add table public.receipts;
