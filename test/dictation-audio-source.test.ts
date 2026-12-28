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
  assert.match(
    source,
    /apiBinary\([\s\S]*?vocabAudioApiPath\(subject, text, "mp3", audioTextbookId\)/
  );
  assert.match(source, /objectUrl !== existing\.objectUrl/);
  assert.match(source, /URL\.createObjectURL\(blob\)/);
  assert.match(source, /URL\.revokeObjectURL\(entry\.objectUrl\)/);
  assert.match(
    source,
    /if \(!isNotFoundError\(error\)\)[\s\S]*?loadVocabAudioManifest/
  );
});

test("自动播放暂停后恢复当前音频位置与倒计时，而不是重新开始整词", () => {
  const source = readFileSync(
    "src/lib/components/SubjectDictation.svelte",
    "utf8"
  );
  assert.match(source, /const playback = createPausableAudio\(audio\);/);
  assert.match(source, /const playback = createPausableWait\(milliseconds,/);
  assert.match(
    source,
    /function pauseAutoPlayback\(\): void \{[\s\S]*?activePlayback\.pause\(\);/
  );
  assert.match(
    source,
    /function resumeAutoPlayback\(\): Promise<void> \{[\s\S]*?if \(activePlayback\?\.paused\) \{[\s\S]*?activePlayback\.resume\(\);[\s\S]*?return;/
  );
  assert.match(source, /playback\?\.cancel\(\);/);
});
