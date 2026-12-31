import { api } from "./api";

export type VocabAudioJobMode = "missing" | "all";
export type VocabAudioJobStatus =
  | "queued"
  | "running"
  | "completed"
  | "partial_failed"
  | "failed";

export interface VocabAudioJob {
  jobId: string;
  textbookId: number;
  mode: VocabAudioJobMode;
  status: VocabAudioJobStatus;
  total: number;
  processed: number;
  succeeded: number;
  failed: number;
  errorCode: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface VocabAudioSummary {
  textbookId: number;
  generationAvailable: boolean;
  total: number;
  ready: number;
  missing: number;
  job: VocabAudioJob | null;
}

export interface VocabAudioJobStarted extends VocabAudioJob {
  reused?: boolean;
}

export function getBookAudioSummary(
  bookId: number
): Promise<VocabAudioSummary> {
  return api<VocabAudioSummary>(
    `/vocab/textbooks/${bookId}/audio-summary`
  );
}

export function startBookAudioJob(
  bookId: number,
  mode: VocabAudioJobMode
): Promise<VocabAudioJobStarted> {
  return api<VocabAudioJobStarted>(
    `/vocab/textbooks/${bookId}/audio-jobs`,
    {
      method: "POST",
      body: JSON.stringify({ mode })
    }
  );
}

export function getBookAudioJob(
  bookId: number,
  jobId: string
): Promise<VocabAudioJob> {
  return api<VocabAudioJob>(
    `/vocab/textbooks/${bookId}/audio-jobs/${encodeURIComponent(jobId)}`
  );
}
