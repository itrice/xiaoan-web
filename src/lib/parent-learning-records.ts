import type {
  DailyLearningList,
  DailyLearningRecord,
  DailyLearningSection,
  DailyLearningSession,
  DailyLearningSubject,
  LegacyReportType
} from "./learning-api";

export const DAILY_LEARNING_SUBJECTS: DailyLearningSubject[] = [
  "english",
  "chinese",
  "math"
];

export type DailyLearningSubjectFilter = "all" | DailyLearningSubject;

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateKey(value: string): boolean {
  if (!DATE_KEY_PATTERN.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function dateKeyInTimeZone(
  value: Date | string = new Date(),
  timeZone = "Asia/Shanghai"
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(date);
    const byType = Object.fromEntries(
      parts.map((part) => [part.type, part.value])
    );
    return `${byType.year}-${byType.month}-${byType.day}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function shiftDateKey(dateKey: string, days: number): string {
  if (!isValidDateKey(dateKey)) return dateKey;
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function formatDateKey(
  dateKey: string,
  { includeWeekday = true }: { includeWeekday?: boolean } = {}
): string {
  if (!isValidDateKey(dateKey)) return dateKey || "—";
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    day: "numeric",
    ...(includeWeekday ? { weekday: "short" } : {})
  }).format(date);
}

export function formatClockTime(
  value: string | null,
  timeZone: string
): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: timeZone || "Asia/Shanghai",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(date);
  }
}

export function formatClockRange(
  first: string,
  last: string,
  timeZone: string
): string {
  const start = formatClockTime(first, timeZone);
  const end = formatClockTime(last, timeZone);
  return start === end ? start : `${start}–${end}`;
}

export function formatDateTime(
  value: string | null,
  timeZone: string
): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: timeZone || "Asia/Shanghai",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(date);
  } catch {
    return formatDateTime(value, "Asia/Shanghai");
  }
}

export function subjectLabel(subject: DailyLearningSubject): string {
  if (subject === "english") return "英语听写";
  if (subject === "chinese") return "语文听写";
  return "数学";
}

export function subjectShortLabel(subject: DailyLearningSubject): string {
  if (subject === "english") return "英语";
  if (subject === "chinese") return "语文";
  return "数学";
}

export function sessionSourceLabel(source: string): string {
  if (source === "web") return "Web";
  if (source === "esp32_terminal" || source === "device") {
    return "ESP32 终端";
  }
  if (source === "agent") return "Agent";
  if (source === "mixed") return "多来源";
  return "来源未记录";
}

export function stageLabel(value: string | null): string {
  const stage = String(value || "").trim().toLowerCase();
  const labels: Record<string, string> = {
    new: "今日新词",
    review: "复习已学",
    repair: "错词订正",
    correction: "错词订正",
    retest: "延迟重测",
    diagnostic: "诊断",
    independent: "独立练习",
    transfer: "变式",
    retention: "延迟保持",
    math_retention: "到期错题复习",
    math_independent: "独立练习",
    math_repair: "最小修补",
    math_transfer: "变式",
    dictation_new: "今日新词",
    dictation_review: "复习已学",
    dictation_repair: "错词订正",
    dictation_retest: "延迟重测"
  };
  return labels[stage] || "学习记录";
}

export function resultLabel(value: DailyLearningRecord["result"]): string {
  if (value === "correct") return "正确";
  if (value === "incorrect") return "错误";
  return "未核对";
}

export function resultSymbol(value: DailyLearningRecord["result"]): string {
  if (value === "correct") return "✓";
  if (value === "incorrect") return "×";
  return "○";
}

export function verificationLabel(value: string | null): string {
  if (value === "manual_check") return "人工核对";
  if (value === "system_check") return "系统校验";
  if (value === "legacy_paper_self_check") return "纸笔自评（历史）";
  if (value === "legacy_trusted_review") return "历史复核";
  if (value === "legacy_self_reported") return "自评（历史）";
  return "核对方式未记录";
}

export function answerModeLabel(value: string): string {
  if (value === "typed") return "键入答案";
  if (value === "manual_check") return "纸笔人工核对";
  if (value === "paper_self_check") return "纸笔自评（历史）";
  if (value === "trusted_review") return "历史复核";
  if (value === "unchecked") return "未核对";
  return "方式未记录";
}

export function assistanceLabel(value: string): string {
  const assistance = String(value || "").trim().toLowerCase();
  const labels: Record<string, string> = {
    none: "未记录协助",
    recording_only: "仅协助记录",
    prompt: "获得提示",
    explanation: "获得讲解",
    answer: "查看答案",
    co_work: "共同完成",
    unknown: "协助情况未记录"
  };
  return labels[assistance] || labels.unknown;
}

export function operatorRoleLabel(value: string | null): string | null {
  if (!value) return null;
  if (value === "student") return "学生操作";
  if (value === "parent") return "家长代为录入";
  if (value === "legacy_unknown") return "历史操作者未记录";
  return "实际操作者未记录";
}

export function errorCategoryLabel(value: string | null): string | null {
  if (!value) return null;
  const labels: Record<string, string> = {
    never_learned: "未学过",
    not_learned: "未学过",
    not_heard: "没听清",
    shape_sound: "音形对应",
    sound_spelling: "音形对应",
    similar: "形近 / 同音",
    similar_form_or_homophone: "形近 / 同音",
    spelling_rule: "拼写规则",
    meaning: "词义不明",
    forgotten: "遗忘",
    forgetting: "遗忘",
    calculation: "计算错误",
    concept: "概念错误",
    careless: "粗心",
    carelessness: "粗心",
    method: "方法错误",
    reading: "审题 / 阅读错误",
    state: "状态影响",
    unknown: "原因未记录"
  };
  return labels[value] || "其他原因";
}

export function recordDisplayTitle(record: DailyLearningRecord): string {
  if (record.snapshotStatus !== "available" || !record.item) {
    return record.knowledgePoint || "当时展示内容未保存";
  }
  if (record.item.type === "dictation") {
    return record.item.display || record.item.term || "词条未记录";
  }
  const text = record.item.blocks
    .map((block) =>
      block.type === "formula"
        ? block.formula || ""
        : block.text || ""
    )
    .filter(Boolean)
    .join(" ")
    .trim();
  return text || record.item.knowledgePoint || "数学题未记录";
}

export function recordDisplayClue(record: DailyLearningRecord): string {
  if (record.snapshotStatus !== "available" || !record.item) return "";
  if (record.item.type === "dictation") {
    return record.item.clue || record.item.meaning || "";
  }
  return record.item.knowledgePoint || record.knowledgePoint || "";
}

export function loadedRecordCount(list: DailyLearningList | null): number {
  if (!list) return 0;
  return list.sections.reduce(
    (total, section) =>
      total +
      section.sessions.reduce(
        (sessionTotal, session) =>
          sessionTotal + session.records.length,
        0
      ),
    0
  );
}

export function filteredRecordTotal(
  list: DailyLearningList | null,
  filter: DailyLearningSubjectFilter
): number {
  if (!list) return 0;
  if (filter === "all") return list.summary.recordCount;
  const summary = list.summary.subjects.find(
    (item) => item.subject === filter
  );
  return summary
    ? summary.correct + summary.incorrect + summary.unchecked
    : 0;
}

function mergeSession(
  existing: DailyLearningSession,
  incoming: DailyLearningSession
): DailyLearningSession {
  const seen = new Set(existing.records.map((record) => record.recordId));
  return {
    ...existing,
    ...incoming,
    records: [
      ...existing.records,
      ...incoming.records.filter((record) => !seen.has(record.recordId))
    ]
  };
}

function mergeSections(
  existing: DailyLearningSection[],
  incoming: DailyLearningSection[]
): DailyLearningSection[] {
  const sections = new Map(
    existing.map((section) => [section.subject, section])
  );
  for (const nextSection of incoming) {
    const current = sections.get(nextSection.subject);
    if (!current) {
      sections.set(nextSection.subject, nextSection);
      continue;
    }
    const sessions = new Map(
      current.sessions.map((session) => [session.sessionId, session])
    );
    for (const nextSession of nextSection.sessions) {
      const existingSession = sessions.get(nextSession.sessionId);
      sessions.set(
        nextSession.sessionId,
        existingSession
          ? mergeSession(existingSession, nextSession)
          : nextSession
      );
    }
    sections.set(nextSection.subject, {
      ...current,
      sessions: [...sessions.values()]
    });
  }
  return [...sections.values()];
}

export function appendDailyLearningPage(
  current: DailyLearningList | null,
  incoming: DailyLearningList
): DailyLearningList {
  if (!current) return incoming;
  return {
    ...incoming,
    summary: incoming.summary,
    sections: mergeSections(current.sections, incoming.sections),
    page: incoming.page
  };
}

export function legacyReportTypeLabel(reportType: LegacyReportType): string {
  return reportType === "weekly" ? "周报" : "日报";
}

export function legacyRateLabel(value: number | null): string {
  if (value === null) return "数据不足";
  return `${Math.round(value * 100)}%`;
}

export function legacyMasteryStatusLabel(value: string | null): string {
  if (value === "new") return "待复习";
  if (value === "practicing") return "练习中";
  if (value === "mastered") return "已掌握";
  if (value === "relearning") return "需巩固";
  return value || "未记录";
}

export function legacyOutcomeLabel(value: string | null): string {
  if (value === "correct") return "正确";
  if (value === "incorrect") return "错误";
  if (value === "partial") return "部分正确";
  return value || "结果未记录";
}

export function legacyPeriodLabel(
  periodKey: string,
  period: { from: string | null; to: string | null } | undefined
): string {
  function endpoint(value: string | null): string {
    if (!value) return "";
    if (isValidDateKey(value)) {
      return formatDateKey(value, { includeWeekday: false });
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "long",
      day: "numeric"
    }).format(date);
  }

  const from = endpoint(period?.from ?? null);
  const to = endpoint(period?.to ?? null);
  if (from && to && from !== to) return `${from}—${to}`;
  return from || to || formatDateKey(periodKey, { includeWeekday: false });
}
