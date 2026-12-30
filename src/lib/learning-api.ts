import { api, apiBinary } from "./api";
import type { CalculationLayout } from "./question-types";

export type LearningKind = "math" | "dictation";
export type LearningSubject = "math" | "chinese" | "english";

export interface LearningTaskAsset {
  assetRef: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  altText: string;
}

export interface LearningMathPart {
  partNo: number;
  label: string;
  prompt: string;
  calculationLayout?: CalculationLayout | null;
}

export interface LearningPresentation {
  subject?: LearningSubject;
  question?: string;
  parts?: LearningMathPart[];
  assets?: LearningTaskAsset[];
  knowledgePoint?: string;
  hint?: string;
  answer?: string;
  analysis?: string;
  methodSteps?: string[];
  mode?: "listen_to_spell" | "listen_to_write";
  audioId?: string | null;
  audioExpiresAt?: string | null;
  phonetic?: string;
  meaning?: string;
  example?: string;
  exampleTranslation?: string;
}

export interface LearningTask {
  id: string;
  position: number;
  taskKind: string;
  phase?: string;
  knowledgePoint?: string;
  contentType: "mistake" | "vocabulary";
  status: string;
  hintLevel: number;
  answerRevealed: boolean;
  presentation: LearningPresentation;
}

export interface MathFlowStep {
  id: string;
  position: number;
  phase: string;
  taskKind: string;
  knowledgePoint: string;
  status: string;
}

export interface MathReviewPlan {
  knowledgePoint: string;
  stage: string;
  nextReviewAt: string | null;
  dueAt: string | null;
  intervalDays: number | null;
  status: string;
}

export interface MathFlow {
  phase: string;
  focus: {
    targetKnowledgePoint: string;
    selectedGap: string;
    reason: string;
    variantRequested: boolean;
    repairCycles: number;
  };
  steps: MathFlowStep[];
  reviewPlan: MathReviewPlan | null;
}

export interface LearningResult {
  correct: boolean;
  independent: boolean;
  confidence: "verified" | "self_reported";
  previousStage: string;
  nextStage: string;
  masteryReached: boolean;
  intervalDays: number;
  nextReviewAt: string;
  feedback: string;
}

export interface LearningSessionView {
  session: {
    id: string;
    kind: LearningKind;
    subject: LearningSubject;
    status: "active" | "paused" | "completed" | "expired" | "ended";
    policyVersion: string;
    timeBudgetSeconds: number;
    expiresAt: string;
    createdAt: string;
  };
  progress: {
    total: number;
    completed: number;
  };
  task: LearningTask | null;
  allowedActions: string[];
  completed: boolean;
  mathFlow?: MathFlow;
  result?: LearningResult;
}

export interface LearningProgressPoint {
  subject: LearningSubject;
  trackKey: string;
  knowledgePoint: string;
  contentType: string;
  contentId: number;
  question: string;
  stage: string;
  consecutiveTrustedCorrect: number;
  reviewCount: number;
  lastCorrectAt: string | null;
  nextReviewAt: string | null;
  intervalDays: number | null;
  due: boolean;
  reviewStatus: string;
  updatedAt: string;
}

export interface LegacyProgressKnowledgePoint {
  subject: "math";
  knowledgePoint: string;
  mistakeCount: number;
  masteredMistakes: number;
  activeMistakes: number;
  attemptCount: number;
  firstMistakeAt: string | null;
  lastStudiedAt: string | null;
}

export interface LegacyProgress {
  source: "legacy";
  hasData: boolean;
  range: { from: string | null; to: string | null };
  totals: {
    mistakes: number;
    activeMistakes: number;
    masteredMistakes: number;
    attempts: number;
    knowledgePoints: number;
    reports: number;
    masteryEvidence: number;
    reviewSchedules: number;
  };
  knowledgePoints: LegacyProgressKnowledgePoint[];
  note: string;
}

export interface LearningProgress {
  student: { id: number; name: string; grade: number };
  generatedAt: string;
  summary: {
    tracked: number;
    mastered: number;
    learning: number;
    independent: number;
    due: number;
    mathTracked: number;
    mathMastered: number;
    todayAttempts: number;
    todayCompletedSessions: number;
  };
  stages: Record<string, number>;
  knowledgePoints: LearningProgressPoint[];
  reviewPlan: LearningProgressPoint[];
  recommendedFocus: {
    knowledgePoint: string;
    stage: string;
    reason: string;
    reviewDueAt: string | null;
  } | null;
  legacy?: LegacyProgress;
}

export interface LegacyWeeklyReport {
  source: "legacy";
  hasData: boolean;
  count: number;
  latestReportAt: string | null;
  items: Array<{
    reportType: string;
    periodKey: string;
    createdAt: string;
  }>;
}

export interface LearningWeeklyReport {
  student: { id: number; name: string; grade: number };
  period: { from: string; to: string };
  hasData: boolean;
  totals: {
    attempts: number;
    correct: number;
    independentCorrect: number;
    hints: number;
    toTransferOrRetained: number;
  };
  knowledgePoints: Array<{
    trackKey: string;
    knowledgePoint: string;
    subject: LearningSubject;
    attempts: number;
    correct: number;
    independentCorrect: number;
    incorrect: number;
    hints: number;
    lastStage: string;
    stable: boolean;
  }>;
  stableKnowledgePoints: LearningWeeklyReport["knowledgePoints"];
  focusKnowledgePoint: {
    trackKey: string;
    knowledgePoint: string;
    reason: string;
  } | null;
  parentAction: string;
  encouragement: string;
  limitations: string[];
  legacy?: LegacyWeeklyReport;
}

export type LegacyReportType = "daily" | "weekly";
export type LegacyReportSnapshotStatus = "available" | "unavailable";

export interface LegacyReportListItem {
  reportType: LegacyReportType;
  periodKey: string;
  createdAt: string;
  textbookLabel: string | null;
  snapshotStatus: LegacyReportSnapshotStatus;
}

export interface LegacyReportList {
  schemaVersion: 1;
  childId: string;
  generatedAt: string;
  count: number;
  reports: LegacyReportListItem[];
}

export interface LegacyReportTextbookScope {
  label: string | null;
  grade: number | null;
  semester: string | null;
  note: string;
}

export interface LegacyReportSummary {
  headline: string;
  sentences: string[];
  nextStep: string | null;
}

export interface LegacyReportTotals {
  mistakes: number;
  activeMistakes: number;
  masteredMistakes: number;
  relearningMistakes: number;
  attempts: number;
  correctAttempts: number;
  partialAttempts: number;
  incorrectAttempts: number;
  independentCorrectAttempts: number;
  hintDependentCorrectAttempts: number;
  hints: number;
}

export interface LegacyReportRates {
  accuracy: number | null;
  independentCorrectRate: number | null;
  hintDependencyRate: number | null;
  independentAnswerRate: number | null;
}

export interface LegacyReportKnowledgePoint {
  knowledgePoint: string;
  unit: string | null;
  unitTitle: string | null;
  teachingUnitNo: number | null;
  unitMatched: boolean;
  mistakes: number;
  activeMistakes: number;
  masteredMistakes: number;
  relearningMistakes: number;
  attempts: number;
  correctAttempts: number;
  independentCorrectAttempts: number;
  hintDependentAttempts: number;
  hints: number;
  mastery: number | null;
}

export interface LegacyReportMasteryChange {
  knowledgePoint: string;
  previousStatus: string | null;
  nextStatus: string | null;
  outcome: string | null;
  independent: boolean | null;
  createdAt: string | null;
}

export interface LegacyReport {
  reportType: LegacyReportType;
  periodKey: string;
  createdAt: string;
  snapshotStatus: LegacyReportSnapshotStatus;
  textbookScope: LegacyReportTextbookScope;
  unavailableReason?: "snapshot_payload_unavailable";
  period?: {
    from: string | null;
    to: string | null;
  };
  hasData?: boolean;
  insufficientData?: boolean;
  dueCount?: number | null;
  summary?: LegacyReportSummary;
  totals?: LegacyReportTotals;
  rates?: LegacyReportRates;
  knowledgePoints?: LegacyReportKnowledgePoint[];
  masteryChanges?: {
    toMastered: number;
    toRelearning: number;
    items: LegacyReportMasteryChange[];
  };
  limitations?: string[];
}

export interface LegacyReportDetail {
  schemaVersion: 1;
  childId: string;
  generatedAt: string;
  report: LegacyReport;
}

export type DailyLearningSubject = LearningSubject;
export type DailyLearningResult = "correct" | "incorrect" | "unchecked";
export type DailyLearningSnapshotStatus = "available" | "unavailable";

export interface DailyLearningAsset {
  assetRef: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  altText: string;
}

export interface DailyLearningBlock {
  type: "text" | "formula" | "choice";
  text?: string;
  formula?: string;
  label?: string;
}

export interface DailyMathLearningItem {
  type: "math";
  blocks: DailyLearningBlock[];
  knowledgePoint: string;
  assets: DailyLearningAsset[];
}

export interface DailyDictationLearningItem {
  type: "dictation";
  display: string;
  clue: string;
  phonetic: string;
  meaning: string;
  term: string;
  sourceLabel?: string;
}

export type DailyLearningItem =
  | DailyMathLearningItem
  | DailyDictationLearningItem
  | null;

export interface DailyLearningCorrection {
  correctionId: string;
  correctedResult: "correct" | "incorrect";
  reason: string;
  actorType: string;
  actorId: number | null;
  createdAt: string;
}

export interface DailyLearningRecord {
  recordId: string;
  item: DailyLearningItem;
  snapshotStatus: DailyLearningSnapshotStatus;
  subject: DailyLearningSubject;
  learningDate: string;
  taskStage: string;
  taskSource: string | null;
  taskKind: string | null;
  learningPhase: string | null;
  knowledgePoint: string | null;
  result: DailyLearningResult;
  verification: string | null;
  answerMode: string;
  capturedAnswer: string | null;
  errorCategory: string | null;
  hintUsed: boolean;
  hintLevel: number;
  answerRevealed: boolean;
  assistance: string;
  operatorRole: string | null;
  submittedAt: string;
  timeZone: string;
  correctionCount: number;
  corrections?: DailyLearningCorrection[];
}

export interface DailyLearningSession {
  sessionId: string;
  kind: string;
  source: string;
  title: string;
  completedAt: string | null;
  firstSubmittedAt: string;
  lastSubmittedAt: string;
  records: DailyLearningRecord[];
}

export interface DailyLearningSection {
  subject: DailyLearningSubject;
  sessions: DailyLearningSession[];
}

export interface DailyLearningList {
  schemaVersion: 1;
  childId: string;
  date: string;
  timeZone: string;
  generatedAt: string;
  summary: {
    sessionCount: number;
    recordCount: number;
    subjects: Array<{
      subject: DailyLearningSubject;
      correct: number;
      incorrect: number;
      unchecked: number;
    }>;
  };
  sections: DailyLearningSection[];
  page: {
    limit: number;
    nextCursor: string | null;
    hasMore: boolean;
  };
}

export interface DailyLearningRecordDetail {
  schemaVersion: 1;
  childId: string;
  generatedAt: string;
  record: DailyLearningRecord;
}

export interface LearningEventInput {
  eventId: string;
  kind:
    | "request_hint"
    | "reveal_answer"
    | "submit_answer"
    | "pause"
    | "resume"
    | "end_session";
  payload?: Record<string, unknown>;
}

const SESSION_STORAGE_PREFIX = "xiaoan.learning-session.v1";

export function learningSessionStorageKey(
  studentId: number,
  kind: LearningKind,
  subject: LearningSubject
): string {
  return `${SESSION_STORAGE_PREFIX}.${studentId}.${kind}.${subject}`;
}

export function readLearningSessionId(key: string): string {
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(key)?.trim() || "";
  } catch {
    return "";
  }
}

export function saveLearningSessionId(key: string, sessionId: string): void {
  if (typeof window === "undefined" || !sessionId) return;
  try {
    window.sessionStorage.setItem(key, sessionId);
  } catch {
    // 会话 ID 丢失只会导致重新创建会话，不影响已由服务端保存的证据。
  }
}

export function clearLearningSessionId(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // 忽略受限存储。
  }
}

export function createLearningEventId(prefix = "evt"): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}_${random}`;
}

export function isLearningKind(value: string | null): value is LearningKind {
  return value === "math" || value === "dictation";
}

export function isSubjectForKind(
  kind: LearningKind,
  subject: string | null
): subject is LearningSubject {
  if (kind === "math") return subject === "math";
  return subject === "english" || subject === "chinese";
}

export async function createLearningSession({
  kind,
  subject,
  requestId
}: {
  kind: LearningKind;
  subject: LearningSubject;
  requestId?: string;
}): Promise<LearningSessionView> {
  return api<LearningSessionView>("/learning/v2/sessions", {
    method: "POST",
    body: JSON.stringify({
      kind,
      subject,
      ...(requestId ? { requestId } : {})
    })
  });
}

export async function getLearningSession(
  sessionId: string
): Promise<LearningSessionView> {
  return api<LearningSessionView>(
    `/learning/v2/sessions/${encodeURIComponent(sessionId)}`
  );
}

export async function sendLearningEvent(
  sessionId: string,
  input: LearningEventInput
): Promise<LearningSessionView> {
  return api<LearningSessionView>(
    `/learning/v2/sessions/${encodeURIComponent(sessionId)}/events`,
    {
      method: "POST",
      body: JSON.stringify({
        eventId: input.eventId,
        kind: input.kind,
        payload: input.payload || {}
      })
    }
  );
}

export async function fetchLearningAudio(
  audioId: string,
  format: "mp3" | "ogg" = "mp3",
  signal?: AbortSignal
): Promise<Blob> {
  const response = await apiBinary(
    `/learning/v2/audio/${encodeURIComponent(audioId)}?format=${format}`,
    { signal }
  );
  return response.blob();
}

export async function fetchLearningTaskAsset(
  sessionId: string,
  taskId: string,
  assetRef: string,
  signal?: AbortSignal
): Promise<Blob> {
  const response = await apiBinary(
    `/learning/v2/sessions/${encodeURIComponent(sessionId)}` +
      `/tasks/${encodeURIComponent(taskId)}` +
      `/assets/${encodeURIComponent(assetRef)}`,
    { signal }
  );
  return response.blob();
}

export async function getLearningProgress(): Promise<LearningProgress> {
  return api<LearningProgress>("/learning/v2/progress");
}

export async function getLearningWeeklyReport(
  end?: string
): Promise<LearningWeeklyReport> {
  const date = end || new Date().toISOString();
  return api<LearningWeeklyReport>(
    `/learning/v2/reports/weekly?to=${encodeURIComponent(date)}`
  );
}

export async function getLegacyReportHistory(
  signal?: AbortSignal
): Promise<LegacyReportList> {
  return api<LegacyReportList>("/learning/v2/reports/history", {
    cache: "no-store",
    signal
  });
}

export async function getLegacyReportDetail(
  reportType: LegacyReportType,
  periodKey: string,
  signal?: AbortSignal
): Promise<LegacyReportDetail> {
  return api<LegacyReportDetail>(
    `/learning/v2/reports/history/${encodeURIComponent(reportType)}` +
      `/${encodeURIComponent(periodKey)}`,
    {
      cache: "no-store",
      signal
    }
  );
}

export async function getChildDailyLearning(
  childId: number,
  options: {
    date?: string;
    subject?: DailyLearningSubject;
    cursor?: string;
    limit?: number;
    signal?: AbortSignal;
  } = {}
): Promise<DailyLearningList> {
  const query = new URLSearchParams();
  if (options.date) query.set("date", options.date);
  if (options.subject) query.set("subject", options.subject);
  if (options.cursor) query.set("cursor", options.cursor);
  if (options.limit) query.set("limit", String(options.limit));
  const queryString = query.toString();
  const suffix = queryString ? `?${queryString}` : "";
  return api<DailyLearningList>(
    `/parent/children/${encodeURIComponent(String(childId))}/daily-learning${suffix}`,
    {
      cache: "no-store",
      signal: options.signal
    }
  );
}

export async function getChildDailyLearningRecord(
  childId: number,
  recordId: string,
  signal?: AbortSignal
): Promise<DailyLearningRecordDetail> {
  return api<DailyLearningRecordDetail>(
    `/parent/children/${encodeURIComponent(String(childId))}` +
      `/daily-learning/records/${encodeURIComponent(recordId)}`,
    {
      cache: "no-store",
      signal
    }
  );
}

export async function fetchChildDailyLearningAsset(
  childId: number,
  assetRef: string,
  signal?: AbortSignal
): Promise<Blob> {
  const response = await apiBinary(
    `/parent/children/${encodeURIComponent(String(childId))}` +
      `/daily-learning/assets/${encodeURIComponent(assetRef)}`,
    {
      cache: "no-store",
      signal
    }
  );
  return response.blob();
}
