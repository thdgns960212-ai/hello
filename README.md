# DSG 삿포로 신년 여행 — 일정·사진 공유 웹서비스

Claude 아티팩트로 만들었던 여행 수첩을 독립 웹앱으로 옮긴 프로젝트입니다.
디자인과 기능(일정·대안 맛집·사진·정산·준비물·예약)은 그대로이고, 전체 사진 갤러리 탭이 추가됐습니다.

## 구성
- Frontend: 순수 HTML/CSS/JS + Vite (`index.html`, `src/main.js`, `src/style.css`)
- Hosting: Vercel (`vercel.json` — `/t/:id` 를 SPA로 라우팅)
- DB/Auth/Storage: Supabase (`supabase/migrations/001_trip_schema.sql`)

## 접속 방식
`https://<도메인>/t/<trip_id>#k=<초대토큰>`
1. 처음 열면 Supabase 익명 로그인으로 기기별 사용자가 만들어집니다 (Claude 계정 불필요).
2. `#k=` 토큰을 `join_trip` 함수가 해시로 검증해 멤버로 등록하고, 이름을 한 번 입력합니다.
3. 등록 후 토큰은 주소창에서 지워집니다. `#` 뒤 값은 서버 로그에 남지 않습니다.

| 역할 | 할 수 있는 것 |
|---|---|
| editor | 일정·예약·준비물 수정, 업로드 허용 스위치 + member 권한 |
| member | 보기, 사진 올리기·내 사진 삭제, 경비 입력, 준비물 체크 |
| viewer | 보기만 |

## 보안
- 모든 테이블 RLS. 여행 멤버만 읽기, 역할별 쓰기. `trip_invites` 는 클라이언트 접근 불가.
- 토큰은 32바이트 랜덤값, DB에는 sha256 해시만 저장. 폐기·만료 가능 (`supabase/admin.sql`).
- 사진: 비공개 버킷 `photos`, 경로 `trip/user/file`, 10MB·이미지 형식만, 본인 폴더만 삭제, 1시간 서명 URL로 표시.
- 프론트엔드에는 공개용 publishable key 만 사용. Service Role Key 는 어디에도 넣지 않습니다.

## 로컬 실행
```bash
cp .env.example .env.local
npm install
npm run dev
```

## Vercel 환경변수
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
