// 웹에 공개되는 설정입니다. Firebase 웹 설정은 비밀값이 아니며, 접근은 database.rules.json이 막습니다.
window.APP_CONFIG = {
  kakaoKey: '1ce205b5555b3bdcd4f9c973464fad48', // 카카오 JavaScript 키(공개용). 카카오에 등록한 도메인에서만 동작합니다.
  routeApi: 'https://whereuat.koredin417.workers.dev/',      // 길찾기 중계 서버(worker/route-proxy.js) 주소. 비어 있으면 기본 노선만 계산합니다.
  alertApi: 'https://whereuat-alerts.koredin417.workers.dev/', // 가족 알림 서버(worker/family-alerts.js) 주소. 설정에서 기록을 보고 시험 알림을 보낼 때 씁니다
  androidApp: 'apk/WhereUat.apk', // 화면이 꺼져도 위치를 보내는 Android 앱의 설치 파일. 비어 있으면 OwnTracks 안내가 나옵니다.
  // 귀가 알림에서 빼는 공휴일(대체공휴일 포함). 임시공휴일과 선거일은 정해지면 여기에 더하면 됩니다.
  holidays: {
    2026: '12-25',
    2027: '01-01 02-06 02-07 02-08 02-09 03-01 05-01 05-03 05-05 05-13 06-06 07-17 07-19 08-15 08-16 09-14 09-15 09-16 10-03 10-04 10-09 10-11 12-25 12-27',
    2028: '01-01 01-26 01-27 01-28 03-01 05-01 05-02 05-05 06-06 07-17 08-15 10-02 10-03 10-04 10-05 10-09 12-25',
    2029: '01-01 02-12 02-13 02-14 03-01 05-01 05-05 05-07 05-20 05-21 06-06 07-17 08-15 09-21 09-22 09-23 09-24 10-03 10-09 12-25',
    2030: '01-01 02-02 02-03 02-04 02-05 03-01 05-01 05-05 05-06 05-09 06-06 07-17 08-15 09-11 09-12 09-13 10-03 10-09 12-25',
    2031: '01-01 01-22 01-23 01-24 03-01 03-03 05-01 05-05 05-28 06-06 07-17 08-15 09-30 10-01 10-02 10-03 10-09 12-25',
  },
  firebase: {
    apiKey: 'AIzaSyBcr0bvyl2x64RtKE0autFY-R3RNy4m3W8',
    authDomain: 'whereuat-37e0d.firebaseapp.com',
    databaseURL: 'https://whereuat-37e0d-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'whereuat-37e0d',
    appId: '1:820276017416:web:3f81f0cac128a97f4114bd',
    androidAppId: '1:820276017416:android:bd5287c9ad1db77b4114bd' // Firebase에 등록한 Android 앱 번호(1:…:android:…). 넣으면 앱이 가족 확인을 worker/family-alerts.js에 맡기고 푸시로 받습니다
  }
};
