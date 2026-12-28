package io.github.koredin417.whereuat;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** 휴대폰을 다시 켜거나 앱을 업데이트한 뒤에도 공유를 이어 갑니다. */
public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) Updater.updated(c);
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) return;
        if (ShareService.canBackground(c)) ShareService.start(c); else ShareService.stopped(c); // "항상 허용"이 아니면 Android가 뒤에서 켜 주지 않습니다
    }
}
