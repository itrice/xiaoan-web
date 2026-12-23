const ADMIN_SESSION_STORAGE_KEY = "xiaoan.platform-session.v1";

export type StorageLike = Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
>;

let runtimeToken = "";

function browserStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function readStoredAdminToken(
  storage: StorageLike | null = browserStorage()
): string {
  if (!storage) return "";
  try {
    return storage.getItem(ADMIN_SESSION_STORAGE_KEY)?.trim() || "";
  } catch {
    return "";
  }
}

export function writeStoredAdminToken(
  token: string,
  storage: StorageLike | null = browserStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(ADMIN_SESSION_STORAGE_KEY, token.trim());
  } catch {
    // 内存态仍保留令牌；受限存储不应导致当前页面无法使用。
  }
}

export function clearStoredAdminToken(
  storage: StorageLike | null = browserStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(ADMIN_SESSION_STORAGE_KEY);
  } catch {
    // 清除失败时仍会清除当前内存令牌。
  }
}

export function getAdminToken(): string {
  return runtimeToken || readStoredAdminToken();
}

export function setAdminToken(token: string): void {
  runtimeToken = token.trim();
  if (runtimeToken) writeStoredAdminToken(runtimeToken);
  else clearStoredAdminToken();
}

export function clearAdminToken(): void {
  runtimeToken = "";
  clearStoredAdminToken();
}

export { ADMIN_SESSION_STORAGE_KEY };
