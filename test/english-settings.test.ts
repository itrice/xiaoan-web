import assert from "node:assert/strict";
import test from "node:test";
import {
  canManageWordbook,
  estimateTrainingPlan,
  importStatusLabel,
  importSummary,
  parseTrainingDailyCount,
  parseTrainingDuration,
  semesterLabel,
  vocabularyBookMeta
} from "../src/lib/english-settings.ts";

test("英语词书元信息只展示真实字段", () => {
  assert.equal(
    vocabularyBookMeta({
      id: 7,
      name: "PET 词汇",
      kind: "wordbook",
      grade: 6,
      semester: "upper"
    }),
    "独立词书 · 6 年级 · 上册"
  );
  assert.equal(
    vocabularyBookMeta({
      id: 8,
      name: "英语教材",
      kind: "textbook",
      grade: null,
      semester: null
    }),
    "教材"
  );
  assert.equal(semesterLabel("full"), "全册");
  assert.equal(semesterLabel(null), "");
});

test("只有用户自建词书允许显示管理操作", () => {
  assert.equal(
    canManageWordbook({
      id: 7,
      name: "自建词书",
      kind: "wordbook",
      grade: null,
      semester: null
    }),
    true
  );
  assert.equal(
    canManageWordbook({
      id: 8,
      name: "内置教材",
      kind: "textbook",
      grade: 6,
      semester: "full"
    }),
    false
  );
});

test("训练天数遵循 API 的 1 到 3650 整数约束", () => {
  assert.equal(parseTrainingDuration("1"), 1);
  assert.equal(parseTrainingDuration("3650"), 3650);
  assert.equal(parseTrainingDuration(30), 30);
  for (const invalid of ["", "0", "1.5", "-1", "3651", "abc"]) {
    assert.equal(parseTrainingDuration(invalid), null);
  }
});

test("每日新词数遵循 API 和每日上限的整数约束", () => {
  assert.equal(parseTrainingDailyCount("1", 5), 1);
  assert.equal(parseTrainingDailyCount("5", 5), 5);
  assert.equal(parseTrainingDailyCount(4, 25), 4);
  for (const invalid of ["", "0", "1.5", "-1", "6", "101", "abc"]) {
    assert.equal(parseTrainingDailyCount(invalid, 5), null);
  }
});

test("听写计划的两种输入方式在保存前给出同一换算结果", () => {
  const unsavedPlan = {
    remainingNewWords: 10,
    durationDays: null,
    startedOn: null,
    dailyLimit: 5,
    dailyNewCount: null,
    todayNewCount: 0
  };
  assert.deepEqual(
    estimateTrainingPlan({
      mode: "duration",
      durationDays: 3,
      dailyNewCount: null,
      plan: unsavedPlan,
      now: new Date("2026-12-18T02:00:00.000Z")
    }),
    { durationDays: 3, dailyNewCount: 4 }
  );
  assert.deepEqual(
    estimateTrainingPlan({
      mode: "daily",
      durationDays: null,
      dailyNewCount: 4,
      plan: unsavedPlan,
      now: new Date("2026-12-18T02:00:00.000Z")
    }),
    { durationDays: 3, dailyNewCount: 4 }
  );

  const completedToday = {
    ...unsavedPlan,
    remainingNewWords: 6,
    durationDays: 3,
    startedOn: "2026-12-18",
    dailyNewCount: 4,
    todayNewCount: 0
  };
  assert.deepEqual(
    estimateTrainingPlan({
      mode: "daily",
      durationDays: null,
      dailyNewCount: 4,
      plan: completedToday,
      now: new Date("2026-12-18T12:00:00.000Z")
    }),
    { durationDays: 3, dailyNewCount: 4 }
  );
});

test("导入结果统计和行状态使用契约字段", () => {
  const result = {
    textbookId: 1,
    textbookName: "测试词书",
    unitId: 2,
    unitName: "全书",
    imported: 2,
    skipped: 1,
    failed: 1,
    total: 4,
    rows: []
  };
  assert.equal(importSummary(result), "新增 2 条，跳过 1 条，失败 1 条");
  assert.equal(importStatusLabel("imported"), "已导入");
  assert.equal(importStatusLabel("skipped"), "已跳过");
  assert.equal(importStatusLabel("failed"), "失败");
});
