import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("家长英语词书页只提供整本生成和整本重新生成", () => {
  const source = readFileSync(
    "src/routes/parent/english/+page.svelte",
    "utf8"
  );
  assert.match(source, /生成整本缺失音频/);
  assert.match(source, /重新生成整本音频/);
  assert.match(source, /确认重新生成/);
  assert.match(source, /<dialog[\s\S]*?audioConfirmDialog/);
  assert.match(source, /getBookAudioSummary\(bookId\)/);
  assert.match(source, /startBookAudioJob\(book\.id, mode\)/);
  assert.match(source, /window\.setTimeout[\s\S]*?2_000/);
  assert.match(source, /stopAudioPolling\(\)/);
  assert.match(source, /onDestroy\(\(\) => \{[\s\S]*?stopAudioPolling/);
  assert.equal(source.includes("生成此词音频"), false);
  assert.equal(source.includes("重新生成此词"), false);
  assert.equal(source.includes("逐词试听"), false);
});

test("音频生成接口封装保持家庭词书路径和整本模式", () => {
  const source = readFileSync(
    "src/lib/vocab-audio-generation.ts",
    "utf8"
  );
  assert.match(source, /\/vocab\/textbooks\/\$\{bookId\}\/audio-summary/);
  assert.match(source, /\/vocab\/textbooks\/\$\{bookId\}\/audio-jobs/);
  assert.match(source, /export type VocabAudioJobMode = "missing" \| "all"/);
});

test("私有听写音频接口路径由统一 helper 生成", async () => {
  const { vocabAudioApiPath } = await import("../src/lib/vocab-audio.ts");
  assert.equal(
    vocabAudioApiPath("english", "ice cream"),
    "/vocab/audio?subject=english&term=ice+cream&format=mp3"
  );
  assert.equal(
    vocabAudioApiPath("english", "ice cream", "ogg", 42),
    "/vocab/audio?subject=english&term=ice+cream&format=ogg&textbookId=42"
  );
});
