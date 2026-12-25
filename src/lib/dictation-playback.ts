export const DICTATION_AUTO_WAIT_DEFAULT_SECONDS = 10;
export const DICTATION_AUTO_WAIT_MIN_SECONDS = 3;
export const DICTATION_AUTO_WAIT_MAX_SECONDS = 60;

export function parseDictationAutoWaitSeconds(
  value: string | number
): number | null {
  const normalized = String(value).trim();
  if (!/^\d+$/.test(normalized)) return null;
  const seconds = Number(normalized);
  return Number.isInteger(seconds) &&
    seconds >= DICTATION_AUTO_WAIT_MIN_SECONDS &&
    seconds <= DICTATION_AUTO_WAIT_MAX_SECONDS
    ? seconds
    : null;
}

export function normalizeDictationAutoWaitSeconds(value: unknown): number {
  if (typeof value !== "string" && typeof value !== "number") {
    return DICTATION_AUTO_WAIT_DEFAULT_SECONDS;
  }
  return (
    parseDictationAutoWaitSeconds(value) ??
    DICTATION_AUTO_WAIT_DEFAULT_SECONDS
  );
}

export function dictationAutoWaitSeconds({
  subject,
  englishAutoWaitSeconds,
  chineseAutoWaitSeconds
}: {
  subject: "chinese" | "english";
  englishAutoWaitSeconds?: unknown;
  chineseAutoWaitSeconds?: unknown;
}): number {
  if (subject === "english") {
    return normalizeDictationAutoWaitSeconds(englishAutoWaitSeconds);
  }
  return normalizeDictationAutoWaitSeconds(chineseAutoWaitSeconds);
}
