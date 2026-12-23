import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  MEMORY_STATUS_LABELS,
  memoryCategoryLabel,
  validateMemoryContent
} from "../src/lib/companion-memory.ts";

test("伙伴记忆类别和状态使用儿童可理解的文案", () => {
  assert.equal(memoryCategoryLabel("interest"), "兴趣");
  assert.equal(memoryCategoryLabel("important_experience"), "重要经历");
  assert.equal(MEMORY_STATUS_LABELS.proposed, "待孩子确认");
  assert.equal(MEMORY_STATUS_LABELS.confirmed, "已确认");
});

test("伙伴记忆内容在保存前限制长度并规范化空白", () => {
  assert.equal(validateMemoryContent("  喜欢  火箭  "), "");
  assert.match(validateMemoryContent(" "), /至少/);
  assert.match(validateMemoryContent("字".repeat(201)), /200/);
  assert.match(validateMemoryContent("正常\u0000内容"), /无效字符/);
});

test("合并的 Web 路由提供记忆管理入口并保留私有接口", () => {
  const layout = readFileSync(
    "src/routes/+layout.svelte",
    "utf8"
  );
  assert.match(layout, /\/companion\/memories/);
  const page = readFileSync(
    "src/routes/companion/memories/+page.svelte",
    "utf8"
  );
  assert.match(page, /\/companion\/memories/);
  assert.match(page, /confirmedBy/);
  assert.match(page, /永久删除/);
});
