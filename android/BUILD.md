# WhereUat Android 앱 빌드

WhereUat 웹 화면을 앱 안에 띄우고, 화면이 꺼져 있어도 가족에게 위치를 보내는 앱입니다.

> 빌드와 자동 테스트(`./gradlew testReleaseUnitTest`)는 확인했습니다(JDK 21, Gradle 8.9, Android Gradle Plugin 8.7.3). 실제 휴대폰에서 확인할 것은 7번에 있습니다.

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

## 6. 웹과 맞물리는 부분

앱은 사이트(`https://koredin417-rgb.github.io/WhereUat/`)를 앱 안에 그대로 띄웁니다. 웹 화면(`family.js`)은 앱 안에서 열리면 `window.WhereUatApp`을 보고 다음을 앱에 맡깁니다.

- **로그인**: 앱 안의 웹 화면에서는 Google이 로그인 창을 막습니다. 앱이 Android의 계정 선택 창으로 로그인해 Google ID 토큰을 웹 화면에 넘깁니다.
- **위치 공유**: 가족 화면에서 내 위치 공유를 켜면 웹 화면이 열쇠를 앱에 넘기고, 앱이 화면이 꺼져 있어도 위치를 보냅니다. 따로 연결하는 단계는 없습니다. 한 자리에 3분 머물면 쉽니다: 위치를 저전력으로(예전 Android는 GPS 없이) 5분마다 묻고, 움직이면 곧바로 1분 간격으로 돌아옵니다. 큰 움직임 센서가 없는 휴대폰은 2분마다, 가족 알림을 켠 휴대폰은 알림이 늦지 않게 1분마다 묻습니다(`RestRules`).
- **가족 알림**: 가족 화면에서 알림을 켜면 웹 화면이 볼 사람과 장소, 로그인 정보를 앱에 넘깁니다(`alerts`). 앱은 내 위치 공유가 켜져 있는 동안 1~2분마다 가족의 위치를 읽어 도착, 출발, 배터리 부족, 끊김을 이 휴대폰에 알립니다. 서버는 없고, 내 위치 공유가 꺼져 있으면 알림도 오지 않습니다.
- **도착·퇴근 스케줄**: 각자 구역·시간대·요일을 여러 개(10개까지) 정하면 `dev/<열쇠>/plans`에 저장되고, 다른 가족의 앱이 그 시간대(10분 전부터)에만 1분마다 보다가 구역에 들어오면 "집에 거의 다 왔어요", 나가면 "회사에서 퇴근합니다"를 스케줄마다 하루 한 번 띄웁니다. 공휴일은 `config.js`의 `holidays`입니다. (1.10은 하나만 `home`에 두었고, 그것도 읽습니다.)
- **탑승 알림**: 경로 화면에서 켠 경로(`Rides`)는 타는 사람의 휴대폰에만 있습니다. 정류장에 있다가 노선을 따라 걷기보다 빠르게 나아가면(`RideRules`) 탄 것으로 보고 `dev/<열쇠>/ride`에 이름과 도착 예상을 적으면, 가족의 앱이 "80번 버스 탔어요 · 18:40쯤 도착 예상"을 띄웁니다. 확실하지 않으면 "탄 것 같아요"입니다. GTX-A는 역에서 위치가 2분 넘게 끊기면 중계 서버에 그 역을 떠난 열차를 묻습니다. 서버에는 언제 지켜볼지(`rides`)만 둡니다.
- **초절전 시간**: 휴대폰마다 정하고(`quiet`), 처음에는 00:00–06:00으로 켜져 있습니다. 그 시간에 쉬는 동안은 위치를 30분 경계마다 보내고(`eco: 1`) 가족 알림을 보지 않습니다. 그동안 생긴 일은 나중에도 알리지 않습니다. 움직이면 바로 보통 때로 돌아갑니다.
- **휴대폰 상태**: 웹 화면에서 켠 것만(`states("snd,mov,net,call,ear")`, 처음에는 모두 꺼짐) 위치를 보낼 때 함께 적습니다. `snd`(`dnd` 방해금지, `mute` 무음), `mov`(`walk`, `ride`), `net`(`wifi`, `cell`), `call`(1), `ear`(`music`, `ear`)이고, 끈 것과 모르는 것은 `null`입니다. 이것 때문에 더 깨거나 더 보내지 않습니다(`States`, `MoveRules`).
- **도와줘**: 서버가 보낸 알림에 `sos: "1"`이 있으면 "도와줘" 칸으로 무음이어도 알람 소리로 울리고, 보낸 사람(`who`)마다 하나씩 띄웁니다. `sos: "0"`이면 그 사람의 것을 지우고 글은 보통 알림으로 띄웁니다.
- **밝은 화면**: 웹 화면이 밝은지 어두운지 알려 주면(`theme`) 앱이 위아래 표시줄과 바탕색을 맞춥니다. 웹 화면의 밝기는 휴대폰의 다크 모드를 따릅니다(`res/values/styles.xml`의 `isLightTheme`).

Google 로그인이 되려면 Firebase 콘솔(프로젝트 설정 > 내 앱)에 Android 앱이 등록되어 있어야 합니다. 패키지 이름 `io.github.koredin417.whereuat`와 서명 열쇠의 SHA-1을 넣습니다. SHA-1은 `keytool -list -v -keystore whereuat.jks`로 봅니다. 등록이 빠지면 앱의 로그인 버튼에서 오류 글이 나옵니다.

`config.js`의 `androidApp`은 브라우저의 "화면이 꺼져도 공유" 안내에 나오는 설치 파일 주소입니다.

## 7. 휴대폰에서 확인할 것

1. APK를 설치합니다. "출처를 알 수 없는 앱" 허용이 필요합니다.
2. 앱을 열면 지도가 앱 안에 나오는지 봅니다. 위치 권한을 물으면 허용합니다.
3. 가족 화면에서 **Google로 로그인**을 누르고 계정을 고릅니다.
4. **내 위치 공유**를 켜고, 지도 아래 띠의 안내대로 "항상 허용"과 배터리 제한 풀기까지 마칩니다.
5. 화면을 끄고 10분 뒤, 다른 가족의 화면에서 위치가 갱신되는지 봅니다. 서버 시각에 맞춰 모두 함께, 멈춰 있으면 5분 경계(00, 05, 10분…)마다, 움직이면 매분 갱신됩니다(`ServerClock`).
6. 휴대폰을 다시 켠 뒤에도 공유 알림이 나오는지 봅니다.
7. 가족 화면의 **앱 설정**에서 **자동 업데이트 허용하기**를 누르고, 새 버전을 올린 뒤(8번) **업데이트 확인**을 누르면 스스로 새 버전으로 바뀌는지 봅니다.
8. 가족 한 사람의 알림(장소 도착과 출발, 배터리)을 켜고, 그 사람이 장소를 드나들 때 이 휴대폰에 알림이 오는지 봅니다. 처음 본 위치로는 알리지 않습니다. 화면을 꺼 둔 채로도 오는지 함께 봅니다.
9. 휴대폰의 다크 모드를 켜고 끄면서 웹 화면과 위아래 표시줄이 함께 밝아지고 어두워지는지, 앱을 다시 열 때 다른 색이 잠깐 비치지 않는지 봅니다.
10. 설정에서 상태를 켜고 무음, 방해금지, 통화, 이어폰, Wi-Fi 끄기를 하나씩 해 보며 다음에 보낸 위치에 함께 가는지 봅니다. 걷거나 차를 탈 때도 봅니다.
11. 다른 휴대폰에서 도와줘를 보내, 무음일 때와 방해금지일 때 알람 소리가 나는지 봅니다. 방해금지에서 알람을 막아 두었으면 울리지 않습니다.

삼성 휴대폰에서 공유가 멈추면 설정의 배터리 항목에서 WhereUat을 "절전 예외 앱"에 넣습니다.

## 8. 새 버전 내보내기 (자동 업데이트)

1. `app/build.gradle`의 `versionCode`를 1 올리고 `versionName`을 바꿉니다.
2. 이 폴더에서 `./release.sh`를 실행합니다(Windows는 Git Bash). 테스트와 빌드를 하고 `../apk/WhereUat.apk`와 `../apk/version.json`을 함께 바꿉니다.
   버전을 올리지 않았거나 서명 열쇠가 올라가 있는 앱과 다르면 멈춥니다.
3. 두 파일을 커밋해 `main`에 올립니다.

앱은 화면을 열 때와 위치를 공유하는 동안 하루에 한 번 `version.json`을 읽고, `versionCode`가 설치된 것보다 크면 `WhereUat.apk`를 받아 설치합니다.

- Android 12 이상: 이 앱의 "앱 설치"를 한 번 허용해 두면 묻지 않고 설치됩니다. 설치 중 앱이 잠깐 꺼졌다가 공유가 다시 이어집니다.
- Android 8~11: 알림을 눌러 **설치**를 한 번 눌러야 합니다.
- 같은 `whereuat.jks`로 서명한 파일만 Android가 받아 줍니다. 열쇠를 잃어버리면 자동 업데이트도 끝입니다.
- 받은 파일이 `version.json`의 `sha256`과 다르면 설치하지 않습니다.

## 코드 구조

| 파일 (`app/src/main/`) | 역할 |
|---|---|
| `java/.../MainActivity.java` | 웹 화면 띄우기, 권한 요청, 앱 설정 화면 |
| `java/.../WebBridge.java` | 웹 화면이 부르는 것(`window.WhereUatApp`) |
| `java/.../GoogleLogin.java` | Android 계정 선택 창으로 Google 로그인 |
| `java/.../ShareService.java` | 위치를 받아 Firebase로 보내기 |
| `java/.../States.java` | 위치와 함께 보내는 휴대폰 상태 읽기 |
| `java/.../MoveRules.java` | 걷는지 타고 가는지 정하는 규칙 (Android와 무관, PC에서 시험) |
| `java/.../AlertRules.java` | 가족 알림을 낼지 정하는 규칙 (Android와 무관, PC에서 시험) |
| `java/.../Hours.java` | 하루 중 시간대 (초절전 시간, 스케줄) |
| `java/.../AlertConfig.java` | 웹 화면이 넘긴 알림 설정 확인, 서버의 위치와 기억해 둔 상태 읽기 |
| `java/.../Alerts.java` | 가족의 위치 읽기(로그인 포함)와 알림 |
| `java/.../BootReceiver.java` | 재부팅과 업데이트 뒤 이어 가기 |
| `java/.../UpdateCheck.java` | `version.json` 읽기, 설치 파일 받기와 확인 |
| `java/.../Updater.java` | 새 버전 확인 시점, 설치 요청, 알림 |
| `java/.../UpdateReceiver.java` | 설치 결과 받기 |
| `res/values/styles.xml`, `res/values-night/styles.xml` | 앱이 뜨는 순간의 색, 웹 화면에 알려 줄 휴대폰의 다크 모드 |
| `AndroidManifest.xml` | 권한 |

앱에 넣는 라이브러리는 Google 로그인(androidx.credentials, googleid)뿐입니다. 테스트(`app/src/test/`)에는 JUnit과 Robolectric을 씁니다. 바꿀 때 함께 맞춰야 하는 값은 네 가지입니다.

- 사이트 주소: `MainActivity.java`의 `WEB`. 이 주소의 화면만 앱 기능을 부를 수 있습니다. 가족 알림이 로그인할 때도 이 주소를 Referer로 보냅니다.
- 웹 클라이언트 ID: `GoogleLogin.java`의 `WEB_CLIENT`가 Firebase 프로젝트의 것이어야 합니다.
- Firebase 주소: `ShareService.java`의 `DB`와 `config.js`의 `databaseURL`이 같은 데이터베이스여야 합니다.
- 업데이트 주소: `Updater.java`의 `site`가 `apk/` 폴더가 배포되는 주소여야 합니다.

위치 열쇠를 가진 사람은 그 이름으로 위치를 보낼 수 있습니다. 로그에 남기지 않습니다. 가족 알림이 쓰는 로그인 정보(refresh token, ID 토큰)도 주소와 오류 글에 들어 있으므로 로그에 남기지 않습니다.
