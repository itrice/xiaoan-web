import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  questionCalculationImages,
  questionContentImages
} from "../src/lib/question-image-assets.ts";

const attachments = [
  { id: 1, kind: "question" as const, assetRole: "content" as const },
  { id: 2, kind: "part" as const, assetRole: "content" as const },
  { id: 3, kind: "answer" as const, assetRole: "content" as const },
  { id: 4, kind: "question" as const, assetRole: "ocr_evidence" as const },
  { id: 5, kind: "answer" as const, assetRole: "ocr_evidence" as const },
  { id: 6, kind: "question" as const }
];

test("正式题图列表排除答案图和 OCR 来源证据", () => {
  assert.deepEqual(
    questionContentImages(attachments).map((item) => item.id),
    [1, 2, 6]
  );
  assert.deepEqual(questionContentImages(null), []);
});

test("演算图片只接受正式内容的答案图片", () => {
  assert.deepEqual(
    questionCalculationImages(attachments).map((item) => item.id),
    [3]
  );
});

test("数学与家长题库展示路径统一使用正式题图过滤规则", () => {
  const sources = [
    "src/routes/math/library/+page.svelte",
    "src/routes/math/review/+page.svelte",
    "src/routes/parent/question-bank/+page.svelte"
  ].map((file) => readFileSync(file, "utf8"));

  assert.match(sources[0], /questionContentImages\(question\.attachments\)/);
  assert.match(sources[1], /questionContentImages\(question\?\.attachments\)/);
  assert.match(sources[2], /questionContentImages\(question\.attachments\)/);
  assert.match(
    sources[2],
    /questionCalculationImages\(question\.attachments\)/
  );
  assert.match(sources[0], /QuestionAssetRole/);
  assert.match(sources[1], /QuestionAssetRole/);
  assert.match(sources[2], /QuestionRecord/);

  for (const component of [
    "src/lib/components/QuestionEditorDialog.svelte",
    "src/lib/components/QuestionImageManager.svelte",
    "src/lib/components/QuestionScanDialog.svelte"
  ]) {
    assert.doesNotMatch(readFileSync(component, "utf8"), /ocrEvidence/);
  }
});

test("练习页不再把 OCR 来源切图描述为正式题图", () => {
  const practice = readFileSync("src/routes/practice/+page.svelte", "utf8");
  assert.match(practice, /题目图片（上传的题图或题目中的示意图）/);
  assert.doesNotMatch(practice, /OCR 保存的原题区域/);
  assert.doesNotMatch(practice, /\/api\/attachments|displayUrl|originalUrl/);
});
