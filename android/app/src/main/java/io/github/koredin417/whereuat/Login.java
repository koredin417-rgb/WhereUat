package io.github.koredin417.whereuat;

import android.app.Activity;

/** Google 계정을 고르게 하고, 웹 화면이 Firebase에 로그인할 때 쓸 Google ID 토큰을 받아 옵니다. */
interface Login {
    interface Result {
        void token(String idToken);
        void failed(String message); // 사람이 취소했으면 빈 글
    }

    void start(Activity a, Result r);
}
