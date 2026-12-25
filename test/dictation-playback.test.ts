import assert from "node:assert/strict";
import test from "node:test";
import {
  dictationAutoWaitSeconds,
  dictationPauseSeconds,
  ENGLISH_AUTO_WAIT_DEFAULT_SECONDS,
  ENGLISH_AUTO_WAIT_MAX_SECONDS,
  ENGLISH_AUTO_WAIT_MIN_SECONDS,
  normalizeEnglishAutoWaitSeconds,
  parseEnglishAutoWaitSeconds,
  unicodeLength
} from "../src/lib/dictation-playback.ts";
import {
  chineseAudioHash,
  chineseAudioUrl,
  englishAudioHash,
  englishAudioUrl,
  loadVocabAudioManifest,
  resetVocabAudioManifestCache
} from "../src/lib/vocab-audio.ts";

test("听写间隔按 Unicode 字符数计算", () => {
  assert.equal(dictationPauseSeconds("山"), 5);
  assert.equal(dictationPauseSeconds("月亮"), 7);
  assert.equal(dictationPauseSeconds("小朋友"), 9);
  assert.equal(dictationPauseSeconds("春暖花开"), 11);
  assert.equal(unicodeLength("𠀀"), 1);
  assert.equal(unicodeLength("𠀀月"), 2);
});

test("英语自动等待时间只接受 3 到 60 的整数秒", () => {
  assert.equal(ENGLISH_AUTO_WAIT_MIN_SECONDS, 3);
  assert.equal(ENGLISH_AUTO_WAIT_MAX_SECONDS, 60);
  assert.equal(ENGLISH_AUTO_WAIT_DEFAULT_SECONDS, 10);
  assert.equal(parseEnglishAutoWaitSeconds("3"), 3);
  assert.equal(parseEnglishAutoWaitSeconds(10), 10);
  assert.equal(parseEnglishAutoWaitSeconds("60"), 60);
  for (const invalid of ["", "0", "2", "61", "3.5", "-1", "abc"]) {
    assert.equal(parseEnglishAutoWaitSeconds(invalid), null);
  }
  assert.equal(normalizeEnglishAutoWaitSeconds(undefined), 10);
  assert.equal(normalizeEnglishAutoWaitSeconds("abc"), 10);
  assert.equal(normalizeEnglishAutoWaitSeconds(25), 25);
});

test("英语使用当前孩子的固定等待，语文继续按词长计算", () => {
  assert.equal(
    dictationAutoWaitSeconds({
      subject: "english",
      text: "internationalization",
      englishAutoWaitSeconds: 15
    }),
    15
  );
  assert.equal(
    dictationAutoWaitSeconds({
      subject: "english",
      text: "cat",
      englishAutoWaitSeconds: undefined
    }),
    10
  );
  assert.equal(
    dictationAutoWaitSeconds({
      subject: "chinese",
      text: "月亮",
      englishAutoWaitSeconds: 15
    }),
    7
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
