// 웹에 공개되는 설정입니다. Firebase 웹 설정은 비밀값이 아니며, 접근은 database.rules.json이 막습니다.
window.APP_CONFIG = {
  kakaoKey: '1ce205b5555b3bdcd4f9c973464fad48', // 카카오 JavaScript 키(공개용). 카카오에 등록한 도메인에서만 동작합니다.
  routeApi: 'https://whereuat.koredin417.workers.dev/',      // 길찾기 중계 서버(worker/route-proxy.js) 주소. 비어 있으면 기본 노선만 계산합니다.
  androidApp: 'apk/WhereUat.apk', // 화면이 꺼져도 위치를 보내는 Android 앱의 설치 파일. 비어 있으면 OwnTracks 안내가 나옵니다.
  firebase: {
    apiKey: 'AIzaSyBcr0bvyl2x64RtKE0autFY-R3RNy4m3W8',
    authDomain: 'whereuat-37e0d.firebaseapp.com',
    databaseURL: 'https://whereuat-37e0d-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'whereuat-37e0d',
    appId: '1:820276017416:web:3f81f0cac128a97f4114bd'
  }
};
