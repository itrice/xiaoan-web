import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("听写只播放预生成独立音频，不回退浏览器实时 TTS", () => {
  const source = readFileSync(
    "src/lib/components/SubjectDictation.svelte",
    "utf8"
  );
  assert.equal(source.includes("speechSynthesis"), false);
  assert.equal(source.includes("SpeechSynthesisUtterance"), false);
  assert.equal(source.includes("playBrowserSpeech"), false);
  assert.match(source, /speak\(dictationAudioTerm\(item\)\)/);
  assert.match(source, /copy\.audioNotPrepared/);
});
