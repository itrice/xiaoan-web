import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  ADMIN_SESSION_STORAGE_KEY,
  clearAdminToken,
  clearStoredAdminToken,
  getAdminToken,
  readStoredAdminToken,
  setAdminToken,
  writeStoredAdminToken
} from "../src/lib/admin-session.ts";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
    removeItem(key: string) {
      values.delete(key);
    }
  };
}

test("平台管理员令牌与家庭令牌使用不同存储键", () => {
  const storage = memoryStorage();
  writeStoredAdminToken("  admin-token  ", storage);
  assert.equal(
    readStoredAdminToken(storage),
    "admin-token",
    "读取管理员令牌时应去除首尾空白"
  );
  assert.equal(storage.getItem(ADMIN_SESSION_STORAGE_KEY), "admin-token");
  assert.notEqual(ADMIN_SESSION_STORAGE_KEY, "xiaoan.family-session.v1");

  setAdminToken("runtime-admin");
  assert.equal(getAdminToken(), "runtime-admin");
  clearStoredAdminToken(storage);
  assert.equal(readStoredAdminToken(storage), "");
  clearAdminToken();
  assert.equal(getAdminToken(), "");
});

test("管理员 API 只附加独立平台会话头并在 401 时清理令牌", () => {
  const source = readFileSync("src/lib/admin-api.ts", "utf8");
  assert.match(source, /headers\.set\("X-Platform-Session", token\)/);
  assert.doesNotMatch(source, /X-Family-Session/);
  assert.match(source, /response\.status === 401[\s\S]*clearAdminToken\(\)/);
  assert.match(source, /setAdminToken\(result\.token\)/);
});

test("管理台入口绕过家庭鉴权并提供最小运营工作区", () => {
  const layout = readFileSync("src/routes/+layout.svelte", "utf8");
  const page = readFileSync("src/routes/admin/+page.svelte", "utf8");
  const api = readFileSync("src/lib/admin-api.ts", "utf8");

  assert.match(layout, /pathname === "\/admin"/);
  assert.match(layout, /if \(isAdmin\) return;/);
  assert.match(layout, /\{#if isAdmin\}[\s\S]*\{@render children\(\)\}/);

  for (const label of [
    "家庭接入",
    "邀请码",
    "公共题库",
    "功能开关",
    "平台审计"
  ]) {
    assert.match(page, new RegExp(label));
  }
  assert.match(page, /不展示聊天和作答正文/);
  assert.match(page, /不提供关闭数学、听写、认证、家庭隔离或安全策略/);
  assert.match(api, /\/admin\/feature-flags/);
  assert.match(api, /\/admin\/question-bank/);
  assert.match(api, /\/admin\/families/);
  assert.match(api, /\/admin\/audit/);
});
