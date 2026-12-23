import { apiBase, type ApiError } from "./api";
import {
  clearAdminToken,
  getAdminToken,
  setAdminToken
} from "./admin-session";

export interface PlatformAdmin {
  id: number;
  loginName: string;
  role: string;
  status: string;
}

export interface FamilyQuota {
  familyId: number;
  maxChildren: number;
  maxDevices: number;
  updatedAt: string;
}

export interface PlatformFamilyRecord {
  id: number;
  name: string;
  status: "active" | "disabled";
  timezone: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformFamilySummary extends PlatformFamilyRecord {
  quota: FamilyQuota;
  counts: {
    students: number;
    activeStudents: number;
    devices: number;
    activeDevices: number;
  };
}

export interface PlatformFamilyDetail {
  family: PlatformFamilyRecord;
  quota: FamilyQuota;
  users: Array<{
    id: number;
    familyId: number;
    loginName: string;
    role: string;
    status: string;
    lastLoginAt: string | null;
  }>;
  students: Array<{
    id: number;
    familyId: number;
    name: string;
    grade: number;
    status: string;
  }>;
  devices: Array<{
    id: number;
    familyId: number;
    publicId: string;
    name: string;
    kind: string;
    boundStudentId: number;
    status: string;
    lastSeenAt: string | null;
  }>;
}

export interface PlatformFeatureFlag {
  key: string;
  enabled: boolean;
  defaultEnabled: boolean;
  label: string;
  description: string;
  updatedByAdminId: number | null;
  updatedAt: string | null;
}

export interface PlatformInviteCode {
  id: number;
  createdByAdmin: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  status: string;
  usedByFamilyId: number | null;
  createdAt: string;
}

export interface PlatformAuditEvent {
  id: number;
  adminId: number | null;
  action: string;
  targetType: string;
  targetId: number | null;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  createdAt: string;
}

export interface PublicQuestion {
  id: number;
  scope: "public";
  status: "draft" | "reviewing" | "published" | "retired";
  subject: "math" | "chinese" | "english";
  grade: number | null;
  contentTags: string[];
  createdAt: string;
  updatedAt: string;
  currentVersion?: {
    id: number;
    versionNo: number;
    content: Record<string, unknown>;
    source: Record<string, unknown>;
    publishedAt: string | null;
  } | null;
}

function responseError(payload: unknown, status: number): ApiError {
  const data =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};
  const message =
    (typeof data.error === "string" && data.error) ||
    (typeof data.message === "string" && data.message) ||
    "请求失败，请稍后重试";
  const error = new Error(message) as ApiError;
  error.status = status;
  error.code = typeof data.code === "string" ? data.code : undefined;
  return error;
}

async function adminRequest<T>(
  path: string,
  options: RequestInit = {},
  { authenticated = true }: { authenticated?: boolean } = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body !== undefined && options.body !== null) {
    headers.set("Content-Type", "application/json");
  }
  if (authenticated) {
    const token = getAdminToken();
    if (token) headers.set("X-Platform-Session", token);
  }

  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    credentials: "same-origin",
    headers
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) clearAdminToken();
    throw responseError(payload, response.status);
  }
  return payload as T;
}

export async function loginPlatformAdmin(
  loginName: string,
  password: string
): Promise<{ admin: PlatformAdmin; token: string }> {
  const result = await adminRequest<{ admin: PlatformAdmin; token: string }>(
    "/admin/login",
    {
      method: "POST",
      body: JSON.stringify({ loginName, password })
    },
    { authenticated: false }
  );
  setAdminToken(result.token);
  return result;
}

export async function logoutPlatformAdmin(): Promise<void> {
  try {
    await adminRequest("/admin/logout", { method: "POST", body: "{}" });
  } finally {
    clearAdminToken();
  }
}

export function listPlatformFamilies(): Promise<PlatformFamilySummary[]> {
  return adminRequest("/admin/families?limit=100");
}

export function getPlatformFamily(id: number): Promise<PlatformFamilyDetail> {
  return adminRequest(`/admin/families/${id}`);
}

export function setPlatformFamilyStatus(
  id: number,
  status: "active" | "disabled"
): Promise<PlatformFamilyRecord> {
  return adminRequest(`/admin/families/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status })
  });
}

export function updatePlatformFamilyQuota(
  id: number,
  input: { maxChildren: number; maxDevices: number }
): Promise<FamilyQuota> {
  return adminRequest(`/admin/families/${id}/quota`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export function revokePlatformDevice(id: number): Promise<unknown> {
  return adminRequest(`/admin/devices/${id}/revoke`, {
    method: "POST",
    body: "{}"
  });
}

export function listPlatformInviteCodes(): Promise<PlatformInviteCode[]> {
  return adminRequest("/admin/invite-codes?limit=100");
}

export function createPlatformInviteCode(input: {
  maxUses: number;
  ttlDays: number;
}): Promise<{ code: string; invite: PlatformInviteCode }> {
  return adminRequest("/admin/invite-codes", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export function revokePlatformInviteCode(id: number): Promise<{ revoked: boolean }> {
  return adminRequest(`/admin/invite-codes/${id}/revoke`, {
    method: "POST",
    body: "{}"
  });
}

export function listPlatformFeatureFlags(): Promise<PlatformFeatureFlag[]> {
  return adminRequest("/admin/feature-flags");
}

export function updatePlatformFeatureFlag(
  key: string,
  enabled: boolean
): Promise<PlatformFeatureFlag> {
  return adminRequest(`/admin/feature-flags/${encodeURIComponent(key)}`, {
    method: "PATCH",
    body: JSON.stringify({ enabled })
  });
}

export function listPlatformAudit(limit = 100): Promise<PlatformAuditEvent[]> {
  return adminRequest(`/admin/audit?limit=${limit}`);
}

export function listPlatformPublicQuestions(
  includeRetired = false
): Promise<PublicQuestion[]> {
  return adminRequest(
    `/admin/question-bank?limit=200&includeRetired=${includeRetired ? "true" : "false"}`
  );
}

export function createPlatformPublicQuestion(input: {
  subject: "math" | "chinese" | "english";
  grade: number | null;
  content: {
    question: string;
    correctAnswer: string;
    source: string;
    copyright: string;
    analysis?: string;
  };
}): Promise<PublicQuestion> {
  return adminRequest("/admin/question-bank", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export function publishPlatformPublicQuestion(id: number): Promise<PublicQuestion> {
  return adminRequest(`/admin/question-bank/${id}/publish`, {
    method: "POST",
    body: "{}"
  });
}

export function retirePlatformPublicQuestion(id: number): Promise<PublicQuestion> {
  return adminRequest(`/admin/question-bank/${id}/retire`, {
    method: "POST",
    body: "{}"
  });
}
