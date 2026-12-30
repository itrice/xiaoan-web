import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  isDictationEditableTarget,
  resolveDictationKeyboardAction
} from "../src/lib/dictation-keyboard.ts";

test("英语听写键盘映射左右切词和空格暂停恢复", () => {
  assert.equal(
    resolveDictationKeyboardAction({ key: "ArrowLeft" }),
    "previous"
  );
  assert.equal(
    resolveDictationKeyboardAction({ key: "ArrowRight" }),
    "next"
  );
  assert.equal(
    resolveDictationKeyboardAction({ key: " " }),
    "toggle-playback"
  );
  assert.equal(
    resolveDictationKeyboardAction({ key: "Spacebar" }),
    "toggle-playback"
  );
  assert.equal(resolveDictationKeyboardAction({ key: "Enter" }), null);
});

test("带修饰键、组合输入、重复按键或已拦截事件不触发听写快捷键", () => {
  for (const event of [
    { key: "ArrowLeft", ctrlKey: true },
    { key: "ArrowRight", altKey: true },
    { key: " ", metaKey: true },
    { key: " ", isComposing: true },
    { key: "ArrowRight", repeat: true },
    { key: " ", defaultPrevented: true }
  ]) {
    assert.equal(resolveDictationKeyboardAction(event), null);
  }
});

test("输入框、文本域、下拉框和富文本区域不接管键盘事件", () => {
  assert.equal(isDictationEditableTarget({ tagName: "input" }), true);
  assert.equal(isDictationEditableTarget({ tagName: "TEXTAREA" }), true);
  assert.equal(isDictationEditableTarget({ tagName: "select" }), true);
  assert.equal(
    isDictationEditableTarget({ tagName: "div", isContentEditable: true }),
    true
  );
  assert.equal(isDictationEditableTarget({ tagName: "button" }), false);
  assert.equal(isDictationEditableTarget(null), false);
});

test("英语单词听写接入键盘监听并复用暂停恢复与逐词切换", () => {
  const source = readFileSync(
    "src/lib/components/SubjectDictation.svelte",
    "utf8"
  );
  assert.match(
    source,
    /window\.addEventListener\("keydown", handleDictationKeydown\)/
  );
  assert.match(
    source,
    /window\.removeEventListener\("keydown", handleDictationKeydown\)/
  );
  assert.match(
    source,
    /subject !== "english" \|\|[\s\S]*?phase !== "dictation"/
  );
  assert.match(
    source,
    /if \(action === "previous"\) \{\s*void moveDictation\(-1\);/
  );
  assert.match(
    source,
    /if \(action === "next"\) \{\s*void moveDictation\(1\);/
  );
  assert.match(source, /function toggleDictationPlayback\(\): void \{/);
  assert.match(
    source,
    /function pauseManualPlayback\(\): void \{[\s\S]*?activePlayback\.pause\(\);[\s\S]*?manualPaused = true;[\s\S]*?playbackState = "paused";/
  );
  assert.match(
    source,
    /function resumeManualPlayback\(\): Promise<void> \{[\s\S]*?if \(activePlayback\?\.paused\) \{[\s\S]*?activePlayback\.resume\(\);[\s\S]*?return;/
  );
  assert.match(
    source,
    /playbackMode === "auto" \? "自动播放已暂停" : "播放已暂停"/
  );
});
