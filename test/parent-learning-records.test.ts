import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type {
  DailyLearningList,
  DailyLearningRecord,
  DailyLearningSession,
  LegacyReport
} from "../src/lib/learning-api.ts";
import {
  appendDailyLearningPage,
  assistanceLabel,
  dateKeyInTimeZone,
  errorCategoryLabel,
  filteredRecordTotal,
  formatClockRange,
  formatClockTime,
  isValidDateKey,
  legacyMasteryStatusLabel,
  legacyOutcomeLabel,
  legacyPeriodLabel,
  legacyRateLabel,
  legacyReportTypeLabel,
  loadedRecordCount,
  operatorRoleLabel,
  recordDisplayClue,
  recordDisplayTitle,
  resultLabel,
  resultSymbol,
  sessionSourceLabel,
  shiftDateKey,
  stageLabel,
  subjectLabel,
  verificationLabel,
  answerModeLabel
} from "../src/lib/parent-learning-records.ts";

const read = (relative: string) =>
  readFileSync(new URL(`../${relative}`, import.meta.url), "utf8");

function record(
  recordId: string,
  overrides: Partial<DailyLearningRecord> = {}
): DailyLearningRecord {
  return {
    recordId,
    item: {
      type: "dictation",
      display: recordId,
      clue: "",
      phonetic: "",
      meaning: "",
      term: recordId
    },
    snapshotStatus: "available",
    subject: "english",
    learningDate: "2026-12-28",
    taskStage: "review",
    taskSource: "review",
    taskKind: "dictation_review",
    learningPhase: null,
    knowledgePoint: "apple",
    result: "correct",
    verification: "manual_check",
    answerMode: "manual_check",
    capturedAnswer: null,
    errorCategory: null,
    hintUsed: false,
    hintLevel: 0,
    answerRevealed: false,
    assistance: "none",
    operatorRole: "student",
    submittedAt: "2026-12-28T06:20:00.000Z",
    timeZone: "Asia/Shanghai",
    correctionCount: 0,
    ...overrides
  };
}

function session(
  sessionId: string,
  records: DailyLearningRecord[]
): DailyLearningSession {
  return {
    sessionId,
    kind: "dictation",
    source: "web",
    title: "英语复习",
    completedAt: null,
    firstSubmittedAt: records[0]?.submittedAt ?? "",
    lastSubmittedAt: records.at(-1)?.submittedAt ?? "",
    records
  };
}

function page(
  records: DailyLearningRecord[],
  {
    sessionId = "ses_a",
    nextCursor = "cursor_2",
    hasMore = true
  }: {
    sessionId?: string;
    nextCursor?: string | null;
    hasMore?: boolean;
  } = {}
): DailyLearningList {
  return {
    schemaVersion: 1,
    childId: "7",
    date: "2026-12-28",
    timeZone: "Asia/Shanghai",
    generatedAt: "2026-12-28T07:00:00.000Z",
    summary: {
      sessionCount: 1,
      recordCount: records.length,
      subjects: [
        {
          subject: "english",
          correct: records.filter((item) => item.result === "correct").length,
          incorrect: records.filter((item) => item.result === "incorrect")
            .length,
          unchecked: records.filter((item) => item.result === "unchecked")
            .length
        },
        {
          subject: "math",
          correct: 1,
          incorrect: 0,
          unchecked: 0
        }
      ]
    },
    sections: [
      {
        subject: "english",
        sessions: [session(sessionId, records)]
      }
    ],
    page: {
      limit: 30,
      nextCursor,
      hasMore
    }
  };
}

test("家庭日期键严格校验，日历加减跨月跨年且上海时区分界正确", () => {
  assert.equal(isValidDateKey("2024-02-29"), true);
  assert.equal(isValidDateKey("2026-02-29"), false);
  assert.equal(isValidDateKey("2026-04-31"), false);
  assert.equal(isValidDateKey("2026-4-1"), false);
  assert.equal(shiftDateKey("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftDateKey("2026-03-01", -1), "2026-02-28");
  assert.equal(shiftDateKey("2024-03-01", -1), "2024-02-29");
  assert.equal(
    dateKeyInTimeZone("2026-12-31T15:59:59.000Z", "Asia/Shanghai"),
    "2026-12-31"
  );
  assert.equal(
    dateKeyInTimeZone("2026-12-31T16:00:00.000Z", "Asia/Shanghai"),
    "2027-01-01"
  );
});

test("展示标签覆盖真实后端枚举，不把未知错因伪装成具体原因", () => {
  assert.equal(subjectLabel("english"), "英语听写");
  assert.equal(subjectLabel("chinese"), "语文听写");
  assert.equal(subjectLabel("math"), "数学");
  assert.equal(sessionSourceLabel("esp32_terminal"), "ESP32 终端");
  assert.equal(sessionSourceLabel("mixed"), "多来源");
  assert.equal(stageLabel("math_retention"), "到期错题复习");
  assert.equal(stageLabel("dictation_retest"), "延迟重测");
  assert.equal(resultLabel("unchecked"), "未核对");
  assert.equal(resultSymbol("incorrect"), "×");
  assert.equal(verificationLabel("manual_check"), "人工核对");
  assert.equal(answerModeLabel("manual_check"), "纸笔人工核对");
  assert.equal(assistanceLabel("co_work"), "共同完成");
  assert.equal(operatorRoleLabel("parent"), "家长代为录入");
  assert.equal(errorCategoryLabel("sound_spelling"), "音形对应");
  assert.equal(
    errorCategoryLabel("similar_form_or_homophone"),
    "形近 / 同音"
  );
  assert.equal(errorCategoryLabel("carelessness"), "粗心");
  assert.equal(errorCategoryLabel("unexpected_new_value"), "其他原因");
});

test("时间与旧报告格式按家庭/上海时区展示", () => {
  const start = "2026-12-28T06:20:00.000Z";
  const end = "2026-12-28T06:32:00.000Z";
  assert.equal(formatClockTime(start, "Asia/Shanghai"), "14:20");
  const range = formatClockRange(start, end, "Asia/Shanghai");
  assert.match(range, /14:20/);
  assert.match(range, /14:32/);
  assert.equal(legacyReportTypeLabel("daily"), "日报");
  assert.equal(legacyReportTypeLabel("weekly"), "周报");
  assert.equal(legacyRateLabel(null), "数据不足");
  assert.equal(legacyRateLabel(0.6667), "67%");
  assert.equal(legacyMasteryStatusLabel("relearning"), "需巩固");
  assert.equal(legacyOutcomeLabel("partial"), "部分正确");
  assert.equal(
    legacyPeriodLabel("2026-11-10", {
      from: "2026-11-10",
      to: "2026-11-10"
    }),
    "2026年11月10日"
  );
});

test("分页合并按 recordId 去重并保持既有顺序，不静默丢失后续会话", () => {
  const r1 = record("r1");
  const r2 = record("r2", { result: "incorrect" });
  const r3 = record("r3", { result: "unchecked" });
  const r4 = record("r4", {
    subject: "math",
    item: {
      type: "math",
      blocks: [{ type: "text", text: "求阴影面积" }],
      knowledgePoint: "组合图形面积",
      assets: []
    },
    taskStage: "math_retention",
    verification: "system_check",
    answerMode: "typed",
    capturedAnswer: "24"
  });

  const first = page([r1, r2]);
  const second: DailyLearningList = {
    ...page([r2, r3], { nextCursor: null, hasMore: false }),
    sections: [
      {
        subject: "english",
        sessions: [session("ses_a", [r2, r3])]
      },
      {
        subject: "math",
        sessions: [session("ses_b", [r4])]
      }
    ],
    summary: {
      sessionCount: 2,
      recordCount: 4,
      subjects: [
        { subject: "english", correct: 1, incorrect: 1, unchecked: 1 },
        { subject: "math", correct: 1, incorrect: 0, unchecked: 0 }
      ]
    }
  };

  const merged = appendDailyLearningPage(first, second);
  const english = merged.sections.find(
    (section) => section.subject === "english"
  );
  assert.deepEqual(
    english?.sessions[0]?.records.map((item) => item.recordId),
    ["r1", "r2", "r3"]
  );
  assert.deepEqual(
    merged.sections.find((section) => section.subject === "math")?.sessions[0]
      ?.records[0]?.recordId,
    "r4"
  );
  assert.equal(loadedRecordCount(merged), 4);
  assert.equal(filteredRecordTotal(merged, "all"), 4);
  assert.equal(filteredRecordTotal(merged, "english"), 3);
  assert.equal(filteredRecordTotal(merged, "math"), 1);
  assert.equal(merged.page.hasMore, false);
  assert.equal(merged.page.nextCursor, null);
});

test("记录标题和线索只读取快照，缺失快照不伪造内容", () => {
  const math = record("math_1", {
    subject: "math",
    item: {
      type: "math",
      blocks: [
        { type: "text", text: "求下图阴影部分的面积。" },
        { type: "formula", formula: "12 × 8" }
      ],
      knowledgePoint: "长方形面积",
      assets: []
    },
    knowledgePoint: "长方形面积"
  });
  assert.match(recordDisplayTitle(math), /求下图阴影部分的面积/);
  assert.match(recordDisplayTitle(math), /12 × 8/);
  assert.equal(recordDisplayClue(math), "长方形面积");

  const missing = record("missing_1", {
    item: null,
    snapshotStatus: "unavailable",
    knowledgePoint: "分数加法"
  });
  assert.equal(recordDisplayTitle(missing), "分数加法");
  assert.equal(recordDisplayClue(missing), "");
});

test("历史报告详情保留缺失快照、数据不足与只读边界", () => {
  const report: LegacyReport = {
    reportType: "weekly",
    periodKey: "2026-11-10",
    createdAt: "2026-11-11T01:00:00.000Z",
    snapshotStatus: "unavailable",
    textbookScope: {
      label: "人教版",
      grade: 5,
      semester: "上册",
      note: "按当时教材"
    },
    unavailableReason: "snapshot_payload_unavailable"
  };
  assert.equal(report.snapshotStatus, "unavailable");
  assert.equal(report.unavailableReason, "snapshot_payload_unavailable");
  assert.equal(legacyRateLabel(null), "数据不足");
});

test("每日明细前端契约：只读、无持久缓存、防竞态、410 首屏重载与 Blob 清理", () => {
  const dailyPage = read("src/routes/parent/daily/+page.svelte");
  const recordDialog = read(
    "src/lib/components/DailyLearningRecordDialog.svelte"
  );
  const reportDialog = read(
    "src/lib/components/LegacyReportHistoryDialog.svelte"
  );
  const learningApi = read("src/lib/learning-api.ts");
  const parentIndex = read("src/routes/parent/+page.svelte");
  const progress = read("src/routes/parent/progress/+page.svelte");
  const weekly = read("src/routes/parent/weekly/+page.svelte");

  assert.match(dailyPage, /getChildDailyLearning/);
  assert.match(dailyPage, /new AbortController\(\)/);
  assert.match(dailyPage, /generation !== pageGeneration/);
  assert.match(dailyPage, /status === 410/);
  assert.match(dailyPage, /loadFirstPage\(\{ preserveVisible: true \}\)/);
  assert.match(dailyPage, /appendDailyLearningPage/);
  assert.match(dailyPage, /snapshotStatus === "unavailable"/);
  assert.match(dailyPage, /未核对/);
  assert.match(dailyPage, /不计入正确率，不推进掌握与复习/);
  assert.match(dailyPage, /纸笔作答，未采集字迹/);
  assert.match(dailyPage, /家长只读/);
  assert.match(dailyPage, /不提供编辑、重评、催学或设备控制/);
  assert.doesNotMatch(dailyPage, /localStorage|sessionStorage/);
  assert.doesNotMatch(dailyPage, /method:\s*["'](?:POST|PUT|PATCH|DELETE)["']/);

  assert.match(recordDialog, /fetchChildDailyLearningAsset/);
  assert.match(recordDialog, /use:protectedImage=\{activeAssetUrl\}/);
  assert.doesNotMatch(recordDialog, /<img\b[^>]*\bsrc=/);
  assert.match(recordDialog, /URL\.createObjectURL\(blob\)/);
  assert.match(recordDialog, /URL\.revokeObjectURL\(activeAssetUrl\)/);
  assert.match(recordDialog, /snapshotStatus === "unavailable"/);
  assert.match(recordDialog, /纸笔作答，未采集字迹/);
  assert.match(recordDialog, /家长端不能修改结果、重新判题/);
  assert.doesNotMatch(recordDialog, /localStorage|sessionStorage|innerHTML/);

  assert.match(reportDialog, /getLegacyReportHistory/);
  assert.match(reportDialog, /getLegacyReportDetail/);
  assert.match(reportDialog, /该历史报告快照暂不可用/);
  assert.match(reportDialog, /只读快照/);
  assert.doesNotMatch(reportDialog, /localStorage|sessionStorage|innerHTML/);

  assert.match(
    learningApi,
    /getLegacyReportHistory[\s\S]*?cache: "no-store"/
  );
  assert.match(
    learningApi,
    /getLegacyReportDetail[\s\S]*?cache: "no-store"/
  );
  assert.match(
    learningApi,
    /getChildDailyLearning[\s\S]*?cache: "no-store"/
  );
  assert.match(
    learningApi,
    /getChildDailyLearningRecord[\s\S]*?cache: "no-store"/
  );
  assert.match(
    learningApi,
    /fetchChildDailyLearningAsset[\s\S]*?cache: "no-store"/
  );

  assert.match(parentIndex, /href="\/parent\/daily"/);
  assert.match(progress, /LegacyReportHistoryDialog/);
  assert.match(progress, /reportHistoryOpen = true/);
  assert.match(progress, /查看全部详情/);
  assert.match(weekly, /openLegacyReport\(item\)/);
  assert.match(weekly, /initialReport=\{historyTarget\}/);

  const layout = read("src/routes/+layout.svelte");
  const navBlock = layout.match(/const navItems = \[[\s\S]*?\] as const;/)?.[0] ?? "";
  assert.doesNotMatch(navBlock, /\/parent\/daily/);
});
