#!/usr/bin/env bash
# 새 버전을 사이트에 올릴 준비를 합니다.
# 테스트와 빌드를 하고, 서명이 지금 올라가 있는 앱과 같은지 본 다음, apk/WhereUat.apk와 apk/version.json을 함께 바꿉니다.
# 앱은 version.json의 versionCode가 설치된 것보다 크면 WhereUat.apk를 받아 스스로 설치합니다.
set -euo pipefail
cd "$(dirname "$0")"
site=../apk
out=app/build/outputs/apk/release
stop() { echo "중단: $*" >&2; exit 1; }
field() { sed -n "s/.*\"$1\": *\"\{0,1\}\([^\",}]*\).*/\1/p" "$2" | head -n 1; }
signer() { "$apksigner" verify --print-certs "$1" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p'; }

[ -f keystore.properties ] || stop "keystore.properties가 없습니다. 같은 열쇠로 서명해야 설치된 앱이 업데이트됩니다 (BUILD.md 4번)."
apksigner=$(ls "${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"/build-tools/*/apksigner 2>/dev/null | sort -V | tail -n 1 || true)
[ -n "$apksigner" ] || stop "apksigner를 찾지 못했습니다. ANDROID_HOME을 Android SDK 폴더로 지정하세요."

rm -f "$out"/*.apk
./gradlew --no-daemon -q testReleaseUnitTest assembleRelease
apk=$out/app-release.apk
[ -f "$apk" ] || stop "서명된 APK가 만들어지지 않았습니다."
"$apksigner" verify --min-sdk-version 26 "$apk" >/dev/null || stop "APK 서명이 올바르지 않습니다."

code=$(field versionCode "$out/output-metadata.json")
name=$(field versionName "$out/output-metadata.json")
[ -n "$code" ] && [ -n "$name" ] || stop "빌드 결과에서 버전을 읽지 못했습니다."
if [ -f "$site/version.json" ]; then
    old=$(field versionCode "$site/version.json")
    [ "$code" -gt "$old" ] || stop "app/build.gradle의 versionCode($code)를 올리세요. 사이트에는 이미 $old 이(가) 있습니다."
fi
if [ -f "$site/WhereUat.apk" ]; then
    [ "$(signer "$apk")" = "$(signer "$site/WhereUat.apk")" ] || stop "서명 열쇠가 지금 올라가 있는 앱과 다릅니다. 이대로 올리면 아무 휴대폰도 업데이트되지 않습니다."
fi

mkdir -p "$site"
cp "$apk" "$site/WhereUat.apk"
sha=$(sha256sum "$site/WhereUat.apk" | cut -d ' ' -f 1)
printf '{"versionCode":%s,"versionName":"%s","sha256":"%s"}\n' "$code" "$name" "$sha" > "$site/version.json"
echo "준비됨: 버전 $name ($code). apk/WhereUat.apk와 apk/version.json을 함께 커밋해 main에 올리면 앱들이 하루 안에 업데이트됩니다."
