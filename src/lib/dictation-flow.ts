import type { DictationFlow } from "./learning-api";

export const DICTATION_AUTO_WAIT_DEFAULT_SECONDS = 10;
export const DICTATION_AUTO_WAIT_MIN_SECONDS = 3;
export const DICTATION_AUTO_WAIT_MAX_SECONDS = 60;

export function parseAutoWaitSeconds(
  value: string | number | null | undefined
): number | null {
  if (value === null || value === undefined || String(value).trim() === "") {
    return null;
  }
  const seconds = Number(value);
  if (
    !Number.isInteger(seconds) ||
    seconds < DICTATION_AUTO_WAIT_MIN_SECONDS ||
    seconds > DICTATION_AUTO_WAIT_MAX_SECONDS
  ) {
    return null;
  }
  return seconds;
}

export function autoWaitDescription(seconds: number): string {
  return `播放完后等待 ${seconds} 秒，再自动播放下一词`;
}

export function dictationProgress(
  flow: DictationFlow
): { completed: number; total: number; label: string } {
  if (flow.phase === "retry") {
    return {
      completed: flow.retryCompleted,
      total: flow.retryTotal,
      label: "错词重做"
    };
  }
  if (flow.phase === "result") {
    return {
      completed: flow.firstPassTotal,
      total: flow.firstPassTotal,
      label: "听写结果"
    };
  }
  return {
    completed: flow.firstPassCompleted,
    total: flow.firstPassTotal,
    label: flow.phase === "grading" ? "核对批改" : "听写作答"
  };
}

export function dictationNavigation(
  flow: DictationFlow
): { previous: boolean; next: boolean } {
  if (flow.phase === "result") return { previous: false, next: false };
  return {
    previous: !flow.isFirst,
    next: !flow.isLast
  };
}

export function canCompleteDictation(
  flow: DictationFlow,
  allowedActions: readonly string[]
): boolean {
  return (
    flow.phase === "dictation" &&
    flow.isLast &&
    allowedActions.includes("begin_grading")
  );
}

export function autoWaitNextAction(
  flow: DictationFlow
): "next_item" | "begin_grading" | null {
  if (flow.phase !== "dictation") return null;
  return flow.isLast ? "begin_grading" : "next_item";
}
