import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative: string) =>
  fs.readFileSync(path.join(root, relative), "utf8");

test("学生首页和数学页都把诊断闭环作为主入口", () => {
  const home = read("src/routes/+page.svelte");
  const math = read("src/routes/math/+page.svelte");
  const practice = read("src/routes/practice/+page.svelte");

  assert.match(home, /name: "数学基础"/);
  assert.match(home, /href: "\/practice\?kind=math&subject=math"/);
  assert.match(math, /href="\/practice\?kind=math&subject=math"/);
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

test("家长中心提供孩子、设备、进度、周报和扫码确认页面", () => {
  const parent = read("src/routes/parent/+page.svelte");
  for (const href of [
    "/parent/children",
    "/parent/devices",
    "/parent/progress",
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
  const weekly = read("src/routes/parent/weekly/+page.svelte");
  assert.match(weekly, /report\.parentAction/);
  assert.match(weekly, /stableKnowledgePoints/);
});
