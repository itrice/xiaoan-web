export type DictationKeyboardAction =
  | "previous"
  | "next"
  | "toggle-playback";

export interface DictationKeyboardEventLike {
  key: string;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  isComposing?: boolean;
  repeat?: boolean;
  defaultPrevented?: boolean;
}

export interface DictationEditableTargetLike {
  tagName?: unknown;
  isContentEditable?: unknown;
}

const EDITABLE_TAG_NAMES = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function resolveDictationKeyboardAction(
  event: DictationKeyboardEventLike
): DictationKeyboardAction | null {
  if (
    event.defaultPrevented ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    event.isComposing ||
    event.repeat
  ) {
    return null;
  }
  if (event.key === "ArrowLeft") return "previous";
  if (event.key === "ArrowRight") return "next";
  if (event.key === " " || event.key === "Spacebar") {
    return "toggle-playback";
  }
  return null;
}

export function isDictationEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const element = target as DictationEditableTargetLike;
  if (element.isContentEditable === true) return true;
  const tagName =
    typeof element.tagName === "string" ? element.tagName.toUpperCase() : "";
  return EDITABLE_TAG_NAMES.has(tagName);
}
