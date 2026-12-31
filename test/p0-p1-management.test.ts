import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative: string) =>
  fs.readFileSync(path.join(root, relative), "utf8");

test("学生端数学入口形成可返回的完整导航", () => {
  const home = read("src/routes/+page.svelte");
  const math = read("src/routes/math/+page.svelte");
  const practice = read("src/routes/practice/+page.svelte");

  assert.match(home, /name: "数学基础"/);
  assert.match(home, /href: "\/math"/);
  assert.match(math, /href="\/practice\?kind=math&subject=math"/);
  assert.match(math, /class="math-action review" href="\/math\/review"/);
  assert.match(math, /href="\/math\/library"/);
  assert.match(math, /home\.tasks\.math\.due === 0/);
  assert.match(practice, /href="\/math">← 数学中心/);
  for (const phase of [
    "diagnostic",
    "repair",
    "independent",
    "transfer",
    "retention"
  ]) {
    assert.match(practice, new RegExp(`${phase}:`));
  }
  assert.match(practice, /view\.mathFlow\.reviewPlan/);
});

test("家长中心提供孩子、设备、进度、每日学习、周报和扫码确认页面", () => {
  const parent = read("src/routes/parent/+page.svelte");
  for (const href of [
    "/parent/children",
    "/parent/devices",
    "/parent/progress",
    "/parent/daily",
    "/parent/weekly"
  ]) {
    assert.ok(parent.includes(`href="${href}"`), href);
  }
  const api = read("src/lib/family-api.ts");
  assert.match(api, /\/family\/students/);
  assert.match(api, /\/family\/devices/);
  assert.match(api, /\/devices\/pairing-claims/);
  const pair = read("src/routes/pair/+page.svelte");
  assert.match(pair, /approvePairingClaim/);
  assert.match(pair, /page\.url\.searchParams\.get\("claim"\)/);
  const devices = read("src/routes/parent/devices/+page.svelte");
  assert.match(
    devices,
    /nextDevices\.filter\(\(device\) => device\.status === "active"\)/
  );
  assert.doesNotMatch(devices, /device\.status === "revoked"/);
  assert.doesNotMatch(devices, /class:revoked|status\.revoked|已吊销/);
  assert.match(devices, /旧绑定完成吊销后[\s\S]*可重新扫码/);
  const weekly = read("src/routes/parent/weekly/+page.svelte");
  assert.match(weekly, /report\.parentAction/);
  assert.match(weekly, /stableKnowledgePoints/);
  assert.match(weekly, /LegacyReportHistoryDialog/);
  const progress = read("src/routes/parent/progress/+page.svelte");
  assert.match(progress, /LegacyReportHistoryDialog/);
});
