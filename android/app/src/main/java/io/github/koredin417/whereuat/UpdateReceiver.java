package io.github.koredin417.whereuat;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

/** Android가 알려 주는 설치 결과를 받습니다. 사람이 눌러야 하는 휴대폰에서는 설치 확인 화면으로 안내합니다. */
public class UpdateReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        String name = i.getStringExtra("name");
        int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = i.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm == null) return;
            confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            Updater.say(c, "새 버전 " + name + ": 알림을 눌러 설치해 주세요");
            Updater.note(c, "WhereUat 새 버전 " + name, "눌러서 설치해 주세요", PendingIntent.getActivity(c, 2, confirm, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
            try { c.startActivity(confirm); } catch (RuntimeException e) { /* 앱이 화면에 없으면 Android가 막습니다. 알림으로 안내합니다 */ }
        } else if (status == PackageInstaller.STATUS_SUCCESS) {
            Updater.say(c, "버전 " + name + " 업데이트 완료");
        } else {
            String why = i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
            Updater.say(c, "업데이트하지 못했습니다" + (why == null || why.isEmpty() ? "" : ": " + why));
        }
    }
}
