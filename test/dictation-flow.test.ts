import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  DICTATION_AUTO_WAIT_DEFAULT_SECONDS,
  DICTATION_AUTO_WAIT_MAX_SECONDS,
  DICTATION_AUTO_WAIT_MIN_SECONDS,
  autoWaitDescription,
  autoWaitNextAction,
  canCompleteDictation,
  dictationNavigation,
  dictationProgress,
  parseAutoWaitSeconds
} from "../src/lib/dictation-flow.ts";
import type { DictationFlow } from "../src/lib/learning-api.ts";

function flow(overrides: Partial<DictationFlow> = {}): DictationFlow {
  return {
    policyVersion: "m1-dictation-v1.0",
    phase: "dictation",
    autoWaitSeconds: 10,
    autoWaitRemainingSeconds: null,
    firstPassTotal: 2,
    firstPassCompleted: 0,
    retryTotal: 0,
    retryCompleted: 0,
    pendingRetryCount: 0,
    currentIndex: 0,
    currentTotal: 2,
    isFirst: true,
    isLast: false,
    nextReviewAt: null,
    ...overrides
  };
}

test("自动听写等待时间只接受 3 到 60 的整数秒", () => {
  assert.equal(DICTATION_AUTO_WAIT_DEFAULT_SECONDS, 10);
  assert.equal(DICTATION_AUTO_WAIT_MIN_SECONDS, 3);
  assert.equal(DICTATION_AUTO_WAIT_MAX_SECONDS, 60);
  for (const valid of [3, "3", 10, " 60 ", 60]) {
    assert.equal(parseAutoWaitSeconds(valid), Number(valid));
  }
  for (const invalid of [null, undefined, "", 2, 61, 3.5, "abc"]) {
    assert.equal(parseAutoWaitSeconds(invalid), null);
  }
});

test("家长文案准确描述播放后的题间等待", () => {
  assert.equal(
    autoWaitDescription(10),
    "播放完后等待 10 秒，再自动播放下一词"
  );
});

test("听写进度区分第一遍、错词重做和结果阶段", () => {
  assert.deepEqual(
    dictationProgress(flow({ firstPassCompleted: 1 })),
    { completed: 1, total: 2, label: "听写作答" }
  );
  assert.deepEqual(
    dictationProgress(flow({ phase: "grading", firstPassCompleted: 1 })),
    { completed: 1, total: 2, label: "核对批改" }
  );
  assert.deepEqual(
    dictationProgress(
      flow({ phase: "retry", retryTotal: 2, retryCompleted: 1 })
    ),
    { completed: 1, total: 2, label: "错词重做" }
  );
});

test("首项和末项导航按真实边界禁用且不循环", () => {
  assert.deepEqual(dictationNavigation(flow()), {
    previous: false,
    next: true
  });
  assert.deepEqual(
    dictationNavigation(flow({ currentIndex: 1, isFirst: false, isLast: true })),
    { previous: true, next: false }
  );
  assert.deepEqual(
    dictationNavigation(flow({ currentTotal: 1, isFirst: true, isLast: true })),
    { previous: false, next: false }
  );
  assert.deepEqual(
    dictationNavigation(flow({ phase: "result" })),
    { previous: false, next: false }
  );
});

test("自动等待只推进听写阶段，最后一项进入核对", () => {
  assert.equal(autoWaitNextAction(flow()), "next_item");
  assert.equal(autoWaitNextAction(flow({ isLast: true })), "begin_grading");
  assert.equal(autoWaitNextAction(flow({ phase: "grading" })), null);
  assert.equal(autoWaitNextAction(flow({ phase: "retry" })), null);
});

test("只有听写最后一项且后端允许时才可完成并进入核对", () => {
  assert.equal(
    canCompleteDictation(flow(), ["next_item", "begin_grading"]),
    false
  );
  assert.equal(
    canCompleteDictation(flow({ isLast: true }), ["next_item"]),
    false
  );
  assert.equal(
    canCompleteDictation(flow({ isLast: true }), ["begin_grading"]),
    true
  );
  assert.equal(
    canCompleteDictation(flow({ phase: "grading", isLast: true }), [
      "begin_grading"
    ]),
    false
  );
});

test("学生端学科入口统一跳转听写会话", () => {
  const english = readFileSync("src/routes/english/+page.svelte", "utf8");
  const chinese = readFileSync("src/routes/chinese/+page.svelte", "utf8");
  assert.match(english, /\/practice\?kind=dictation&subject=english/);
  assert.match(chinese, /\/practice\?kind=dictation&subject=chinese/);
});

test("练习页落实自评、自动前进、错词重做和真实禁用", () => {
  const practice = readFileSync("src/routes/practice/+page.svelte", "utf8");
  assert.equal(practice.includes("submitPaperResult"), false);
  assert.equal(practice.includes("高置信"), false);
  assert.equal(practice.includes("speechSynthesis"), false);
  assert.equal(practice.includes("提前核对答案"), false);
  assert.match(practice, /presentation\.dictationCue/);
  assert.match(practice, /presentation\.dictationCue\.type === "pinyin" \? "拼音"/);
  assert.match(practice, /canCompleteDictation/);
  assert.match(practice, /function beginDictationGrading/);
  assert.match(practice, /完成听写/);
  assert.match(practice, /submitSelfReport\("correct"/);
  assert.match(practice, /submitSelfReport\("incorrect"/);
  assert.match(practice, /record_repair/);
  assert.match(practice, /begin_grading/);
  assert.match(practice, /previous_item/);
  assert.match(practice, /next_item/);
  assert.match(practice, /autoWaitRemainingSeconds/);
  assert.match(
    practice,
    /action === "next_item"[\s\S]*?next\.dictationFlow\?\.phase === "dictation"[\s\S]*?void playCurrentAudio\(\)/
  );
  assert.match(
    practice,
    /disabled=\{busy \|\| !dictationNav\.previous \|\| !can\("previous_item"\)\}/
  );
  assert.match(
    practice,
    /disabled=\{busy \|\| !dictationNav\.next \|\| !can\("next_item"\)\}/
  );
  assert.match(
    practice,
    /!isDictation[\s\S]*?can\("request_hint"\)[\s\S]*?can\("reveal_answer"\)/
  );
});

test("家长设置覆盖孩子和学科的下一场生效提示", () => {
  const setting = readFileSync(
    "src/lib/components/AutoWaitSetting.svelte",
    "utf8"
  );
  const english = readFileSync(
    "src/routes/parent/english/+page.svelte",
    "utf8"
  );
  const chinese = readFileSync(
    "src/routes/parent/chinese/+page.svelte",
    "utf8"
  );
  assert.match(setting, /下一场听写开始生效/);
  assert.match(setting, /min=\{DICTATION_AUTO_WAIT_MIN_SECONDS\}/);
  assert.match(setting, /max=\{DICTATION_AUTO_WAIT_MAX_SECONDS\}/);
  assert.match(setting, /暂停时倒计时冻结/);
  assert.match(english, /<AutoWaitSetting[\s\S]*?subject="english"/);
  assert.match(chinese, /<AutoWaitSetting[\s\S]*?subject="chinese"/);
});
