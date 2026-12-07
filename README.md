# 🎵 찬송가 첫 소절 퀴즈

큰 화면(진행자)에서 찬송가 첫 소절이 나오면, 참가자들이 휴대폰으로 4지선다 중 정답을 누르는 실시간 퀴즈입니다.
가장 빨리 맞힌 사람이 큰 화면에 크게 표시됩니다.

## 진행 방법
1. 큰 화면에서 사이트 주소를 열고 **방 만들기** 클릭
2. 참가자는 화면의 **QR**을 찍고 → 이름 입력 → 나이대 선택(30대 미만 / 40대 / 50대 / 60대 / 70대 / 80대 이상)
3. **게임 시작** → 첫 소절이 재생되면 휴대폰에서 ▲◆●■ 중 하나 선택
4. 정답 발표 화면: ⚡가장 빨리 맞힌 사람 · 빠른 정답 TOP5 · 나이대별 1등 · 전체 순위
5. 마지막 문제 후 🏆 시상대

점수: 정답 500점 + 빠르기 보너스(최대 500점) + 1등 보너스 200점

## Vercel 배포 (권장)
화면(`public/`)과 게임 서버(`api/`)가 모두 Vercel 한 곳에서 돌아갑니다.
게임 상태는 무료 **Upstash Redis**에 저장합니다. 처음 한 번만 연결하면 됩니다.

1. https://vercel.com 로그인 → **Add New… → Project** → GitHub 저장소 `chansongga-backup-` **Import** → **Deploy**
   (설정은 그대로 두세요. `vercel.json`이 알아서 맞춰 줍니다)
2. 만들어진 프로젝트 → **Storage** 탭 → **Upstash** (Redis) → **Create** → 무료(Free) 플랜 선택 → 이 프로젝트에 **Connect**
3. **Deployments** 탭 → 가장 최근 배포의 ⋯ → **Redeploy** (환경변수가 적용되도록)
4. `https://프로젝트이름.vercel.app` 을 큰 화면에서 열면 끝!

> Redis 연결을 빼먹으면 큰 화면 위쪽에 "Redis 저장소가 연결되지 않았습니다" 라고 빨간 줄이 나옵니다.
> Upstash(`UPSTASH_REDIS_REST_URL`, `KV_REST_API_URL`, 접두어 붙은 이름 포함)와 일반 Redis(`REDIS_URL`, Redis Cloud 등) 모두 인식합니다.
> **연결한 뒤에는 꼭 Redeploy** 해야 적용됩니다.

### 동작 방식
Vercel은 실시간 연결(WebSocket)을 유지할 수 없어서, 큰 화면과 휴대폰이 **1초마다** 서버에 상태를 물어봅니다.
문제마다 3·2·1 준비 시간이 있고, 답한 시간은 서버 시계로 재기 때문에 휴대폰마다 시간 차이가 없습니다.
Upstash 무료 플랜(월 50만 회 요청)으로 50명이 10문제 게임을 여러 번 할 수 있습니다.

## Render 또는 내 컴퓨터에서 실행 (선택)
Redis 없이 메모리로 돌아갑니다.
```
npm install
npm start   # http://localhost:3000
```
Render: New → Blueprint → 이 저장소 선택 (`render.yaml` 사용)

## 문제(찬송가) 추가·수정
`data/hymns.js` 파일을 고치면 됩니다.
- `melody`: `"G4:2 B4:1"` = 솔(4옥타브) 2박, 시 1박 … 브라우저가 직접 연주합니다.
- 실제 음원(mp3)을 쓰려면 `public/audio/305.mp3` 처럼 넣고
  `audio: { src: "/audio/305.mp3", start: 0, duration: 8 }` 를 추가하세요. (저작권이 허락된 음원만 사용하세요)
- 오답 보기 제목은 `extraTitles` 에 추가

문제당 제한 시간은 환경변수 `TIME_LIMIT`(기본 20초)로 바꿀 수 있습니다.
