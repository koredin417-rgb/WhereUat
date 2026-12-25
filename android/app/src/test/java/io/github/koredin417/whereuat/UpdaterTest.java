package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;
import android.content.Intent;
import android.content.pm.PackageInstaller;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import java.nio.charset.StandardCharsets;
import java.util.List;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class UpdaterTest {
    private static final byte[] APK = "새 버전 설치 파일".getBytes(StandardCharsets.UTF_8);

    private final Application c = RuntimeEnvironment.getApplication();
    private FakeSite site;
    private long installed;

    @Before public void setUp() throws Exception {
        site = new FakeSite();
        installed = Updater.installed(c);
        shadowOf(c.getPackageManager()).setCanRequestPackageInstalls(true);
    }

    @After public void tearDown() throws Exception { site.close(); }

    private List<PackageInstaller.SessionInfo> sessions() { return c.getPackageManager().getPackageInstaller().getAllSessions(); }
    private Notification updateNote() { return shadowOf(c.getSystemService(NotificationManager.class)).getNotification(Updater.NOTE); }

    // ---------- 새 버전 찾기
    @Test public void installed_readsVersionCodeOfThisApp() { assertTrue(installed >= 2); }

    @Test public void run_saysUpToDateWhenSiteHasTheInstalledVersion() throws Exception {
        site.publish(installed, "지금 버전", APK);
        Updater.run(c, site.base());
        assertEquals("최신 버전입니다", Updater.status(c));
        assertTrue(sessions().isEmpty());
    }

    @Test public void run_handsNewerVersionToTheInstaller() throws Exception {
        site.publish(installed + 1, "9.9", APK);
        Updater.run(c, site.base());
        assertEquals(1, sessions().size());
        assertEquals(c.getPackageName(), sessions().get(0).getAppPackageName());
        assertEquals("새 버전 9.9 설치 중입니다. 앱이 잠깐 닫힐 수 있습니다", Updater.status(c));
    }

    @Test public void run_doesNotInstallFileThatDiffersFromVersionFile() throws Exception {
        site.publish(installed + 1, "9.9", APK);
        site.put("/apk/WhereUat.apk", 200, "버전 파일보다 먼저 바뀐 다른 파일".getBytes(StandardCharsets.UTF_8));
        Updater.run(c, site.base());
        assertTrue(sessions().isEmpty());
        assertEquals("새 버전을 확인하지 못했습니다", Updater.status(c));
    }

    @Test public void run_reportsFailureInsteadOfCrashingWhenSiteIsDown() throws Exception {
        String base = site.base();
        site.close();
        Updater.run(c, base);
        assertEquals("새 버전을 확인하지 못했습니다", Updater.status(c));
    }

    // ---------- 설치 허용이 꺼져 있을 때
    @Test public void run_asksToAllowInsteadOfInstallingWhenInstallsAreNotAllowed() throws Exception {
        shadowOf(c.getPackageManager()).setCanRequestPackageInstalls(false);
        site.publish(installed + 1, "9.9", APK);
        Updater.run(c, site.base());
        assertTrue(sessions().isEmpty());
        assertEquals("새 버전 9.9: 자동 업데이트를 허용해 주세요", Updater.status(c));
        assertNotNull(updateNote());
    }

    @Test public void run_asksToAllowOnlyOncePerVersion() throws Exception {
        shadowOf(c.getPackageManager()).setCanRequestPackageInstalls(false);
        site.publish(installed + 1, "9.9", APK);
        Updater.run(c, site.base());
        c.getSystemService(NotificationManager.class).cancel(Updater.NOTE);
        Updater.run(c, site.base());
        assertNull(updateNote());
    }

    // ---------- 얼마나 자주 확인하나
    @Test public void check_doesNotStartWhenCheckedRecently() {
        Updater.site = site.base();
        assertTrue(Updater.check(c, Updater.DAY, null));
        assertFalse(Updater.check(c, Updater.DAY, null));
    }

    private void waitUntilChecked() throws Exception {
        for (int i = 0; i < 250 && Updater.status(c).isEmpty(); i++) Thread.sleep(20);
        Thread.sleep(50); // 확인을 마친 뒤 다음 확인 시각을 적을 때까지
    }

    @Test public void check_triesAgainWithinTheHourWhenSiteCouldNotBeReached() throws Exception {
        Updater.site = site.base();
        site.close();
        Updater.check(c, Updater.DAY, null);
        waitUntilChecked();
        assertEquals("새 버전을 확인하지 못했습니다", Updater.status(c));
        long last = ShareService.prefs(c).getLong("upAt", 0), now = System.currentTimeMillis();
        assertFalse("끊겨 있는 동안 위치가 올 때마다 다시 묻습니다", UpdateCheck.due(now + 60_000, last, Updater.DAY));
        assertTrue("하루를 통째로 기다립니다", UpdateCheck.due(now + 61 * 60_000, last, Updater.DAY));
    }

    @Test public void check_waitsFullDayAfterSuccessfulCheck() throws Exception {
        Updater.site = site.base();
        site.publish(installed, "지금 버전", APK);
        Updater.check(c, Updater.DAY, null);
        waitUntilChecked();
        assertEquals("최신 버전입니다", Updater.status(c));
        assertFalse(UpdateCheck.due(System.currentTimeMillis() + 23 * 60 * 60_000L, ShareService.prefs(c).getLong("upAt", 0), Updater.DAY));
    }

    // ---------- 업데이트가 끝난 뒤
    @Test public void afterUpdate_statusSaysDoneEvenIfInstallerNeverReported() {
        Updater.say(c, "새 버전 9.9 설치 중입니다");
        new BootReceiver().onReceive(c, new Intent(Intent.ACTION_MY_PACKAGE_REPLACED));
        assertEquals("버전 " + Updater.version(c) + " 업데이트 완료", Updater.status(c));
    }

    @Test public void afterUpdate_notificationTellsWhichVersionIsNowInstalled() {
        new UpdateReceiver().onReceive(c, result(PackageInstaller.STATUS_PENDING_USER_ACTION).putExtra(Intent.EXTRA_INTENT, new Intent("confirm.install")));
        new BootReceiver().onReceive(c, new Intent(Intent.ACTION_MY_PACKAGE_REPLACED));
        assertEquals("WhereUat 업데이트 완료", shadowOf(updateNote()).getContentTitle().toString());
        assertEquals("설치된 버전: " + Updater.version(c), shadowOf(updateNote()).getContentText().toString());
    }

    @Test public void afterUpdate_notificationOpensAppScreenNotInstallScreen() {
        new UpdateReceiver().onReceive(c, result(PackageInstaller.STATUS_PENDING_USER_ACTION).putExtra(Intent.EXTRA_INTENT, new Intent("confirm.install")));
        new BootReceiver().onReceive(c, new Intent(Intent.ACTION_MY_PACKAGE_REPLACED));
        Intent tap = shadowOf(updateNote().contentIntent).getSavedIntent();
        assertEquals(MainActivity.class.getName(), tap.getComponent().getClassName());
        assertTrue(tap.getBooleanExtra("settings", false));
    }

    @Test public void afterReboot_statusIsLeftAlone() {
        Updater.say(c, "최신 버전입니다");
        new BootReceiver().onReceive(c, new Intent(Intent.ACTION_BOOT_COMPLETED));
        assertEquals("최신 버전입니다", Updater.status(c));
    }

    // ---------- 설치 결과
    private Intent result(int status) { return new Intent(c, UpdateReceiver.class).putExtra(PackageInstaller.EXTRA_STATUS, status).putExtra("name", "9.9"); }

    @Test public void receiver_showsNotificationThatOpensConfirmScreenWhenUserMustConfirm() {
        Intent confirm = new Intent("confirm.install");
        new UpdateReceiver().onReceive(c, result(PackageInstaller.STATUS_PENDING_USER_ACTION).putExtra(Intent.EXTRA_INTENT, confirm));
        assertNotNull(updateNote());
        assertEquals("confirm.install", shadowOf(updateNote().contentIntent).getSavedIntent().getAction());
        assertEquals("새 버전 9.9: 알림을 눌러 설치해 주세요", Updater.status(c));
    }

    @Test public void receiver_recordsSuccess() {
        new UpdateReceiver().onReceive(c, result(PackageInstaller.STATUS_SUCCESS));
        assertEquals("버전 9.9 업데이트 완료", Updater.status(c));
    }

    @Test public void receiver_successDoesNotRemoveTheUpdateDoneNotification() {
        new BootReceiver().onReceive(c, new Intent(Intent.ACTION_MY_PACKAGE_REPLACED));
        new UpdateReceiver().onReceive(c, result(PackageInstaller.STATUS_SUCCESS));
        assertNotNull(updateNote());
    }

    @Test public void receiver_recordsWhyInstallFailed() {
        new UpdateReceiver().onReceive(c, result(PackageInstaller.STATUS_FAILURE_INVALID).putExtra(PackageInstaller.EXTRA_STATUS_MESSAGE, "INSTALL_FAILED_UPDATE_INCOMPATIBLE"));
        assertEquals("업데이트하지 못했습니다: INSTALL_FAILED_UPDATE_INCOMPATIBLE", Updater.status(c));
    }
}
