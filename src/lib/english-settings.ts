export type VocabularyBookKind = "textbook" | "wordbook";
export type Semester = "full" | "upper" | "lower";

export interface VocabularyBook {
  id: number;
  name: string;
  kind: VocabularyBookKind;
  grade: number | null;
  semester: Semester | null;
}

export interface VocabularyBooksResponse {
  currentTextbookId: number | null;
  isDefault: boolean;
  textbooks: VocabularyBook[];
}

export interface VocabularySettings {
  dailyLimit: number;
  englishMode: "zh_to_en" | "en_to_zh";
  englishAutoWaitSeconds?: number;
  chineseAutoWaitSeconds?: number;
  textbooks: {
    chinese: number | null;
    english: number | null;
  };
  updatedAt?: string;
}

export interface EnglishTrainingPlan {
  subject: "english";
  textbookId: number;
  textbookName: string;
  totalWords: number;
  remainingNewWords: number;
  planMode: TrainingPlanMode | null;
  durationDays: number | null;
  startedOn: string | null;
  targetDate: string | null;
  daysRemaining: number | null;
  recommendedDays: number;
  dailyLimit: number;
  dailyNewCount: number | null;
  todayNewCount: number;
  dueReviewCount: number;
  deferredReviewCount: number;
  activeReviewCount: number;
  masteredReviewCount: number;
}

export type TrainingPlanMode = "duration" | "daily";

export interface TrainingPlanEstimateInput {
  mode: TrainingPlanMode;
  durationDays: number | null;
  dailyNewCount: number | null;
  plan: Pick<
    EnglishTrainingPlan,
    | "remainingNewWords"
    | "durationDays"
    | "startedOn"
    | "dailyLimit"
    | "dailyNewCount"
    | "todayNewCount"
  > | null;
  now?: Date;
}

export interface TrainingPlanEstimate {
  durationDays: number;
  dailyNewCount: number;
}

export type ImportRowStatus = "imported" | "skipped" | "failed";

export interface ImportRow {
  line: number;
  status: ImportRowStatus;
  word: string;
  reason?: string;
}

export interface ImportResult {
  textbookId: number;
  textbookName: string;
  unitId: number;
  unitName: string;
  imported: number;
  skipped: number;
  failed: number;
  total: number;
  rows: ImportRow[];
}

export interface VocabularyWordbookDeleted {
  deleted: true;
  textbookId: number;
}

const SEMESTER_LABELS: Record<Semester, string> = {
  full: "全册",
  upper: "上册",
  lower: "下册"
};

export function semesterLabel(semester: Semester | null): string {
  return semester ? SEMESTER_LABELS[semester] : "";
}

export function vocabularyBookMeta(book: VocabularyBook): string {
  const kind = book.kind === "wordbook" ? "独立词书" : "教材";
  const grade = book.grade ? `${book.grade} 年级` : "";
  const semester = semesterLabel(book.semester);
  return [kind, grade, semester].filter(Boolean).join(" · ");
}

export function canManageWordbook(book: VocabularyBook): boolean {
  return book.kind === "wordbook";
}

export function parseTrainingDuration(
  value: string | number
): number | null {
  const normalized = String(value).trim();
  if (!/^\d+$/.test(normalized)) return null;
  const days = Number(normalized);
  return Number.isInteger(days) && days >= 1 && days <= 3650 ? days : null;
}

export function parseTrainingDailyCount(
  value: string | number,
  maximum = 100
): number | null {
  const normalized = String(value).trim();
  if (!/^\d+$/.test(normalized)) return null;
  const count = Number(normalized);
  return Number.isInteger(count) &&
    count >= 1 &&
    count <= maximum &&
    count <= 100
    ? count
    : null;
}

const shanghaiDateParts = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});

function shanghaiDateKey(now: Date): string {
  const parts = Object.fromEntries(
    shanghaiDateParts
      .formatToParts(now)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, part.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function dateKeyDistance(fromDateKey: string, toDateKey: string): number {
  const from = fromDateKey.split("-").map(Number);
  const to = toDateKey.split("-").map(Number);
  return Math.round(
    (Date.UTC(to[0], to[1] - 1, to[2]) -
      Date.UTC(from[0], from[1] - 1, from[2])) /
      86400000
  );
}

export function estimateTrainingPlan({
  mode,
  durationDays,
  dailyNewCount,
  plan,
  now = new Date()
}: TrainingPlanEstimateInput): TrainingPlanEstimate | null {
  if (!plan || plan.remainingNewWords === 0) return null;
  const elapsedDays = plan.startedOn
    ? Math.max(
        0,
        dateKeyDistance(plan.startedOn, shanghaiDateKey(now))
      )
    : 0;
  const completedToday =
    plan.durationDays == null
      ? 0
      : Math.max(
          0,
          (plan.dailyNewCount ?? 0) - plan.todayNewCount
        );
  const pendingToday = plan.remainingNewWords + completedToday;

  if (mode === "duration") {
    if (!durationDays) return null;
    const remainingDays = plan.startedOn
      ? Math.max(1, durationDays - elapsedDays)
      : durationDays;
    return {
      durationDays,
      dailyNewCount: Math.min(
        plan.dailyLimit,
        Math.ceil(pendingToday / remainingDays)
      )
    };
  }

  if (!dailyNewCount) return null;
  const effectiveDailyCount = Math.min(plan.dailyLimit, dailyNewCount);
  const remainingToday = Math.max(
    0,
    effectiveDailyCount - completedToday
  );
  const remainingAfterToday = Math.max(
    0,
    plan.remainingNewWords - remainingToday
  );
  return {
    durationDays:
      elapsedDays +
      Math.max(
        1,
        1 + Math.ceil(remainingAfterToday / effectiveDailyCount)
      ),
    dailyNewCount: effectiveDailyCount
  };
}

export function importStatusLabel(status: ImportRowStatus): string {
  if (status === "imported") return "已导入";
  if (status === "skipped") return "已跳过";
  return "失败";
}

export function importSummary(result: ImportResult): string {
  return `新增 ${result.imported} 条，跳过 ${result.skipped} 条，失败 ${result.failed} 条`;
}
