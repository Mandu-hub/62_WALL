# 6-2 WALL — 1차 버전

6학년 2반 졸업 낙서 광장. 1차에는 **광장, 캐릭터, 이동, 카메라, 익명 로그인, 방 참여 코드, 닉네임, 실시간 멀티플레이, 설정**이 들어 있습니다.

낙서(스프레이, 밈, 스텐실), 캐릭터 꾸미기, 이모트, 운영자 기능, 단체사진은 아직 없습니다. 화면에도 해당 버튼을 넣지 않았습니다.

---

## 먼저 꼭 읽기: Supabase 요금제와 22명

Supabase는 실시간 메시지를 **보낸 것 1개 + 받은 사람 수만큼** 셉니다. 한 명이 위치를 한 번 보내면 나머지 21명이 받으니 22개입니다.

| 요금제 | 초당 메시지 한도 | 22명이 모두 움직일 때 (초당 4번 전송) |
|---|---|---|
| Free | 100 | 약 1,900개 → **한도 초과, 연결이 끊김** |
| Pro (지출 상한 켬) | 500 | 약 1,900개 → 한도 초과 |
| Pro (지출 상한 끔) | 2,500 | 가능 |

이 코드는 **움직일 때만** 위치를 보내서, 가만히 서 있는 친구는 메시지를 쓰지 않습니다. 그래도 22명이 동시에 뛰어다니면 무료 요금제로는 버틸 수 없습니다.

선택지:

1. **발표 당일만 Pro로 올리고 지출 상한(Spend Cap)을 끄기.** 10분 체험은 약 120만 메시지로 Pro 기본 제공량(500만) 안에 들어가서 추가 요금은 거의 없습니다. 끝나면 다시 Free로 내리면 됩니다. 선생님과 상의가 필요합니다.
2. **전송 횟수 낮추기.** `.env`의 `VITE_NET_HZ=1`로 하면 22명 기준 초당 약 480개라 Pro(지출 상한 켬)에서도 버팁니다. 대신 친구들 움직임이 덜 부드러워집니다.
3. 무료로 테스트할 때는 **4~5명까지만** 접속해서 확인하세요.

출처: Supabase Realtime Limits, Manage Realtime Messages usage 문서.

---

## 설치 순서 (약 15분)

### 1. Supabase 프로젝트 설정

대시보드에서:

- **Authentication → Sign In / Providers**
  - Allow anonymous sign-ins: **ON**
  - Allow new users to sign up: **ON**
  - Allow manual linking: **OFF**
- **Project Settings → Data API**
  - Enable Data API: **ON**
- **Realtime → Settings**
  - 공개 채널 허용(Allow public access): **OFF** → 방 참여자만 채널을 쓸 수 있게 됩니다.

### 2. 데이터베이스 만들기

1. `supabase/migrations/0001_stage1_users_rooms.sql` 파일을 엽니다.
2. 맨 아래 `'GRAFF62'`를 원하는 **방 참여 코드**로 바꿉니다. 영어와 숫자 추천, 대소문자 구분 없음.
3. 대시보드 **SQL Editor**에 전체를 붙여넣고 **Run**.
4. 참여 코드는 해시로만 저장되어 다시 볼 수 없으니 따로 적어 두세요.

나중에 코드를 바꾸려면 SQL Editor에서:

```sql
update public.rooms
set join_code_hash = extensions.crypt(upper('새코드'), extensions.gen_salt('bf'));
```

### 3. 내 컴퓨터에서 실행

Node.js 20 이상이 필요합니다.

```bash
npm install
cp .env.example .env     # 그리고 .env에 URL과 Publishable key 입력
npm run dev
```

`.env`에 넣는 값은 **Project Settings → API**에 있는 두 개뿐입니다.

- Project URL
- Publishable key (예전 이름 anon key)

**service_role 키, secret 키, DB 비밀번호는 절대 넣지 마세요.** 웹사이트 코드에 들어가면 누구나 볼 수 있습니다.

### 4. Vercel 배포

1. 이 폴더를 GitHub 저장소에 올립니다. (`.env`는 `.gitignore`에 있어서 안 올라갑니다.)
2. Vercel에서 저장소를 Import. Framework는 Vite로 자동 인식됩니다.
3. **Settings → Environment Variables**에 `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_NET_HZ` 추가.
4. Deploy.

---

## 사용법

1. 접속하면 자동으로 익명 계정이 만들어집니다.
2. **입장하기** → 처음 한 번 참여 코드 입력 → 닉네임 정하기 → 광장.
3. 같은 브라우저로 다시 오면 코드와 닉네임 없이 바로 들어갑니다.

| 키 | 기능 |
|---|---|
| W A S D / 방향키 | 이동 |
| 마우스 | 둘러보기 (화면 클릭 시 마우스 고정) |
| 휠 | 카메라 가까이/멀리 |
| Shift | 달리기 |
| Space | 점프 (벤치, 화단 위에 올라갈 수 있음) |
| Esc | 메뉴 |

서버 설정이 없거나 연결이 안 되면 **혼자 둘러보기**로 광장만 돌아다닐 수 있습니다. 인터넷이 안 될 때의 비상 시연용입니다.

---

## 1차에 들어간 것

- 3D 광장: 중앙 원형 광장과 조형물, 낙서 벽 6개(그중 1개는 단체사진 배경 벽), 단체사진 구역 표시, 벤치, 가로등, 화단, 담장, 바깥 건물과 나무
- 흰색 마네킹 캐릭터: 모델 파일 없이 코드로 제작. 걷기, 달리기, 점프 동작. 관절 구조가 있어 이후 이모트 추가 가능
- 3인칭 카메라: 마우스 회전, 휠 확대, 벽 통과 방지, 부드러운 추적
- 충돌: 벽과 소품에 막힘, 벤치와 화단은 점프해서 올라감, 광장 밖으로 못 나감
- 익명 로그인, 방 참여 코드(서버 확인, 10분에 8번 틀리면 잠금), 닉네임(중복 금지, 변경 가능)
- 실시간 멀티플레이: 접속자 목록, 위치·방향·걷기/달리기/점프 동기화, 부드러운 보간, 같은 계정 중복 표시 방지, 자동 재연결, 연결 상태 표시
- 설정(사용자별 서버 저장): 마우스 감도, 카메라 반응, 상하 반전, 전체 화면, 그래픽 품질(낮음/보통/높음), 그림자, 렌더링 해상도, 프레임 표시
- 처음 6초 동안 화면이 끊기면 그래픽 품질 자동으로 한 단계 낮춤

## 아직 없는 것 (다음 단계)

- 2차: 자유 스프레이, 밈, 스텐실, 낙서 저장
- 3차: 캐릭터 꾸미기, 이모트 8종, 하이파이브
- 4차: 운영자 로그인과 관리 기능, 단체사진, 작품 감상 모드
- 개인 복구 코드와 계정 전환 (공용 크롬북 대비)
- 소리

## 폴더 구조

```text
src/
  auth/session.ts           익명 로그인, 프로필, 방 참여
  camera/followCamera.ts    3인칭 카메라
  character/mannequin.ts    캐릭터 형상과 동작
  character/nameTag.ts      머리 위 닉네임
  controls/input.ts         키보드, 마우스
  controls/playerController.ts  이동, 점프, 충돌
  multiplayer/room.ts       Supabase Realtime 채널
  multiplayer/remotePlayers.ts  다른 친구 표시와 보간
  settings/settings.ts      개인 설정
  ui/                       화면과 스타일
  world/plaza.ts            광장
  world/textures.ts         바닥, 벽 등 텍스처 (코드로 그림)
  config.ts                 프로젝트 이름, 전송 횟수
supabase/migrations/        데이터베이스 SQL
```

프로젝트 이름은 `src/config.ts`의 `APP_NAME`만 바꾸면 됩니다.

## 사용한 외부 리소스

| 이름 | 용도 | 라이선스 |
|---|---|---|
| three.js | 3D 엔진 | MIT |
| @supabase/supabase-js | 서버 연결 | MIT |
| Pretendard | 본문 글꼴 | SIL Open Font License 1.1 |
| Black Han Sans (Fontsource) | 제목 글꼴 | SIL Open Font License 1.1 |

캐릭터, 광장, 텍스처는 모두 코드로 직접 만들었고 외부 모델이나 이미지는 쓰지 않았습니다.
