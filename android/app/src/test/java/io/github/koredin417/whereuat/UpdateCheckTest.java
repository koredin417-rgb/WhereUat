package io.github.koredin417.whereuat;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import org.junit.After;
import org.junit.Before;
import org.junit.Test;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

public class UpdateCheckTest {
    private static final String HASH = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    private static final long DAY = 24 * 60 * 60_000L;

    private FakeSite site;
    private File out;

    @Before public void setUp() throws Exception {
        site = new FakeSite();
        out = new File(Files.createTempDirectory("update").toFile(), "update.apk");
    }

    @After public void tearDown() throws Exception { site.close(); }

    private static String json(long code, String name, String sha) { return FakeSite.versionJson(code, name, sha); }
    private static String sha(byte[] b) throws Exception { return FakeSite.sha(b); }

    // ---------- 버전 파일 읽기
    @Test public void parse_readsCodeNameAndHash() throws Exception {
        UpdateCheck u = UpdateCheck.parse(json(3, "1.2", HASH));
        assertEquals(3, u.code);
        assertEquals("1.2", u.name);
        assertEquals(HASH, u.sha256);
    }

    @Test(expected = IOException.class) public void parse_rejectsHashThatIsNotSha256() throws Exception { UpdateCheck.parse(json(3, "1.2", "abc")); }

    @Test(expected = IOException.class) public void parse_rejectsPageThatIsNotJson() throws Exception { UpdateCheck.parse("<!DOCTYPE html><title>Page not found</title>"); }

    @Test(expected = IOException.class) public void parse_rejectsMissingVersionCode() throws Exception { UpdateCheck.parse("{\"versionName\":\"1.2\",\"sha256\":\"" + HASH + "\"}"); }

    // ---------- 새 버전인지
    @Test public void newerThan_trueOnlyWhenCodeIsHigherThanInstalled() throws Exception {
        UpdateCheck u = UpdateCheck.parse(json(3, "1.2", HASH));
        assertTrue(u.newerThan(2));
        assertFalse(u.newerThan(3));
        assertFalse(u.newerThan(4));
    }

    // ---------- 확인할 때가 됐는지
    @Test public void due_onceIntervalHasPassed() {
        assertFalse(UpdateCheck.due(10_000 + DAY - 1, 10_000, DAY));
        assertTrue(UpdateCheck.due(10_000 + DAY, 10_000, DAY));
    }

    @Test public void due_whenNeverChecked() { assertTrue(UpdateCheck.due(1_800_000_000_000L, 0, DAY)); }

    @Test public void due_whenClockWentBackwards() { assertTrue(UpdateCheck.due(5_000, 10_000, DAY)); } // 시계가 틀어져도 영영 멈추지 않게

    // ---------- 저장소에 올려 둔 파일 (release.sh가 만든 것)
    @Test public void publishedVersionFile_matchesPublishedApk() throws Exception {
        File dir = new File("../../apk"); // 테스트는 android/app에서 실행됩니다
        org.junit.Assume.assumeTrue("아직 한 번도 올리지 않았습니다", new File(dir, "version.json").exists());
        UpdateCheck u = UpdateCheck.parse(new String(Files.readAllBytes(new File(dir, "version.json").toPath()), StandardCharsets.UTF_8));
        assertEquals(u.sha256, sha(Files.readAllBytes(new File(dir, "WhereUat.apk").toPath())));
    }

    // ---------- 사이트에서 받기
    @Test public void fetch_readsVersionFileFromSite() throws Exception {
        site.put("/apk/version.json", 200, json(7, "2.0", HASH).getBytes(StandardCharsets.UTF_8));
        UpdateCheck u = UpdateCheck.fetch(site.base());
        assertEquals(7, u.code);
        assertEquals("2.0", u.name);
    }

    @Test(expected = IOException.class) public void fetch_failsWhenSiteAnswers404() throws Exception { UpdateCheck.fetch(site.base()); }

    @Test public void download_keepsFileWhenHashMatches() throws Exception {
        byte[] apk = "설치 파일 내용".getBytes(StandardCharsets.UTF_8);
        site.put("/apk/WhereUat.apk", 200, apk);
        UpdateCheck.parse(json(3, "1.2", sha(apk))).download(site.base(), out, 1 << 20);
        assertArrayEquals(apk, Files.readAllBytes(out.toPath()));
    }

    @Test public void download_deletesFileWhenHashDiffers() throws Exception {
        site.put("/apk/WhereUat.apk", 200, "버전 파일보다 먼저 바뀐 다른 파일".getBytes(StandardCharsets.UTF_8));
        try {
            UpdateCheck.parse(json(3, "1.2", HASH)).download(site.base(), out, 1 << 20);
            fail("내용이 다른 파일을 받아들였습니다");
        } catch (IOException expected) { }
        assertFalse(out.exists());
    }

    @Test public void download_stopsWhenFileIsLargerThanLimit() throws Exception {
        byte[] big = new byte[5000];
        site.put("/apk/WhereUat.apk", 200, big);
        try {
            UpdateCheck.parse(json(3, "1.2", sha(big))).download(site.base(), out, 1000);
            fail("한도보다 큰 파일을 받아들였습니다");
        } catch (IOException expected) { }
        assertFalse(out.exists());
    }

    @Test public void download_failsAndLeavesNothingWhenSiteAnswers404() throws Exception {
        try {
            UpdateCheck.parse(json(3, "1.2", HASH)).download(site.base(), out, 1 << 20);
            fail("없는 파일을 받아들였습니다");
        } catch (IOException expected) { }
        assertFalse(out.exists());
    }
}
