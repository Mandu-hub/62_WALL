-- =====================================================================
-- 1차: 사용자 프로필, 개인 설정, 방, 방 참여, 실시간 채널 권한
-- Supabase 대시보드 → SQL Editor 에 통째로 붙여넣고 Run.
-- 맨 아래 "방 만들기"의 참여 코드를 먼저 바꾸세요.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- 테이블 ----------

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  nickname    text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint nickname_format check (nickname ~ '^[가-힣A-Za-z0-9]{1,12}$')
);
-- 대소문자만 다른 같은 닉네임 금지 (사칭 방지 1차)
create unique index if not exists profiles_nickname_unique on public.profiles (lower(nickname));

create table if not exists public.user_settings (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  constraint settings_small check (pg_column_size(data) < 4096)
);

create table if not exists public.rooms (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  join_code_hash  text not null,              -- bcrypt 해시. 평문 코드는 저장하지 않음
  locked          boolean not null default false,  -- 낙서 잠금 (운영자 단계에서 사용)
  phase           text not null default 'open' check (phase in ('open', 'photo', 'ended')),
  created_at      timestamptz not null default now()
);

create table if not exists public.room_members (
  room_id    uuid not null references public.rooms(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  joined_at  timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index if not exists room_members_user_idx on public.room_members (user_id);

-- 참여 코드 무차별 대입 방지용 기록 (클라이언트 접근 불가)
create table if not exists public.join_attempts (
  user_id       uuid not null,
  attempted_at  timestamptz not null default now()
);
create index if not exists join_attempts_user_idx on public.join_attempts (user_id, attempted_at);

alter table public.profiles      enable row level security;
alter table public.user_settings enable row level security;
alter table public.rooms         enable row level security;
alter table public.room_members  enable row level security;
alter table public.join_attempts enable row level security;

-- ---------- updated_at 자동 갱신 ----------

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists user_settings_touch on public.user_settings;
create trigger user_settings_touch before update on public.user_settings
  for each row execute function public.touch_updated_at();

-- ---------- 권한 확인 함수 (RLS 안에서 재귀를 피하려고 security definer) ----------

create or replace function public.is_room_member(p_room uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_room is not null and exists (
    select 1 from public.room_members
    where room_id = p_room and user_id = (select auth.uid())
  );
$$;

create or replace function public.shares_room_with(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.room_members a
    join public.room_members b on a.room_id = b.room_id
    where a.user_id = (select auth.uid()) and b.user_id = p_user
  );
$$;

-- 'room:<uuid>' 형식의 채널 이름에서 방 ID를 꺼냄. 형식이 다르면 null
create or replace function public.room_id_from_topic(p_topic text)
returns uuid language sql immutable set search_path = '' as $$
  select case
    when p_topic ~ '^room:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then substring(p_topic from 6)::uuid
  end;
$$;

-- ---------- 방 참여: 코드는 서버에서만 확인 ----------

create or replace function public.join_room(p_code text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_code  text := upper(btrim(coalesce(p_code, '')));
  v_room  uuid;
  v_fails int;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if length(v_code) = 0 or length(v_code) > 32 then
    return jsonb_build_object('ok', false, 'error', 'wrong_code');
  end if;

  select count(*) into v_fails
  from public.join_attempts
  where user_id = v_uid and attempted_at > now() - interval '10 minutes';
  if v_fails >= 8 then
    return jsonb_build_object('ok', false, 'error', 'too_many_attempts');
  end if;

  select id into v_room
  from public.rooms
  where join_code_hash = extensions.crypt(v_code, join_code_hash)
  limit 1;

  if v_room is null then
    insert into public.join_attempts (user_id) values (v_uid);
    return jsonb_build_object('ok', false, 'error', 'wrong_code');
  end if;

  insert into public.room_members (room_id, user_id)
  values (v_room, v_uid)
  on conflict do nothing;

  return jsonb_build_object('ok', true, 'room_id', v_room);
end $$;

-- ---------- RLS 정책 ----------

drop policy if exists "profiles: 본인 또는 같은 방" on public.profiles;
create policy "profiles: 본인 또는 같은 방" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or public.shares_room_with(id));

drop policy if exists "profiles: 본인만 생성" on public.profiles;
create policy "profiles: 본인만 생성" on public.profiles
  for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists "profiles: 본인만 수정" on public.profiles;
create policy "profiles: 본인만 수정" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists "settings: 본인만" on public.user_settings;
create policy "settings: 본인만" on public.user_settings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "rooms: 참여자만 열람" on public.rooms;
create policy "rooms: 참여자만 열람" on public.rooms
  for select to authenticated
  using (public.is_room_member(id));

drop policy if exists "room_members: 같은 방 참여자만 열람" on public.room_members;
create policy "room_members: 같은 방 참여자만 열람" on public.room_members
  for select to authenticated
  using (public.is_room_member(room_id));
-- room_members 추가는 join_room() 함수로만 가능 (insert 정책 없음)

-- ---------- 테이블 권한 (자동 부여 OFF 설정에 맞춰 직접 지정) ----------

revoke all on public.profiles, public.user_settings, public.rooms,
              public.room_members, public.join_attempts from anon, authenticated;

grant usage on schema public to authenticated;
grant select                    on public.profiles      to authenticated;
grant insert (id, nickname)     on public.profiles      to authenticated;
grant update (id, nickname)     on public.profiles      to authenticated;
grant select                    on public.user_settings to authenticated;
grant insert (user_id, data)    on public.user_settings to authenticated;
grant update (user_id, data)    on public.user_settings to authenticated;
grant select (id, name, locked, phase, created_at) on public.rooms to authenticated;  -- 코드 해시는 못 읽음
grant select                    on public.room_members  to authenticated;

revoke all on function public.is_room_member(uuid)      from public, anon;
revoke all on function public.shares_room_with(uuid)    from public, anon;
revoke all on function public.room_id_from_topic(text)  from public, anon;
revoke all on function public.join_room(text)           from public, anon;
revoke all on function public.touch_updated_at()        from public, anon, authenticated;
grant execute on function public.is_room_member(uuid)     to authenticated;
grant execute on function public.shares_room_with(uuid)   to authenticated;
grant execute on function public.room_id_from_topic(text) to authenticated;
grant execute on function public.join_room(text)          to authenticated;

-- ---------- Realtime 채널 권한: 방 참여자만 'room:<방ID>' 채널 사용 ----------

drop policy if exists "room channel: 참여자만 수신" on realtime.messages;
create policy "room channel: 참여자만 수신" on realtime.messages
  for select to authenticated
  using (public.is_room_member(public.room_id_from_topic((select realtime.topic()))));

drop policy if exists "room channel: 참여자만 송신" on realtime.messages;
create policy "room channel: 참여자만 송신" on realtime.messages
  for insert to authenticated
  with check (public.is_room_member(public.room_id_from_topic((select realtime.topic()))));

-- ---------- 방 만들기 ----------
-- 'GRAFF62'를 원하는 참여 코드로 바꾸세요. 영어·숫자 추천, 대소문자 구분 없음.
-- 코드는 해시로만 저장돼서 나중에 DB에서 다시 볼 수 없으니 따로 적어 두세요.
insert into public.rooms (name, join_code_hash)
select '6학년 2반', extensions.crypt(upper('GRAFF62'), extensions.gen_salt('bf'))
where not exists (select 1 from public.rooms);
