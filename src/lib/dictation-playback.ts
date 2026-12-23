export function unicodeLength(text: string): number {
  return Array.from(text).length;
}

export function dictationPauseSeconds(text: string): number {
  return 3 + 2 * unicodeLength(text);
}
