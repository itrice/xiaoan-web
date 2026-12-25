import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  FAMILY_SESSION_STORAGE_KEY,
  clearFamilyToken,
  getFamilyToken,
  readStoredFamilyToken,
  setFamilyToken,
  writeStoredFamilyToken
} from "../src/lib/auth-storage.ts";
import { DICTATION_COPY } from "../src/lib/dictation-subject.ts";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
    removeItem(key: string) {
      values.delete(key);
    }
  };
}

test("家庭会话只写入受控存储并在退出时彻底清除", () => {
  const storage = memoryStorage();
  writeStoredFamilyToken("  token-a  ", storage);
  assert.equal(
    readStoredFamilyToken(storage),
    "token-a",
    "读取时应去除首尾空白"
  );
  assert.equal(storage.getItem(FAMILY_SESSION_STORAGE_KEY), "token-a");

  setFamilyToken("token-b");
  assert.equal(getFamilyToken(), "token-b");
  clearFamilyToken();
  assert.equal(getFamilyToken(), "");
});

test("API 客户端统一附加家庭会话头", () => {
  const apiSource = readFileSync("src/lib/api.ts", "utf8");
  assert.match(apiSource, /headers\.set\("X-Family-Session", token\)/);
  assert.match(apiSource, /response\.status === 401/);
  assert.match(apiSource, /notifyAuthRequired\(\)/);
});

test("学习会话按孩子、领域和学科隔离恢复键", () => {
  const learningSource = readFileSync(
    "src/lib/learning-api.ts",
    "utf8"
  );
  assert.match(
    learningSource,
    /\$\{SESSION_STORAGE_PREFIX\}\.\$\{studentId\}\.\$\{kind\}\.\$\{subject\}/
  );
  assert.match(
    learningSource,
    /subject === "english" \|\| subject === "chinese"/
  );
});

test("数学练习通过任务快照附件安全加载题面图片", () => {
  const learningSource = readFileSync(
    "src/lib/learning-api.ts",
    "utf8"
  );
  const practiceSource = readFileSync(
    "src/routes/practice/+page.svelte",
    "utf8"
  );
  assert.match(learningSource, /export interface LearningTaskAsset/);
  assert.match(learningSource, /export interface LearningMathPart/);
  assert.match(learningSource, /parts\?: LearningMathPart\[\]/);
  assert.match(
    learningSource,
    /\/learning\/v2\/sessions\/\$\{encodeURIComponent\(sessionId\)\}/
  );
  assert.match(learningSource, /\/tasks\/\$\{encodeURIComponent\(taskId\)\}/);
  assert.match(learningSource, /\/assets\/\$\{encodeURIComponent\(assetRef\)\}/);
  assert.match(practiceSource, /fetchLearningTaskAsset/);
  assert.match(practiceSource, /URL\.createObjectURL\(blob\)/);
  assert.match(practiceSource, /URL\.revokeObjectURL/);
  assert.match(practiceSource, /taskContentReady/);
  assert.match(practiceSource, /presentation\.parts\?\.length/);
  assert.match(practiceSource, /aria-label="题目小问"/);
  assert.match(practiceSource, /class="question-part-prompt"/);
  assert.match(practiceSource, /题目图片（上传的题图或题目中的示意图）/);
  assert.doesNotMatch(practiceSource, /OCR 保存的原题区域/);
  assert.doesNotMatch(practiceSource, /\/api\/attachments|displayUrl|originalUrl/);
});

test("计算题编辑、扫描与练习统一保留小问级计算形式", () => {
  const questionTypes = readFileSync(
    "src/lib/question-bank.ts",
    "utf8"
  );
  const learningApi = readFileSync(
    "src/lib/learning-api.ts",
    "utf8"
  );
  const editor = readFileSync(
    "src/lib/components/QuestionEditorDialog.svelte",
    "utf8"
  );
  const scan = readFileSync(
    "src/lib/components/QuestionScanDialog.svelte",
    "utf8"
  );
  const practice = readFileSync(
    "src/routes/practice/+page.svelte",
    "utf8"
  );
  const questionBank = readFileSync(
    "src/routes/parent/question-bank/+page.svelte",
    "utf8"
  );

  assert.match(
    learningApi,
    /export interface LearningMathPart[\s\S]*calculationLayout\?: CalculationLayout \| null/
  );
  assert.match(
    questionTypes,
    /export interface QuestionPartInput[\s\S]*calculationLayout\?: CalculationLayout \| null/
  );
  assert.match(questionTypes, /export interface ScanPart[\s\S]*calculationLayout\?/);
  for (const source of [editor, scan]) {
    assert.match(source, /小问计算形式/);
    assert.match(source, /沿用整题设置/);
    assert.match(source, /calculationLayout: normalizedCalculationLayout/);
  }
  assert.match(practice, /presentation\.parts\?\.length/);
  assert.match(practice, /calculationLayoutLabel\(part\.calculationLayout\)/);
  assert.match(practice, /class="question-layout-chip"/);
  assert.match(questionBank, /part\.calculationLayout/);
});

test("Service Worker 不拦截私有 API 和听写音频", () => {
  const worker = readFileSync("static/service-worker.js", "utf8");
  assert.match(worker, /isApiRequest[\s\S]*return;/);
  assert.match(worker, /isVocabAudioRequest/);
  assert.match(worker, /PRIVATE_CACHE_CLEAR_MESSAGE/);
});

test("家长听写计划同时提供按天数和按每日词数两种设置", () => {
  const english = readFileSync(
    "src/routes/parent/english/+page.svelte",
    "utf8"
  );
  const chinese = readFileSync(
    "src/routes/parent/chinese/+page.svelte",
    "utf8"
  );
  for (const source of [english, chinese]) {
    assert.match(source, /按完成天数/);
    assert.match(source, /按每日词数/);
    assert.match(source, /dailyNewCount/);
    assert.match(source, /estimateTrainingPlan/);
  }
});

test("英语和语文自动等待时间独立设置并按当前孩子保存", () => {
  const english = readFileSync(
    "src/routes/parent/english/+page.svelte",
    "utf8"
  );
  const chinese = readFileSync(
    "src/routes/parent/chinese/+page.svelte",
    "utf8"
  );
  const dictation = readFileSync(
    "src/lib/components/SubjectDictation.svelte",
    "utf8"
  );
  assert.match(english, /英语自动等待时间/);
  assert.match(english, /仅对当前孩子生效/);
  assert.match(english, /不影响语文和其他孩子/);
  assert.match(english, /englishAutoWaitSeconds/);
  assert.match(english, /DICTATION_AUTO_WAIT_MIN_SECONDS/);
  assert.match(english, /保存等待时间/);
  assert.match(chinese, /语文自动等待时间/);
  assert.match(chinese, /仅对当前孩子生效/);
  assert.match(chinese, /不影响英语和其他孩子/);
  assert.match(chinese, /chineseAutoWaitSeconds/);
  assert.match(chinese, /DICTATION_AUTO_WAIT_MIN_SECONDS/);
  assert.match(chinese, /保存等待时间/);
  assert.match(dictation, /refreshDictationAutoWaitSettings/);
  assert.match(dictation, /dictationAutoWaitSeconds/);
  assert.match(dictation, /chineseAutoWaitSeconds/);
  assert.match(dictation, /englishAutoWaitSeconds/);
  assert.doesNotMatch(dictation, /dictationPauseSeconds\(text\)/);
});

test("待复习入口只读取今日到期项，提交后刷新当天队列", () => {
  const source = readFileSync(
    "src/lib/components/SubjectDictation.svelte",
    "utf8"
  );
  assert.match(
    source,
    /if \(status === "active"\) params\.set\("due", "true"\)/
  );
  assert.match(source, /待复习\s*<span>/);
  assert.match(source, /plan\.dueReviewCount === 0/);
  assert.match(source, /await loadPage\(\)/);
  assert.equal(DICTATION_COPY.chinese.noReviewActive, "今天没有到期字词");
  assert.equal(DICTATION_COPY.english.noReviewActive, "今天没有到期单词");
});

test("未播放任何词时不能进入空核对页，单条复习也不出现空提交", () => {
  const source = readFileSync(
    "src/lib/components/SubjectDictation.svelte",
    "utf8"
  );
  assert.match(
    source,
    /const heardItems = selectHeardDictationItems\(grading, heardIndexes\);\s*if \(!heardItems\.length\) \{[\s\S]*?playbackNotice = copy\.listenBeforeGrading;[\s\S]*?return;/
  );
  assert.match(source, /\{#if activeGradingItems\.length\}\s*<div class="dictation-submit">/);
  assert.equal(
    DICTATION_COPY.chinese.listenBeforeGrading,
    "请先朗读至少一个字词，再进入核对。"
  );
  assert.equal(
    DICTATION_COPY.english.listenBeforeGrading,
    "请先朗读至少一个单词，再进入核对。"
  );
});

test("核对点击正确或错误后自动进入下一词，最后一项保留显式提交", () => {
  const source = readFileSync(
    "src/lib/components/SubjectDictation.svelte",
    "utf8"
  );
  assert.match(
    source,
    /function markCurrentAndAdvance\(correct: boolean\)[\s\S]*?nextGradingIndexAfterMark\([\s\S]*?if \(nextIndex === null\) return;[\s\S]*?void moveDictation\(1\);/
  );
  assert.match(source, /onclick=\{\(\) => markCurrentAndAdvance\(true\)\}/);
  assert.match(source, /onclick=\{\(\) => markCurrentAndAdvance\(false\)\}/);
  assert.doesNotMatch(
    source,
    /markCurrent\(currentGrading\.correct === (true|false) \? null/
  );
});
