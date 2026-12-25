export type QuestionImageKind = "question" | "part" | "draft" | "answer";
export type QuestionAssetRole = "content" | "ocr_evidence";

interface QuestionImageSemantics {
  kind?: QuestionImageKind;
  assetRole?: QuestionAssetRole;
}

export function isQuestionContentImage(
  attachment: QuestionImageSemantics
): boolean {
  return attachment.assetRole !== "ocr_evidence" && attachment.kind !== "answer";
}

export function isQuestionCalculationImage(
  attachment: QuestionImageSemantics
): boolean {
  return attachment.assetRole !== "ocr_evidence" && attachment.kind === "answer";
}

export function questionContentImages<
  T extends QuestionImageSemantics
>(attachments?: T[] | null): T[] {
  return (attachments ?? []).filter(isQuestionContentImage);
}

export function questionCalculationImages<
  T extends QuestionImageSemantics
>(attachments?: T[] | null): T[] {
  return (attachments ?? []).filter(isQuestionCalculationImage);
}
