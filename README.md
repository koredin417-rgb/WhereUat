# WhereUat

가족의 현재 위치와 대중교통 도착 예상 시각을 지도에서 함께 보는 페이지입니다.

https://koredin417-rgb.github.io/WhereUat/

## 기능

- **노선 지도:** 경로와 정류장, 버스와 열차의 예상 위치를 지도에 표시합니다.
- **도착 예상:** 현재 위치나 고른 지점부터 지점별 도착 시각을 계산합니다.
- **출발지와 도착지 변경:** 선택은 그 브라우저에만 저장됩니다.
- **가족 위치:** Google로 로그인한 가족 그룹끼리만 서로의 마지막 위치를 봅니다. 위치는 OwnTracks 앱이 보냅니다.

## 파일

| 파일 | 용도 |
|---|---|
| `index.html` | 페이지 본체, 노선과 시간표 |
| `family.js` | 로그인, 가족 그룹, 위치 표시 |
| `route.js` | 카카오 대중교통 길찾기 요청과 결과 저장 |
| `worker/route-proxy.js` | 카카오 REST API 키를 숨기는 길찾기 중계 서버 |
| `config.js` | Firebase 웹 설정, 카카오 지도 키, 길찾기 서버 주소 |
| `database.rules.json` | Firebase Realtime Database 접근 규칙. 고치면 Firebase 콘솔에도 다시 넣어야 합니다. |
| `artifact.html` | claude.ai 아티팩트로 만든 초기 버전 |

## 지금 들어 있는 노선

운정중앙역 → 서울역 → 동탄 방면 하나입니다. 노선은 `index.html`의 `BASE`에, 기본 출발지와 도착지는 `HOME`과 `DEST`에 있습니다.
출발지나 도착지를 바꾸면 역·정류장까지의 시간은 직선거리로 어림합니다.

## 길찾기

고른 출발지와 도착지의 경로는 카카오맵 대중교통 경로 조회 API로 찾습니다. 이 API는 공개하면 안 되는 REST API 키가 필요해서 Cloudflare Workers가 대신 요청합니다.

1. Cloudflare에 Worker를 만들고 `worker/route-proxy.js` 내용을 넣습니다.
2. Worker의 비밀 변수 `KAKAO_REST_KEY`에 카카오 REST API 키를 넣습니다. **저장소에는 커밋하지 않습니다.**
3. Worker 주소를 `config.js`의 `routeApi`에 적습니다.

무료 한도는 하루 1,000번이며, 찾은 경로는 브라우저에 7일 동안 저장합니다.

## 카카오맵

`config.js`의 `kakaoKey`에 JavaScript 키가 들어 있어 따로 입력할 것이 없습니다. 이 키는 카카오에 등록한 도메인에서만 동작합니다.
다른 주소에 올리려면 카카오 개발자 콘솔의 JavaScript SDK 도메인에 그 주소를 추가합니다. 카카오맵을 열지 못하면 OpenStreetMap이 나옵니다.

## 한계

- GTX-A 열차별 시각은 2025년 5월 1일 기준 표입니다.
- 버스와 지하철 위치는 실시간이 아니라 배차 간격으로 계산한 값입니다.
- 위치 공유 열쇠는 같은 가족 그룹원에게 보이므로, 믿을 수 있는 사람만 초대해야 합니다.
