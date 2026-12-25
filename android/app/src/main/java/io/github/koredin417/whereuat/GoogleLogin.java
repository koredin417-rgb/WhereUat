package io.github.koredin417.whereuat;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.NoCredentialException;

import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

/**
 * 앱 안의 웹 화면에서는 Google이 로그인 창을 막으므로, Android의 계정 선택 창으로 로그인합니다.
 * Firebase 콘솔에 이 앱(패키지 이름과 서명 SHA-1)이 등록되어 있어야 토큰이 나옵니다.
 */
final class GoogleLogin implements Login {
    /** Firebase 프로젝트의 웹 클라이언트 ID. 비밀이 아니며, 받은 토큰을 웹 화면의 Firebase가 받아 주게 합니다. */
    private static final String WEB_CLIENT = "820276017416-2ad1su7clukc9p9vs496srfla5fgh2cm.apps.googleusercontent.com";

    @Override public void start(Activity a, Result r) {
        GetCredentialRequest req = new GetCredentialRequest.Builder().addCredentialOption(new GetSignInWithGoogleOption.Builder(WEB_CLIENT).build()).build();
        CredentialManager.create(a).getCredentialAsync(a, req, null, new Handler(Looper.getMainLooper())::post, new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
            @Override public void onResult(GetCredentialResponse res) {
                Credential c = res.getCredential();
                try {
                    if (c instanceof CustomCredential && c.getType().startsWith("com.google.android.libraries.identity.googleid.TYPE_GOOGLE_ID_TOKEN")) {
                        r.token(GoogleIdTokenCredential.createFrom(c.getData()).getIdToken());
                        return;
                    }
                } catch (RuntimeException e) { Log.w("WhereUat", "Google 토큰을 읽지 못함", e); }
                r.failed("Google 로그인 결과를 읽지 못했습니다.");
            }

            @Override public void onError(GetCredentialException e) {
                Log.w("WhereUat", "Google 로그인 실패", e);
                r.failed(explain(e));
            }
        });
    }

    /**
     * 로그인이 안 됐을 때 웹 화면에 보여 줄 글. Firebase 콘솔에 앱 등록이 빠져 있으면 Google은 계정을 고른 뒤
     * "취소"라고만 알려 주므로, 취소도 조용히 넘기지 않고 Google이 준 글을 그대로 붙입니다.
     */
    static String explain(GetCredentialException e) {
        String why = e.getMessage() == null ? "" : e.getMessage();
        if (e instanceof GetCredentialCancellationException || e instanceof NoCredentialException)
            return "Google 로그인이 끝나지 않았습니다. 계정을 골랐는데도 이 글이 나오면 Firebase 콘솔에 이 앱(패키지 이름, SHA-1)이 등록되어 있는지 확인해 주세요." + (why.isEmpty() ? "" : " (" + why + ")");
        return "Google 로그인을 하지 못했습니다. (" + e.getClass().getSimpleName() + (why.isEmpty() ? "" : ": " + why) + ")";
    }
}
