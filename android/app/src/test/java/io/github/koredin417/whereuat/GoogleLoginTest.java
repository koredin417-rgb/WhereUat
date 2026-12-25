package io.github.koredin417.whereuat;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialUnknownException;
import androidx.credentials.exceptions.NoCredentialException;

import org.junit.Test;

/** Google 로그인이 안 됐을 때 웹 화면에 보여 줄 글. */
public class GoogleLoginTest {
    @Test public void cancelled_isNeverSilentBecauseMissingAppRegistrationLooksLikeCancel() {
        String m = GoogleLogin.explain(new GetCredentialCancellationException("activity is cancelled by the user."));
        assertTrue(m, m.contains("Firebase 콘솔"));
        assertTrue(m, m.contains("activity is cancelled by the user."));
    }

    @Test public void noCredential_showsReasonFromAndroid() {
        String m = GoogleLogin.explain(new NoCredentialException("[28444] Developer console is not set up correctly."));
        assertTrue(m, m.contains("[28444] Developer console is not set up correctly."));
        assertTrue(m, m.contains("Firebase 콘솔"));
    }

    @Test public void otherFailure_showsKindAndReason() {
        assertEquals("Google 로그인을 하지 못했습니다. (GetCredentialUnknownException: boom)", GoogleLogin.explain(new GetCredentialUnknownException("boom")));
    }

    @Test public void failureWithoutReason_showsKindOnly() {
        assertEquals("Google 로그인을 하지 못했습니다. (GetCredentialUnknownException)", GoogleLogin.explain(new GetCredentialUnknownException()));
    }
}
