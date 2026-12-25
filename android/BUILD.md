# WhereUat Android 앱 빌드

화면이 꺼져 있어도 가족에게 위치를 보내는 앱입니다. 지도는 앱에 넣지 않고 브라우저 화면(Custom Tab)으로 엽니다.

> 빌드는 확인했습니다(JDK 21, Gradle 8.9, Android Gradle Plugin 8.7.3). 실제 휴대폰에서는 아직 실행해 보지 않았습니다.

## 1. 준비

[Android Studio](https://developer.android.com/studio)만 설치하면 됩니다. Java와 SDK 도구가 함께 들어옵니다.

| 항목 | 버전 |
|---|---|
| JDK | 17 이상 (Android Studio에 들어 있는 것 사용) |
| Gradle | 8.9 (`gradle-wrapper.properties`에 지정) |
| Android Gradle Plugin | 8.7.3 |
| compileSdk / targetSdk | 35 |
| minSdk | 26 (Android 8.0 이상) |

## 2. 프로젝트 열기

1. Android Studio에서 **Open**을 누르고 이 `android` 폴더를 고릅니다. 상위 폴더가 아니라 `settings.gradle`이 있는 폴더입니다.
2. SDK Platform 35가 없다고 나오면 설치를 누르고 약관에 동의합니다.
3. Gradle Sync가 끝날 때까지 기다립니다.
4. 플러그인을 올리라는 안내(AGP Upgrade)는 첫 빌드가 될 때까지 넘깁니다.

Android Studio 없이 명령줄로만 빌드하려면 JDK 17 이상과 Android SDK(Platform 35)를 설치하고 `ANDROID_HOME`을 SDK 폴더로 지정합니다. Gradle은 `gradlew`가 알아서 받습니다.

## 3. 시험용으로 실행

휴대폰에서 개발자 옵션의 USB 디버깅을 켜고 연결한 뒤 **Run**을 누릅니다.
시험용 앱과 배포용 앱은 서명이 달라 서로 덮어 설치할 수 없습니다. 배포용을 설치하기 전에 시험용을 지웁니다.

## 4. 서명 열쇠 만들기 (처음 한 번)

PowerShell에서 이 `android` 폴더로 이동해 실행합니다. 비밀번호를 물으면 직접 정합니다.

```powershell
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore whereuat.jks -alias whereuat -keyalg RSA -keysize 2048 -validity 10000
```

같은 폴더에 `keystore.properties`를 만듭니다. 두 비밀번호는 같습니다.

```properties
storeFile=whereuat.jks
storePassword=정한 비밀번호
keyAlias=whereuat
keyPassword=정한 비밀번호
```

- 두 파일은 `.gitignore`에 있습니다. 저장소가 공개이므로 절대 커밋하지 않습니다.
- `whereuat.jks`와 비밀번호를 따로 백업합니다. 잃어버리면 업데이트를 설치할 수 없어 가족 모두 앱을 지우고 다시 설치해야 합니다.

## 5. 배포용 APK 만들기

Android Studio의 Terminal에서 실행합니다. macOS와 Linux에서는 `./gradlew assembleRelease`입니다.

```powershell
.\gradlew.bat assembleRelease
```

Java를 찾지 못하면 먼저 실행합니다.

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
```

명령줄 대신 메뉴의 **Build > Generate Signed App Bundle / APK > APK**에서 `whereuat.jks`를 골라도 됩니다. 저장 위치는 마지막 화면에 나옵니다.

명령줄 결과는 `app/build/outputs/apk/release/app-release.apk`입니다. 이름이 `app-release-unsigned.apk`이면 `keystore.properties`를 읽지 못한 것이고, 이 파일은 설치되지 않습니다.

## 6. 웹과 연결하기

앱은 웹의 가족 화면에 있는 **앱과 연결하기** 링크로 열쇠를 받습니다. 이 링크가 나오려면 두 가지가 필요합니다.

1. "화면이 꺼져도 공유" 버튼이 들어간 새 `family.js`가 배포되어 있어야 합니다.
2. APK를 받을 주소(예: GitHub Releases)를 `config.js`의 `APP_CONFIG`에 넣고 배포해야 합니다. 넣기 전에는 OwnTracks 안내가 나옵니다.

```js
androidApp: 'https://github.com/koredin417-rgb/WhereUat/releases/latest/download/app-release.apk',
```

`config.js`를 고치면 `index.html`의 `config.js?v=` 숫자도 하나 올립니다.

## 7. 휴대폰에서 확인할 것

1. APK를 설치합니다. "출처를 알 수 없는 앱" 허용이 필요합니다.
2. Chrome에서 WhereUat에 로그인하고 가족 화면에서 **내 위치 공유**를 켭니다.
3. **화면이 꺼져도 공유 > 앱과 연결하기**를 누르고 앱에서 **시작**을 누릅니다.
4. 위치를 허용하고, 이어서 "항상 허용"과 배터리 제한 풀기까지 마칩니다.
5. 웹에 "휴대폰 앱이 계속 보내고 있습니다"가 나오는지 봅니다.
6. 화면을 끄고 10분 뒤, 다른 가족의 화면에서 위치가 갱신되는지 봅니다. 멈춰 있으면 약 5분마다 갱신됩니다.
7. 휴대폰을 다시 켠 뒤에도 공유 알림이 나오는지 봅니다.
8. 웹에서 공유를 끄면, 다음 전송 때 알림이 "위치 공유가 꺼져 있습니다"로 바뀌는지 봅니다.

삼성 휴대폰에서 공유가 멈추면 설정의 배터리 항목에서 WhereUat을 "절전 예외 앱"에 넣습니다.

## 8. 업데이트할 때

`app/build.gradle`의 `versionCode`를 1 올리고 같은 `whereuat.jks`로 서명합니다.

## 코드 구조

| 파일 (`app/src/main/`) | 역할 |
|---|---|
| `java/.../MainActivity.java` | 연결 확인, 권한 요청, 지도 열기 |
| `java/.../ShareService.java` | 위치를 받아 Firebase로 보내기 |
| `java/.../BootReceiver.java` | 재부팅과 업데이트 뒤 이어 가기 |
| `AndroidManifest.xml` | 권한과 `whereuat://share` 링크 |

외부 라이브러리는 쓰지 않습니다. 바꿀 때 함께 맞춰야 하는 값은 두 가지입니다.

- 패키지 이름 `io.github.koredin417.whereuat`: `family.js`의 `appLink`와 같아야 합니다.
- Firebase 주소: `ShareService.java`의 `DB`와 `config.js`의 `databaseURL`이 같은 데이터베이스여야 합니다.

연결 링크의 열쇠를 가진 사람은 그 이름으로 위치를 보낼 수 있습니다. 화면 캡처나 로그에 남기지 않습니다.
