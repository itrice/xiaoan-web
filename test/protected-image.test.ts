import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { normalizeProtectedResourcePath } from "../src/lib/protected-resource.ts";

function svelteFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    if (entry.isDirectory()) return svelteFiles(absolute);
    return entry.isFile() && entry.name.endsWith(".svelte") ? [absolute] : [];
  });
}

test("受保护图片地址转换为统一 API 二进制路径", () => {
  assert.equal(
    normalizeProtectedResourcePath(
      "/api/attachments/14?variant=crop&v=2026-12-24T08%3A00%3A00.000Z",
      "/api/"
    ),
    "/attachments/14?variant=crop&v=2026-12-24T08%3A00%3A00.000Z"
  );
  assert.equal(
    normalizeProtectedResourcePath(
      "https://xiaoan-dev.home.arpa/api/attachments/14?variant=original",
      "https://xiaoan-dev.home.arpa/api"
    ),
    "/attachments/14?variant=original"
  );
  assert.equal(
    normalizeProtectedResourcePath("/attachments/14", "/api"),
    "/attachments/14"
  );
  assert.equal(
    normalizeProtectedResourcePath("/apix/attachments/14", "/api"),
    "/apix/attachments/14"
  );
});

test("所有页面图片都通过携带家庭会话的动作读取", () => {
  const sourceRoot = path.resolve("src");
  const imageTags = svelteFiles(sourceRoot)
    .flatMap((file) =>
      [...fs.readFileSync(file, "utf8").matchAll(/<img\b[\s\S]*?>/g)].map(
        (match) => ({ file, tag: match[0] })
      )
    );

  assert.ok(imageTags.length > 0);
  for (const { file, tag } of imageTags) {
    assert.match(
      tag,
      /use:protectedImage=/,
      `${path.relative(process.cwd(), file)} 中存在未受保护的图片标签`
    );
    assert.doesNotMatch(
      tag,
      /\bsrc=/,
      `${path.relative(process.cwd(), file)} 中存在绕过会话头的直接图片地址`
    );
  }

  const action = fs.readFileSync("src/lib/protected-image.ts", "utf8");
  assert.match(action, /apiBinary\(/);
  assert.match(action, /URL\.createObjectURL\(blob\)/);
  assert.match(action, /URL\.revokeObjectURL\(objectUrl\)/);

  const questionBankApi = fs.readFileSync("src/lib/question-bank.ts", "utf8");
  assert.match(questionBankApi, /apiBinary\(/);
  assert.doesNotMatch(
    questionBankApi,
    /\bfetch\(/,
    "图片上传或裁剪不得绕过统一家庭会话请求"
  );
});
