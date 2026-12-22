export type CompanionMemoryCategory =
  | "interest"
  | "preference"
  | "goal"
  | "important_experience";

export type CompanionMemoryStatus = "proposed" | "confirmed" | "archived";

export interface CompanionMemory {
  id: string;
  category: CompanionMemoryCategory;
  content: string;
  status: CompanionMemoryStatus;
  source: "student" | "guardian" | "agent";
  confirmedByType: "student" | "guardian" | null;
  confirmedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const MEMORY_CATEGORIES: Array<{
  value: CompanionMemoryCategory;
  label: string;
}> = [
  { value: "interest", label: "兴趣" },
  { value: "preference", label: "偏好" },
  { value: "goal", label: "目标" },
  { value: "important_experience", label: "重要经历" }
];

export const MEMORY_STATUS_LABELS: Record<CompanionMemoryStatus, string> = {
  proposed: "待孩子确认",
  confirmed: "已确认",
  archived: "已归档"
};

export function memoryCategoryLabel(category: CompanionMemoryCategory): string {
  return (
    MEMORY_CATEGORIES.find((item) => item.value === category)?.label || "其他"
  );
}

export function validateMemoryContent(value: string): string {
  const content = value.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (content.length < 2) return "请至少写 2 个字。";
  if (content.length > 200) return "最多写 200 个字。";
  if (/[\u0000-\u001f\u007f]/.test(content)) return "内容里有无效字符。";
  return "";
}
