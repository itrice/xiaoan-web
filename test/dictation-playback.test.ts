import assert from "node:assert/strict";
import test from "node:test";
import {
  DICTATION_AUTO_WAIT_DEFAULT_SECONDS,
  DICTATION_AUTO_WAIT_MAX_SECONDS,
  DICTATION_AUTO_WAIT_MIN_SECONDS,
  dictationAutoWaitSeconds,
  normalizeDictationAutoWaitSeconds,
  parseDictationAutoWaitSeconds
} from "../src/lib/dictation-playback.ts";
import {
  chineseAudioHash,
  chineseAudioUrl,
  englishAudioHash,
  englishAudioUrl,
  loadVocabAudioManifest,
  resetVocabAudioManifestCache
} from "../src/lib/vocab-audio.ts";

test("听写自动等待时间只接受 3 到 60 的整数秒", () => {
  assert.equal(DICTATION_AUTO_WAIT_MIN_SECONDS, 3);
  assert.equal(DICTATION_AUTO_WAIT_MAX_SECONDS, 60);
  assert.equal(DICTATION_AUTO_WAIT_DEFAULT_SECONDS, 10);
  assert.equal(parseDictationAutoWaitSeconds("3"), 3);
  assert.equal(parseDictationAutoWaitSeconds(10), 10);
  assert.equal(parseDictationAutoWaitSeconds("60"), 60);
  for (const invalid of ["", "0", "2", "61", "3.5", "-1", "abc"]) {
    assert.equal(parseDictationAutoWaitSeconds(invalid), null);
  }
  assert.equal(normalizeDictationAutoWaitSeconds(undefined), 10);
  assert.equal(normalizeDictationAutoWaitSeconds("abc"), 10);
  assert.equal(normalizeDictationAutoWaitSeconds(25), 25);
});

test("英语和语文分别使用当前孩子自己的固定等待时间", () => {
  assert.equal(
    dictationAutoWaitSeconds({
      subject: "english",
      englishAutoWaitSeconds: 15,
      chineseAutoWaitSeconds: 25
    }),
    15
  );
  assert.equal(
    dictationAutoWaitSeconds({
      subject: "chinese",
      englishAutoWaitSeconds: 15,
      chineseAutoWaitSeconds: 25
    }),
    25
  );
  assert.equal(
    dictationAutoWaitSeconds({
      subject: "chinese",
      englishAutoWaitSeconds: 15,
      chineseAutoWaitSeconds: undefined
    }),
    10
  );
  assert.equal(
    dictationAutoWaitSeconds({
      subject: "english",
      englishAutoWaitSeconds: undefined,
      chineseAutoWaitSeconds: 25
    }),
    10
  );
});

test("中文语音按完整词条查找并生成固定路径", () => {
  const manifest = {
    version: 1,
    zh: { 山: "abc123", 月亮: "def456" },
    en: { apple: "fedcba" }
  };
  assert.equal(chineseAudioHash(manifest, "山"), "abc123");
  assert.equal(chineseAudioHash(manifest, " 月亮 "), "def456");
  assert.equal(chineseAudioHash(manifest, "月"), null);
  assert.equal(chineseAudioUrl("abc123"), "/vocab-audio/zh/abc123.mp3");
  assert.equal(englishAudioHash(manifest, " Apple "), "fedcba");
  assert.equal(englishAudioUrl("fedcba"), "/vocab-audio/en/fedcba.mp3");
});

test("manifest 加载失败后可以重试", async () => {
  resetVocabAudioManifestCache();
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    if (calls === 1) return new Response(null, { status: 404 });
    return Response.json({
      version: 1,
      zh: { 山: "abc123" },
      en: { mountain: "def456" }
    });
  };
  await assert.rejects(() => loadVocabAudioManifest(fetcher));
  const manifest = await loadVocabAudioManifest(fetcher);
  assert.equal(manifest.zh["山"], "abc123");
  assert.equal(calls, 2);
});
