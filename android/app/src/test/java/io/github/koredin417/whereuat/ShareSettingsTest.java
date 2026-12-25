package io.github.koredin417.whereuat;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.content.Context;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class ShareSettingsTest {
    private final Context c = RuntimeEnvironment.getApplication();

    @Test public void on_isFalseUntilLinkedToFamily() {
        ShareService.prefs(c).edit().putBoolean("on", true).apply();
        assertFalse(ShareService.on(c));
    }

    @Test public void on_isTrueOnceLinkedAndTurnedOn() {
        ShareService.prefs(c).edit().putString("token", "0123456789abcdef0123456789abcdef01234567").putBoolean("on", true).apply();
        assertTrue(ShareService.on(c));
    }
}
