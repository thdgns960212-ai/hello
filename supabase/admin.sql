-- 관리용 SQL (Supabase 대시보드 SQL Editor에서만 실행. 앱/브라우저에서는 실행할 수 없음)

-- 1) 새 초대 링크 만들기: role 은 'editor' | 'member' | 'viewer'
--    결과로 나온 token 을 https://<도메인>/t/<trip_id>#k=<token> 형태로 공유
with t as (select encode(extensions.gen_random_bytes(32), 'hex') as token)
insert into public.trip_invites (trip_id, token_hash, role, label, expires_at)
select '<trip_id>', encode(extensions.digest(t.token, 'sha256'), 'hex'), 'member', '추가 멤버 링크', now() + interval '30 days'
from t returning label, role, (select token from t) as token;

-- 2) 링크 폐기 (이미 참여한 사람은 유지, 새 참여만 막힘)
-- update public.trip_invites set revoked = true where trip_id = '<trip_id>' and role = 'member';

-- 3) 참여자 확인 / 내보내기
-- select nickname, role, joined_at from public.trip_members where trip_id = '<trip_id>';
-- delete from public.trip_members where trip_id = '<trip_id>' and nickname = '<이름>';

-- 4) 사진 업로드 잠그기 / 열기 (편집자는 앱의 '사진' 탭에서도 가능)
-- update public.trips set allow_uploads = false where id = '<trip_id>';
