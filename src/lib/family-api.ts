import { api } from "./api";

export interface FamilyStudentDetail {
  id: number;
  name: string;
  grade: number;
  status: "active" | "archived";
}

export interface FamilyDevice {
  id: number;
  publicId: string;
  name: string;
  kind: string;
  boundStudentId: number;
  studentName: string | null;
  studentGrade: number | null;
  status: "active" | "revoked";
  online: boolean;
  pairedAt: string;
  lastSeenAt: string | null;
  createdAt: string;
  revokedAt: string | null;
}

export interface ManualPairingCode {
  code: string;
  expiresAt: string;
  studentId: number;
}

export interface PairingClaim {
  id: string;
  name: string;
  kind: string;
  status: "pending" | "approved" | "claimed" | "expired" | "cancelled";
  expiresAt: string;
  approvedAt: string | null;
  claimedAt: string | null;
  qrPayload: string;
}

export async function listFamilyStudents(): Promise<FamilyStudentDetail[]> {
  return api<FamilyStudentDetail[]>("/family/students");
}

export async function createFamilyStudent(input: {
  name: string;
  grade: number;
}): Promise<FamilyStudentDetail> {
  return api<FamilyStudentDetail>("/family/students", {
    method: "POST",
    body: JSON.stringify(input)
  });
}

export async function updateFamilyStudent(
  studentId: number,
  input: { name?: string; grade?: number; status?: "active" }
): Promise<FamilyStudentDetail> {
  return api<FamilyStudentDetail>(`/family/students/${studentId}`, {
    method: "PATCH",
    body: JSON.stringify(input)
  });
}

export async function archiveFamilyStudent(
  studentId: number
): Promise<FamilyStudentDetail> {
  return api<FamilyStudentDetail>(`/family/students/${studentId}/archive`, {
    method: "POST",
    body: "{}"
  });
}

export async function listFamilyDevices(): Promise<FamilyDevice[]> {
  return api<FamilyDevice[]>("/family/devices");
}

export async function issueManualPairingCode(
  studentId: number
): Promise<ManualPairingCode> {
  return api<ManualPairingCode>("/family/devices/pairing-codes", {
    method: "POST",
    body: JSON.stringify({ studentId, ttlMinutes: 10 })
  });
}

export async function rebindFamilyDevice(
  deviceId: number,
  studentId: number
): Promise<FamilyDevice> {
  return api<FamilyDevice>(`/family/devices/${deviceId}`, {
    method: "PATCH",
    body: JSON.stringify({ studentId })
  });
}

export async function revokeFamilyDevice(
  deviceId: number
): Promise<FamilyDevice> {
  return api<FamilyDevice>(`/family/devices/${deviceId}/revoke`, {
    method: "POST",
    body: "{}"
  });
}

export async function inspectPairingClaim(
  claimId: string
): Promise<PairingClaim> {
  return api<PairingClaim>(
    `/devices/pairing-claims/${encodeURIComponent(claimId)}`
  );
}

export async function approvePairingClaim(
  claimId: string,
  studentId: number
): Promise<{ claim: PairingClaim; student: FamilyStudentDetail }> {
  return api<{ claim: PairingClaim; student: FamilyStudentDetail }>(
    `/devices/pairing-claims/${encodeURIComponent(claimId)}/approve`,
    {
      method: "POST",
      body: JSON.stringify({ studentId })
    }
  );
}
