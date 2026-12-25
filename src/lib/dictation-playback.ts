export const ENGLISH_AUTO_WAIT_DEFAULT_SECONDS = 10;
export const ENGLISH_AUTO_WAIT_MIN_SECONDS = 3;
export const ENGLISH_AUTO_WAIT_MAX_SECONDS = 60;

export function unicodeLength(text: string): number {
  return Array.from(text).length;
}

export function dictationPauseSeconds(text: string): number {
  return 3 + 2 * unicodeLength(text);
}

export function parseEnglishAutoWaitSeconds(
  value: string | number
): number | null {
  const normalized = String(value).trim();
  if (!/^\d+$/.test(normalized)) return null;
  const seconds = Number(normalized);
  return Number.isInteger(seconds) &&
    seconds >= ENGLISH_AUTO_WAIT_MIN_SECONDS &&
    seconds <= ENGLISH_AUTO_WAIT_MAX_SECONDS
    ? seconds
    : null;
}

export function normalizeEnglishAutoWaitSeconds(value: unknown): number {
  if (typeof value !== "string" && typeof value !== "number") {
    return ENGLISH_AUTO_WAIT_DEFAULT_SECONDS;
  }
  return (
    parseEnglishAutoWaitSeconds(value) ??
    ENGLISH_AUTO_WAIT_DEFAULT_SECONDS
  );
}

export function dictationAutoWaitSeconds({
  subject,
  text,
  englishAutoWaitSeconds
}: {
  subject: "chinese" | "english";
  text: string;
  englishAutoWaitSeconds?: unknown;
}): number {
  if (subject === "english") {
    return normalizeEnglishAutoWaitSeconds(englishAutoWaitSeconds);
  }
  return dictationPauseSeconds(text);
}
