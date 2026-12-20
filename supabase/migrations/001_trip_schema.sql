-- 여행 공유 서비스 스키마 (Supabase SQL Editor 또는 마이그레이션으로 실행)
create extension if not exists pgcrypto with schema extensions;

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  allow_uploads boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.trip_invites (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  token_hash text not null unique,            -- sha256(token) hex. 원문 토큰은 저장하지 않음
  role text not null check (role in ('editor','member','viewer')),
  label text,
  expires_at timestamptz,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.trip_members (
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('editor','member','viewer')),
  nickname text not null check (char_length(nickname) between 1 and 20),
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

create table public.items (
  trip_id uuid not null references public.trips(id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,80}$'),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (trip_id, id)
);
create table public.bookings (like public.items including all);
alter table public.bookings add foreign key (trip_id) references public.trips(id) on delete cascade;
create table public.packing_items (like public.items including all);
alter table public.packing_items add foreign key (trip_id) references public.trips(id) on delete cascade;

create table public.packing_checks (
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  done jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id text,
  path text not null unique,
  caption text check (char_length(caption) <= 300),
  created_at timestamptz not null default now()
);
create index photos_trip_idx on public.photos(trip_id);

create table public.expenses (
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,40}$'),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  amount numeric not null check (amount > 0 and amount < 100000000),
  cur text not null check (cur in ('JPY','KRW')),
  day int,
  split uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  primary key (trip_id, id)
);

-- 권한 도우미 (RLS 재귀 방지용 security definer)
create or replace function public.trip_role(p_trip text) returns text
language sql stable security definer set search_path = public as $$
  select role from public.trip_members where trip_id::text = p_trip and user_id = auth.uid()
$$;
create or replace function public.is_member(p_trip text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.trip_role(p_trip) is not null
$$;
create or replace function public.can_write(p_trip text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.trip_role(p_trip) in ('editor','member'), false)
$$;
create or replace function public.can_edit(p_trip text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.trip_role(p_trip) = 'editor', false)
$$;
create or replace function public.can_upload(p_trip text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.can_write(p_trip) and coalesce((select allow_uploads from public.trips where id::text = p_trip), false)
$$;

-- 초대 토큰으로 입장 (토큰은 해시로만 비교, 역할은 올라가기만 함)
create or replace function public.join_trip(p_trip uuid, p_token text, p_nickname text default null)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare v_role text; v_cur text; v_rank int; v_new int;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select role into v_role from public.trip_invites
   where trip_id = p_trip and token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and not revoked and (expires_at is null or expires_at > now());
  if v_role is null then raise exception 'invalid_invite'; end if;
  select role into v_cur from public.trip_members where trip_id = p_trip and user_id = auth.uid();
  if v_cur is null then
    if p_nickname is null or char_length(trim(p_nickname)) not between 1 and 20 then raise exception 'nickname_required'; end if;
    insert into public.trip_members(trip_id, user_id, role, nickname) values (p_trip, auth.uid(), v_role, trim(p_nickname));
    return v_role;
  end if;
  v_rank := array_position(array['viewer','member','editor'], v_cur);
  v_new  := array_position(array['viewer','member','editor'], v_role);
  if v_new > v_rank then
    update public.trip_members set role = v_role where trip_id = p_trip and user_id = auth.uid();
    return v_role;
  end if;
  return v_cur;
end $$;
revoke all on function public.join_trip(uuid, text, text) from public, anon;
grant execute on function public.join_trip(uuid, text, text) to authenticated;

-- RLS
alter table public.trips enable row level security;
alter table public.trip_invites enable row level security;
alter table public.trip_members enable row level security;
alter table public.items enable row level security;
alter table public.bookings enable row level security;
alter table public.packing_items enable row level security;
alter table public.packing_checks enable row level security;
alter table public.photos enable row level security;
alter table public.expenses enable row level security;

create policy trips_read on public.trips for select to authenticated using (public.is_member(id::text));
create policy trips_edit on public.trips for update to authenticated using (public.can_edit(id::text)) with check (public.can_edit(id::text));
revoke update on public.trips from authenticated; grant update (allow_uploads) on public.trips to authenticated;
-- trip_invites: 정책 없음 = 클라이언트에서 읽기/쓰기 불가

create policy members_read on public.trip_members for select to authenticated using (public.is_member(trip_id::text));
create policy members_rename on public.trip_members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke insert, update, delete on public.trip_members from authenticated; grant update (nickname) on public.trip_members to authenticated;

do $$ declare t text; begin
  foreach t in array array['items','bookings','packing_items'] loop
    execute format('create policy %1$s_read on public.%1$s for select to authenticated using (public.is_member(trip_id::text))', t);
    execute format('create policy %1$s_ins on public.%1$s for insert to authenticated with check (public.can_edit(trip_id::text))', t);
    execute format('create policy %1$s_upd on public.%1$s for update to authenticated using (public.can_edit(trip_id::text)) with check (public.can_edit(trip_id::text))', t);
    execute format('create policy %1$s_del on public.%1$s for delete to authenticated using (public.can_edit(trip_id::text))', t);
  end loop;
end $$;

create policy checks_read on public.packing_checks for select to authenticated using (public.is_member(trip_id::text));
create policy checks_ins on public.packing_checks for insert to authenticated with check (user_id = auth.uid() and public.can_write(trip_id::text));
create policy checks_upd on public.packing_checks for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_write(trip_id::text));

create policy photos_read on public.photos for select to authenticated using (public.is_member(trip_id::text));
create policy photos_ins on public.photos for insert to authenticated with check (
  user_id = auth.uid() and public.can_upload(trip_id::text)
  and split_part(path,'/',1) = trip_id::text and split_part(path,'/',2) = auth.uid()::text);
create policy photos_upd on public.photos for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_write(trip_id::text));
create policy photos_del on public.photos for delete to authenticated using (user_id = auth.uid());
revoke update on public.photos from authenticated; grant update (caption) on public.photos to authenticated;

create policy exp_read on public.expenses for select to authenticated using (public.is_member(trip_id::text));
create policy exp_ins on public.expenses for insert to authenticated with check (user_id = auth.uid() and public.can_write(trip_id::text));
create policy exp_upd on public.expenses for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_write(trip_id::text));
create policy exp_del on public.expenses for delete to authenticated using (user_id = auth.uid());

revoke all on all tables in schema public from anon;

-- Storage: 비공개 버킷, 10MB, 이미지 형식만
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos','photos', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','image/heif']);

create policy photos_obj_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_member((storage.foldername(name))[1]));
create policy photos_obj_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[2] = auth.uid()::text
              and public.can_upload((storage.foldername(name))[1]));
create policy photos_obj_del on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[2] = auth.uid()::text);

-- 실시간 반영
alter publication supabase_realtime add table public.items, public.bookings, public.packing_items,
  public.packing_checks, public.photos, public.expenses, public.trip_members, public.trips;

-- 권한 도우미는 로그인한 사용자만 (본인 역할만 알려줌)
revoke execute on function public.trip_role(text), public.is_member(text), public.can_write(text), public.can_edit(text), public.can_upload(text) from public, anon;
grant execute on function public.trip_role(text), public.is_member(text), public.can_write(text), public.can_edit(text), public.can_upload(text) to authenticated;
