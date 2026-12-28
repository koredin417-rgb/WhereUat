# WhereUat

가족의 현재 위치와 대중교통 도착 예상 시각을 지도에서 함께 보는 페이지입니다.

https://koredin417-rgb.github.io/WhereUat/

## 기능

- **길찾기:** 출발지와 도착지를 검색하거나 지도에서 고르고, 소요 시간과 다음 차를 비교합니다.
- **실시간 도착:** 버스, 지하철, GTX-A의 실시간 정보를 먼저 씁니다. 아직 출발하지 않은 차는 시간표, 자료가 없는 노선은 어림값으로 채우고 화면에 구분해 표시합니다.
- **내 위치:** 타고 있는 차는 언제나 휴대폰 위치에 그립니다. 지하에서 신호가 끊기면 열차 속도로 추정합니다.
- **가족 위치:** 같은 지도에 사람마다 다른 색으로 표시합니다. 이 페이지를 열어 둔 동안 위치를 보내며, 화면이 꺼져도 보내려면 휴대폰 앱이 필요합니다. 각자 위치 공유를 끌 수 있고, 끄면 다른 가족에게 오프라인으로 보입니다.

## 파일

| 파일 | 용도 |
|---|---|
| `index.html`, `style.css` | 화면 구조와 모양 |
| `core.js` | 경로 상태와 시각 계산 |
| `view.js` | 목록과 상세 화면 그리기 |
| `app.js` | 다시 그리기, 실시간 갱신, 길찾기, 휴대폰 위치 |
| `pick.js` | 시간 설정 창과 장소 검색 창 |
| `map.js` | 지도, 차량, 가족 표시 |
| `timetable.js` | 실시간 도착과 시간표 |
| `route.js` | 카카오 대중교통 길찾기 요청과 결과 저장 |
| `tabs.js` | 휴대폰 화면 아래의 지도 · 경로 · 가족 탭 |
| `motion.js` | 물결, 굴러가는 숫자처럼 여러 화면이 같이 쓰는 움직임 |
| `family.js` | 로그인, 가족 그룹, 위치 공유 |
| `worker/route-proxy.js` | 인증키를 숨기는 중계 서버(Cloudflare Workers) |
| `worker/family-alerts.js` | 가족 알림 서버(Cloudflare Workers). 1분마다 가족 위치를 보고 알릴 일이 있을 때만 푸시를 보냅니다. |
| `icons/`, `manifest.webmanifest` | 브라우저 탭과 휴대폰 홈 화면 아이콘 |
| `apk/WhereUat.apk` | `android/`를 빌드해 서명한 설치 파일. 가족 화면의 "화면이 꺼져도 공유"에서 내려받습니다. |
| `apk/version.json` | 올려 둔 설치 파일의 버전. 설치된 앱이 이것을 보고 스스로 업데이트합니다. `android/release.sh`가 만듭니다. |
| `android/` | 화면이 꺼져도 위치를 보내는 Android 앱. 서명 열쇠(`keystore.properties`, `*.jks`)는 커밋하지 않습니다. |
| `config.js` | Firebase 웹 설정, 카카오 지도 키, 중계 서버 주소 |
| `database.rules.json` | Firebase Realtime Database 접근 규칙. 고치면 Firebase 콘솔에도 다시 넣어야 합니다. |
| `artifact.html` | claude.ai 아티팩트로 만든 초기 버전 |

## 자료 출처

| 자료 | 출처 | 키 |
|---|---|---|
| 지하철 실시간 도착, GTX-A 열차 위치 | 서울 열린데이터광장 실시간 지하철 | Worker 비밀 변수 `SEOUL_KEY` |
| 버스 실시간 도착 | 공공데이터포털 경기도 버스도착정보, 서울시 정류소정보 | Worker 비밀 변수 `DATA_GO_KR_KEY` |
| 전국 버스·지하철 시간표 | [Transitous](https://transitous.org/sources/) (국가교통DB) | 없음 |
| GTX-A 시간표 | 역 시간표를 옮겨 적음 (`timetable.js`) | 없음 |

실시간 키가 없으면 시간표로 동작합니다. 실시간 자료는 각각 하루 1,000번까지 무료입니다.

## 길찾기

고른 출발지와 도착지의 경로는 카카오맵 대중교통 경로 조회 API로 찾습니다. 이 API는 공개하면 안 되는 REST API 키가 필요해서 Cloudflare Workers가 대신 요청합니다.

1. Cloudflare에 Worker를 만들고 `worker/route-proxy.js` 내용을 넣습니다.
2. Worker의 비밀 변수 `KAKAO_REST_KEY`에 카카오 REST API 키를 넣습니다. **저장소에는 커밋하지 않습니다.**
3. Worker 주소를 `config.js`의 `routeApi`에 적습니다.

무료 한도는 하루 1,000번이며, 찾은 경로는 브라우저에 7일 동안 저장합니다.

## 가족 알림 서버

이 서버가 없거나 멈추면 Android 앱이 전처럼 1분마다 직접 가족 위치를 봅니다.

1. Firebase 콘솔의 Realtime Database 규칙에 `database.rules.json`을 다시 넣습니다.
2. Cloudflare에 `whereuat-alerts`라는 Worker를 하나 더 만들고, Settings → Builds → Connect에서 이 저장소를 고릅니다. main에 올릴 때마다 스스로 배포됩니다(`wrangler.toml`). Worker 주소에 나오는 "서버 코드" 번호로 새 코드가 들어갔는지 봅니다. 연결하지 않으면 `worker/family-alerts.js` 내용을 직접 붙여넣습니다.
3. Firebase 콘솔의 프로젝트 설정 → 서비스 계정에서 새 비공개 키를 만들고, 받은 JSON 글을 Worker의 비밀 변수 `FIREBASE_KEY`에 넣습니다. **저장소에는 커밋하지 않습니다.**
4. Worker의 Cron Trigger에 `* * * * *`(1분마다)를 넣습니다. Worker 주소를 열면 잘 도는지 나옵니다.
5. Firebase에 등록한 Android 앱 번호를 `config.js`의 `androidAppId`에 적습니다.

## 카카오맵

`config.js`의 `kakaoKey`에 JavaScript 키가 들어 있어 따로 입력할 것이 없습니다. 이 키는 카카오에 등록한 도메인에서만 동작합니다.
다른 주소에 올리려면 카카오 개발자 콘솔의 JavaScript SDK 도메인에 그 주소를 추가합니다. 카카오맵을 열지 못하면 OpenStreetMap이 나옵니다.

## 한계

- GTX-A 시간표는 서울역~운정중앙 2025년 3월, 수서~동탄 2026년 9월 개정 기준입니다.
- 버스 위치는 도착 예정 시각에서 계산한 값이고, GTX-A 위치는 역 단위입니다.
- 새로 생긴 정류장은 시간표 자료에 없을 수 있습니다. 이때 가까운 정류장 시각으로 추정합니다.
- 위치 공유 열쇠는 같은 가족 그룹원에게 보이므로, 믿을 수 있는 사람만 초대해야 합니다.
