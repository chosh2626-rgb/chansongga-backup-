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

## 배포 (Render — 권장)
실시간 통신(WebSocket)이 필요하므로 **Render** 에서 서버를 실행합니다.
1. https://render.com → New → **Blueprint** (또는 Web Service) → 이 GitHub 저장소 선택
2. Build: `npm install`, Start: `npm start` (render.yaml 에 이미 설정됨)
3. 배포된 주소(예: `https://hymn-quiz.onrender.com`)를 큰 화면에서 열면 끝

> 무료 플랜은 15분 동안 접속이 없으면 잠들어서, 처음 열 때 30초~1분 걸릴 수 있습니다. 행사 전에 미리 한 번 열어 두세요.

## Vercel 에 화면만 올리기 (선택)
Vercel은 실시간 서버를 계속 켜 둘 수 없어서 **게임 서버는 Render**에 두고, 화면만 Vercel에 올릴 수 있습니다.
1. `public/config.js` 의 `window.SERVER_URL` 에 Render 주소를 넣고 커밋
2. https://vercel.com → Add New Project → 이 저장소 Import (vercel.json 이 `public` 폴더를 배포)

## 문제(찬송가) 추가·수정
`data/hymns.js` 파일을 고치면 됩니다.
- `melody`: `"G4:2 B4:1"` = 솔(4옥타브) 2박, 시 1박 … 브라우저가 직접 연주합니다.
- 실제 음원(mp3)을 쓰려면 `public/audio/305.mp3` 처럼 넣고
  `audio: { src: "/audio/305.mp3", start: 0, duration: 8 }` 를 추가하세요. (저작권이 허락된 음원만 사용하세요)
- 오답 보기 제목은 `extraTitles` 에 추가

문제당 제한 시간은 환경변수 `TIME_LIMIT`(기본 20초)로 바꿀 수 있습니다.

## 내 컴퓨터에서 실행
```
npm install
npm start   # http://localhost:3000
```
