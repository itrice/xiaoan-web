import { api, apiBinary } from "./api";

export type LearningKind = "math" | "dictation";
export type LearningSubject = "math" | "chinese" | "english";

export interface LearningPresentation {
  subject?: LearningSubject;
  question?: string;
  knowledgePoint?: string;
  hint?: string;
  answer?: string;
  analysis?: string;
  methodSteps?: string[];
  mode?: "listen_to_spell" | "listen_to_write";
  audioId?: string | null;
  audioExpiresAt?: string | null;
  dictationCue?: {
    type: "pinyin" | "meaning";
    text: string;
  };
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

export interface DictationFlow {
  policyVersion: string;
  phase: "dictation" | "grading" | "retry" | "result";
  autoWaitSeconds: number;
  autoWaitRemainingSeconds: number | null;
  firstPassTotal: number;
  firstPassCompleted: number;
  retryTotal: number;
  retryCompleted: number;
  pendingRetryCount: number;
  currentIndex: number;
  currentTotal: number;
  isFirst: boolean;
  isLast: boolean;
  nextReviewAt: string | null;
}

export interface DictationResult {
  answers: string[];
  summary: {
    total: number;
    correctCount: number;
    incorrectCount: number;
    repairedCount: number;
    retryCount: number;
    nextReviewAt: string | null;
  };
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
  dictationFlow?: DictationFlow | null;
  dictationResult?: DictationResult | null;
  result?: LearningResult;
}

export interface DictationSettings {
  childId: number;
  subject: "chinese" | "english";
  autoWaitSeconds: number;
  updatedAt: string | null;
  defaultUsed: boolean;
  appliesTo: "next_session";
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

export interface LearningEventInput {
  eventId: string;
  kind:
    | "request_hint"
    | "reveal_answer"
    | "begin_grading"
    | "submit_answer"
    | "record_repair"
    | "request_audio_replay"
    | "pause"
    | "resume"
    | "next_item"
    | "previous_item"
    | "complete_session"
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

export async function getDictationSettings(
  childId: number,
  subject: "chinese" | "english"
): Promise<DictationSettings> {
  return api<DictationSettings>(
    `/parent/children/${encodeURIComponent(String(childId))}/dictation-settings/${encodeURIComponent(subject)}`
  );
}

export async function updateDictationSettings(
  childId: number,
  subject: "chinese" | "english",
  autoWaitSeconds: number
): Promise<DictationSettings> {
  return api<DictationSettings>(
    `/parent/children/${encodeURIComponent(String(childId))}/dictation-settings/${encodeURIComponent(subject)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ autoWaitSeconds })
    }
  );
}
