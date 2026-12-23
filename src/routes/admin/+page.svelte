<script lang="ts">
  import { onMount } from "svelte";
  import type { ApiError } from "../../lib/api";
  import {
    createPlatformInviteCode,
    createPlatformPublicQuestion,
    getPlatformFamily,
    listPlatformAudit,
    listPlatformFamilies,
    listPlatformFeatureFlags,
    listPlatformInviteCodes,
    listPlatformPublicQuestions,
    loginPlatformAdmin,
    logoutPlatformAdmin,
    publishPlatformPublicQuestion,
    retirePlatformPublicQuestion,
    revokePlatformDevice,
    revokePlatformInviteCode,
    setPlatformFamilyStatus,
    updatePlatformFamilyQuota,
    updatePlatformFeatureFlag,
    type PlatformAuditEvent,
    type PlatformFamilyDetail,
    type PlatformFamilySummary,
    type PlatformFeatureFlag,
    type PlatformInviteCode,
    type PublicQuestion
  } from "../../lib/admin-api";
  import {
    clearAdminToken,
    getAdminToken
  } from "../../lib/admin-session";

  type Tab = "families" | "invites" | "questions" | "flags" | "audit";

  const TABS: Array<{ id: Tab; label: string }> = [
    { id: "families", label: "家庭接入" },
    { id: "invites", label: "邀请码" },
    { id: "questions", label: "公共题库" },
    { id: "flags", label: "功能开关" },
    { id: "audit", label: "平台审计" }
  ];

  const SUBJECT_LABELS: Record<string, string> = {
    math: "数学",
    chinese: "语文",
    english: "英语"
  };
  const QUESTION_STATUS_LABELS: Record<string, string> = {
    draft: "草稿",
    reviewing: "待审核",
    published: "已发布",
    retired: "已下架"
  };

  let loggedIn = $state(false);
  let loginName = $state("");
  let password = $state("");
  let activeTab = $state<Tab>("families");
  let busy = $state(false);
  let errorMessage = $state("");
  let notice = $state("");

  let families = $state<PlatformFamilySummary[]>([]);
  let selectedFamily = $state<PlatformFamilyDetail | null>(null);
  let quotaChildren = $state(2);
  let quotaDevices = $state(10);

  let invites = $state<PlatformInviteCode[]>([]);
  let inviteMaxUses = $state(1);
  let inviteTtlDays = $state(7);
  let latestInviteCode = $state("");

  let flags = $state<PlatformFeatureFlag[]>([]);
  let audit = $state<PlatformAuditEvent[]>([]);
  let questions = $state<PublicQuestion[]>([]);
  let includeRetired = $state(false);

  let questionSubject = $state<"math" | "chinese" | "english">("math");
  let questionGrade = $state(5);
  let questionText = $state("");
  let questionAnswer = $state("");
  let questionAnalysis = $state("");
  let questionSource = $state("");
  let questionCopyright = $state("");

  function errorText(error: unknown, fallback: string): string {
    return (error as ApiError)?.message || fallback;
  }

  function handleError(error: unknown, fallback: string) {
    if ((error as ApiError)?.status === 401) {
      loggedIn = false;
      selectedFamily = null;
      clearAdminToken();
    }
    errorMessage = errorText(error, fallback);
    notice = "";
  }

  function flash(message: string) {
    notice = message;
    errorMessage = "";
  }

  function formatDate(value?: string | null): string {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function statusLabel(value: string): string {
    if (value === "active") return "启用";
    if (value === "disabled") return "停用";
    if (value === "revoked") return "已吊销";
    if (value === "archived") return "已归档";
    return value;
  }

  function questionPrompt(question: PublicQuestion): string {
    const value = question.currentVersion?.content?.question;
    return typeof value === "string" && value.trim() ? value : "未填写题干";
  }

  function questionSourceText(question: PublicQuestion): string {
    const content = question.currentVersion?.content || {};
    const direct = [content.source, content.copyright]
      .filter((item) => typeof item === "string" && item.trim())
      .join(" · ");
    if (direct) return direct;
    const source = question.currentVersion?.source || {};
    const values = Object.values(source).filter(
      (item) => typeof item === "string" && item.trim()
    );
    return values.join(" · ") || "来源待补充";
  }

  function prettyRecord(value: Record<string, unknown>): string {
    const text = JSON.stringify(value);
    return text.length > 180 ? `${text.slice(0, 177)}…` : text;
  }

  async function loadFamilies() {
    families = await listPlatformFamilies();
  }

  async function loadInvites() {
    invites = await listPlatformInviteCodes();
  }

  async function loadFlags() {
    flags = await listPlatformFeatureFlags();
  }

  async function loadAudit() {
    audit = await listPlatformAudit(100);
  }

  async function loadQuestions() {
    questions = await listPlatformPublicQuestions(includeRetired);
  }

  async function refreshAll() {
    busy = true;
    errorMessage = "";
    try {
      await Promise.all([
        loadFamilies(),
        loadInvites(),
        loadQuestions(),
        loadFlags(),
        loadAudit()
      ]);
    } catch (error) {
      handleError(error, "读取管理数据失败，请稍后重试。");
    } finally {
      busy = false;
    }
  }

  async function submitLogin(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;
    busy = true;
    errorMessage = "";
    try {
      await loginPlatformAdmin(loginName.trim(), password);
      password = "";
      loggedIn = true;
      await refreshAll();
    } catch (error) {
      errorMessage = errorText(error, "管理员登录失败。");
    } finally {
      busy = false;
    }
  }

  async function handleLogout() {
    busy = true;
    try {
      await logoutPlatformAdmin();
    } catch {
      clearAdminToken();
    } finally {
      loggedIn = false;
      selectedFamily = null;
      families = [];
      invites = [];
      flags = [];
      audit = [];
      questions = [];
      busy = false;
    }
  }

  async function selectFamily(id: number) {
    errorMessage = "";
    try {
      const detail = await getPlatformFamily(id);
      selectedFamily = detail;
      quotaChildren = detail.quota.maxChildren;
      quotaDevices = detail.quota.maxDevices;
    } catch (error) {
      handleError(error, "读取家庭详情失败。");
    }
  }

  async function saveQuota(familyId: number) {
    busy = true;
    try {
      await updatePlatformFamilyQuota(familyId, {
        maxChildren: Math.max(1, Number(quotaChildren) || 1),
        maxDevices: Math.max(1, Number(quotaDevices) || 1)
      });
      await selectFamily(familyId);
      await loadFamilies();
      flash("家庭配额已更新并写入平台审计。");
    } catch (error) {
      handleError(error, "更新配额失败。");
    } finally {
      busy = false;
    }
  }

  async function toggleFamilyStatus(family: PlatformFamilySummary) {
    busy = true;
    try {
      await setPlatformFamilyStatus(
        family.id,
        family.status === "active" ? "disabled" : "active"
      );
      await loadFamilies();
      await selectFamily(family.id);
      flash(family.status === "active" ? "家庭已停用。" : "家庭已恢复。");
    } catch (error) {
      handleError(error, "更新家庭状态失败。");
    } finally {
      busy = false;
    }
  }

  async function revokeDevice(deviceId: number) {
    busy = true;
    try {
      await revokePlatformDevice(deviceId);
      if (selectedFamily) await selectFamily(selectedFamily.family.id);
      await loadFamilies();
      flash("设备令牌已吊销。");
    } catch (error) {
      handleError(error, "吊销设备失败。");
    } finally {
      busy = false;
    }
  }

  async function createInvite(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    latestInviteCode = "";
    try {
      const created = await createPlatformInviteCode({
        maxUses: Math.max(1, Number(inviteMaxUses) || 1),
        ttlDays: Math.max(1, Number(inviteTtlDays) || 7)
      });
      latestInviteCode = created.code;
      await loadInvites();
      flash("邀请码已生成。明文只显示这一次。");
    } catch (error) {
      handleError(error, "创建邀请码失败。");
    } finally {
      busy = false;
    }
  }

  async function revokeInvite(id: number) {
    busy = true;
    try {
      await revokePlatformInviteCode(id);
      await loadInvites();
      flash("邀请码已停用。");
    } catch (error) {
      handleError(error, "停用邀请码失败。");
    } finally {
      busy = false;
    }
  }

  async function toggleFlag(flag: PlatformFeatureFlag) {
    busy = true;
    try {
      const updated = await updatePlatformFeatureFlag(flag.key, !flag.enabled);
      flags = flags.map((item) => (item.key === flag.key ? updated : item));
      await loadAudit();
      flash(`${updated.label}已${updated.enabled ? "开启" : "关闭"}。`);
    } catch (error) {
      handleError(error, "更新功能开关失败。");
    } finally {
      busy = false;
    }
  }

  async function submitQuestion(event: SubmitEvent) {
    event.preventDefault();
    busy = true;
    try {
      await createPlatformPublicQuestion({
        subject: questionSubject,
        grade: Number(questionGrade) || null,
        content: {
          question: questionText.trim(),
          correctAnswer: questionAnswer.trim(),
          analysis: questionAnalysis.trim(),
          source: questionSource.trim(),
          copyright: questionCopyright.trim()
        }
      });
      questionText = "";
      questionAnswer = "";
      questionAnalysis = "";
      await loadQuestions();
      await loadAudit();
      flash("公共题已保存为草稿，尚未进入家庭题库。");
    } catch (error) {
      handleError(error, "创建公共题草稿失败。");
    } finally {
      busy = false;
    }
  }

  async function publishQuestion(id: number) {
    busy = true;
    try {
      await publishPlatformPublicQuestion(id);
      await loadQuestions();
      await loadAudit();
      flash("公共题已审核发布。");
    } catch (error) {
      handleError(error, "发布公共题失败；请检查来源和版权信息。");
    } finally {
      busy = false;
    }
  }

  async function retireQuestion(id: number) {
    busy = true;
    try {
      await retirePlatformPublicQuestion(id);
      await loadQuestions();
      await loadAudit();
      flash("公共题已下架，家庭不再可见。");
    } catch (error) {
      handleError(error, "下架公共题失败。");
    } finally {
      busy = false;
    }
  }

  async function toggleRetired() {
    includeRetired = !includeRetired;
    try {
      await loadQuestions();
    } catch (error) {
      handleError(error, "读取公共题失败。");
    }
  }

  async function copyInviteCode() {
    if (!latestInviteCode || typeof navigator === "undefined") return;
    try {
      await navigator.clipboard.writeText(latestInviteCode);
      flash("邀请码已复制到剪贴板。");
    } catch {
      flash("浏览器不允许自动复制，请手动保存邀请码。");
    }
  }

  onMount(() => {
    if (getAdminToken()) {
      loggedIn = true;
      void refreshAll();
    }
  });
</script>

<svelte:head>
  <title>平台管理台 · 小步学习</title>
  <meta name="robots" content="noindex,nofollow" />
</svelte:head>

<div class="admin-shell">
  {#if !loggedIn}
    <main class="admin-login" aria-labelledby="admin-login-title">
      <section class="login-card">
        <p class="admin-kicker">内部运营入口</p>
        <h1 id="admin-login-title">平台管理台</h1>
        <p>
          仅用于邀请码、家庭接入、公共题、功能开关与平台审计。管理员账号与家长账号完全独立。
        </p>
        <form onsubmit={submitLogin}>
          {#if errorMessage}
            <p class="admin-error" role="alert">{errorMessage}</p>
          {/if}
          <label>
            <span>管理员登录名</span>
            <input
              autocomplete="username"
              bind:value={loginName}
              required
              disabled={busy}
            />
          </label>
          <label>
            <span>密码</span>
            <input
              type="password"
              autocomplete="current-password"
              bind:value={password}
              required
              disabled={busy}
            />
          </label>
          <button class="primary-action" type="submit" disabled={busy}>
            {busy ? "正在登录…" : "登录管理台"}
          </button>
        </form>
        <a class="back-home" href="/">返回家庭入口</a>
      </section>
    </main>
  {:else}
    <header class="admin-header">
      <div>
        <p class="admin-kicker">xiaoan · 最小运营权限</p>
        <h1>平台管理台</h1>
      </div>
      <div class="admin-header-actions">
        <a href="/">家庭端</a>
        <button type="button" onclick={handleLogout} disabled={busy}>退出管理台</button>
      </div>
    </header>

    <nav class="admin-tabs" aria-label="管理台分区">
      {#each TABS as tab}
        <button
          type="button"
          class:active={activeTab === tab.id}
          aria-current={activeTab === tab.id ? "page" : undefined}
          onclick={() => (activeTab = tab.id)}
        >
          {tab.label}
        </button>
      {/each}
    </nav>

    {#if errorMessage}
      <p class="admin-error" role="alert">{errorMessage}</p>
    {/if}
    {#if notice}
      <p class="admin-notice" role="status">{notice}</p>
    {/if}

    <main class="admin-content">
      {#if activeTab === "families"}
        <section class="admin-section" aria-labelledby="families-title">
          <div class="section-heading">
            <div>
              <h2 id="families-title">家庭接入</h2>
              <p>查看接入状态、配额和孩子/设备运营信息，不展示聊天和作答正文。</p>
            </div>
            <button type="button" onclick={loadFamilies} disabled={busy}>刷新</button>
          </div>

          <div class="family-layout">
            <div class="family-list">
              {#each families as family}
                <button
                  type="button"
                  class="family-row"
                  class:selected={selectedFamily?.family.id === family.id}
                  onclick={() => selectFamily(family.id)}
                >
                  <span>
                    <strong>{family.name}</strong>
                    <small>#{family.id} · {formatDate(family.createdAt)}</small>
                  </span>
                  <span class="status-pill" class:disabled={family.status !== "active"}>
                    {statusLabel(family.status)}
                  </span>
                  <span class="family-counts">
                    孩子 {family.counts.activeStudents}/{family.quota.maxChildren}
                    · 设备 {family.counts.activeDevices}/{family.quota.maxDevices}
                  </span>
                </button>
              {:else}
                <p class="empty-state">暂无接入家庭。</p>
              {/each}
            </div>

            <aside class="family-detail">
              {#if selectedFamily}
                {@const currentFamilyId = selectedFamily.family.id}
                <div class="detail-heading">
                  <div>
                    <h3>{selectedFamily.family.name}</h3>
                    <p>家庭编号 #{selectedFamily.family.id} · {statusLabel(selectedFamily.family.status)}</p>
                  </div>
                  <button
                    type="button"
                    class:danger={selectedFamily.family.status === "active"}
                    onclick={() => {
                      const summary = families.find(
                        (item) => item.id === currentFamilyId
                      );
                      if (summary) void toggleFamilyStatus(summary);
                    }}
                    disabled={busy}
                  >
                    {selectedFamily.family.status === "active" ? "停用家庭" : "恢复家庭"}
                  </button>
                </div>

                <h4>配额</h4>
                <div class="inline-form">
                  <label>
                    <span>孩子上限</span>
                    <input type="number" min="1" max="20" bind:value={quotaChildren} />
                  </label>
                  <label>
                    <span>设备上限</span>
                    <input type="number" min="1" max="100" bind:value={quotaDevices} />
                  </label>
                  <button
                    class="primary-action"
                    type="button"
                    onclick={() => saveQuota(currentFamilyId)}
                    disabled={busy}
                  >
                    保存配额
                  </button>
                </div>

                <h4>家长账号</h4>
                <ul class="compact-list">
                  {#each selectedFamily.users as user}
                    <li>
                      <span>{user.loginName}</span>
                      <small>{user.role} · {statusLabel(user.status)} · 最近登录 {formatDate(user.lastLoginAt)}</small>
                    </li>
                  {:else}
                    <li>暂无账号</li>
                  {/each}
                </ul>

                <h4>孩子</h4>
                <ul class="compact-list">
                  {#each selectedFamily.students as student}
                    <li>
                      <span>{student.name} · {student.grade} 年级</span>
                      <small>{statusLabel(student.status)}</small>
                    </li>
                  {:else}
                    <li>暂无孩子</li>
                  {/each}
                </ul>

                <h4>设备</h4>
                <ul class="compact-list">
                  {#each selectedFamily.devices as device}
                    <li>
                      <span>{device.name || device.publicId}</span>
                      <small>
                        {statusLabel(device.status)} · 最近在线 {formatDate(device.lastSeenAt)}
                      </small>
                      {#if device.status !== "revoked"}
                        <button
                          type="button"
                          class="danger"
                          onclick={() => revokeDevice(device.id)}
                          disabled={busy}
                        >
                          吊销
                        </button>
                      {/if}
                    </li>
                  {:else}
                    <li>暂无设备</li>
                  {/each}
                </ul>
              {:else}
                <p class="empty-state">选择左侧家庭查看运营详情。</p>
              {/if}
            </aside>
          </div>
        </section>
      {:else if activeTab === "invites"}
        <section class="admin-section" aria-labelledby="invites-title">
          <div class="section-heading">
            <div>
              <h2 id="invites-title">家庭邀请码</h2>
              <p>明文邀请码只在创建成功时返回一次，数据库只保留哈希。</p>
            </div>
          </div>

          <form class="creation-card" onsubmit={createInvite}>
            <label>
              <span>最多使用次数</span>
              <input type="number" min="1" max="50" bind:value={inviteMaxUses} />
            </label>
            <label>
              <span>有效天数</span>
              <input type="number" min="1" max="365" bind:value={inviteTtlDays} />
            </label>
            <button class="primary-action" type="submit" disabled={busy}>生成邀请码</button>
          </form>

          {#if latestInviteCode}
            <div class="secret-reveal" role="status">
              <span>仅显示一次的邀请码</span>
              <code>{latestInviteCode}</code>
              <button type="button" onclick={copyInviteCode}>复制</button>
            </div>
          {/if}

          <div class="admin-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>编号</th>
                  <th>状态</th>
                  <th>使用</th>
                  <th>到期时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {#each invites as invite}
                  <tr>
                    <td>#{invite.id}</td>
                    <td><span class="status-pill" class:disabled={invite.status !== "active"}>{statusLabel(invite.status)}</span></td>
                    <td>{invite.usedCount}/{invite.maxUses}</td>
                    <td>{formatDate(invite.expiresAt)}</td>
                    <td>
                      {#if invite.status === "active"}
                        <button type="button" class="danger" onclick={() => revokeInvite(invite.id)} disabled={busy}>
                          停用
                        </button>
                      {:else}
                        —
                      {/if}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </section>
      {:else if activeTab === "questions"}
        <section class="admin-section" aria-labelledby="questions-title">
          <div class="section-heading">
            <div>
              <h2 id="questions-title">公共题审核与发布</h2>
              <p>公共题先生成草稿；来源和版权/授权齐全后才能发布。家庭私有题不会出现在这里。</p>
            </div>
            <label class="inline-check">
              <input type="checkbox" checked={includeRetired} onchange={toggleRetired} />
              <span>显示已下架</span>
            </label>
          </div>

          <form class="question-form" onsubmit={submitQuestion}>
            <h3>新建公共题草稿</h3>
            <div class="inline-form">
              <label>
                <span>学科</span>
                <select bind:value={questionSubject}>
                  <option value="math">数学</option>
                  <option value="chinese">语文</option>
                  <option value="english">英语</option>
                </select>
              </label>
              <label>
                <span>年级</span>
                <input type="number" min="1" max="12" bind:value={questionGrade} />
              </label>
            </div>
            <label>
              <span>题干</span>
              <textarea rows="3" bind:value={questionText} required disabled={busy}></textarea>
            </label>
            <div class="inline-form">
              <label>
                <span>标准答案</span>
                <input bind:value={questionAnswer} required disabled={busy} />
              </label>
              <label>
                <span>来源</span>
                <input bind:value={questionSource} required disabled={busy} />
              </label>
              <label>
                <span>版权/授权</span>
                <input bind:value={questionCopyright} required disabled={busy} />
              </label>
            </div>
            <label>
              <span>解题依据（可选）</span>
              <textarea rows="2" bind:value={questionAnalysis} disabled={busy}></textarea>
            </label>
            <button class="primary-action" type="submit" disabled={busy}>保存草稿</button>
          </form>

          <div class="question-list">
            {#each questions as question}
              <article class="question-card">
                <div class="question-meta">
                  <span>#{question.id}</span>
                  <span>{SUBJECT_LABELS[question.subject] || question.subject}</span>
                  <span>{question.grade ? `${question.grade} 年级` : "未填年级"}</span>
                  <span class="status-pill" class:disabled={question.status === "retired"}>
                    {QUESTION_STATUS_LABELS[question.status] || question.status}
                  </span>
                  <span>v{question.currentVersion?.versionNo || "—"}</span>
                </div>
                <p class="question-prompt">{questionPrompt(question)}</p>
                <small>{questionSourceText(question)}</small>
                <div class="question-actions">
                  {#if question.status === "draft" || question.status === "reviewing"}
                    <button class="primary-action" type="button" onclick={() => publishQuestion(question.id)} disabled={busy}>
                      审核发布
                    </button>
                  {/if}
                  {#if question.status === "published"}
                    <button class="danger" type="button" onclick={() => retireQuestion(question.id)} disabled={busy}>
                      下架
                    </button>
                  {/if}
                </div>
              </article>
            {:else}
              <p class="empty-state">暂无公共题。</p>
            {/each}
          </div>
        </section>
      {:else if activeTab === "flags"}
        <section class="admin-section" aria-labelledby="flags-title">
          <div class="section-heading">
            <div>
              <h2 id="flags-title">可选功能开关</h2>
              <p>这里不提供关闭数学、听写、认证、家庭隔离或安全策略的功能。</p>
            </div>
          </div>
          <div class="flag-list">
            {#each flags as flag}
              <article class="flag-card">
                <div>
                  <h3>{flag.label}</h3>
                  <p>{flag.description}</p>
                  <small>
                    默认{flag.defaultEnabled ? "开启" : "关闭"} · 最近更新 {formatDate(flag.updatedAt)}
                  </small>
                </div>
                <button
                  type="button"
                  class:active-switch={flag.enabled}
                  class="toggle"
                  aria-pressed={flag.enabled}
                  onclick={() => toggleFlag(flag)}
                  disabled={busy}
                >
                  {flag.enabled ? "已开启" : "已关闭"}
                </button>
              </article>
            {/each}
          </div>
        </section>
      {:else}
        <section class="admin-section" aria-labelledby="audit-title">
          <div class="section-heading">
            <div>
              <h2 id="audit-title">平台审计</h2>
              <p>只记录管理员操作与最小必要字段，不保存聊天、作答正文或密钥。</p>
            </div>
            <button type="button" onclick={loadAudit} disabled={busy}>刷新</button>
          </div>
          <div class="admin-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>时间</th>
                  <th>管理员</th>
                  <th>动作</th>
                  <th>对象</th>
                  <th>变更</th>
                </tr>
              </thead>
              <tbody>
                {#each audit as event}
                  <tr>
                    <td>{formatDate(event.createdAt)}</td>
                    <td>{event.adminId ? `#${event.adminId}` : "系统"}</td>
                    <td><code>{event.action}</code></td>
                    <td>{event.targetType}{event.targetId ? ` #${event.targetId}` : ""}</td>
                    <td title={JSON.stringify(event.after)}>
                      {prettyRecord(event.before)} → {prettyRecord(event.after)}
                    </td>
                  </tr>
                {:else}
                  <tr><td colspan="5">暂无审计事件。</td></tr>
                {/each}
              </tbody>
            </table>
          </div>
        </section>
      {/if}
    </main>
  {/if}
</div>

<style>
  .admin-shell {
    min-height: 100vh;
    padding: 28px;
    background:
      radial-gradient(circle at 6% 4%, rgba(143, 208, 255, 0.2), transparent 24rem),
      var(--paper-deep);
  }

  .admin-login {
    display: grid;
    min-height: calc(100vh - 56px);
    place-items: center;
  }

  .login-card {
    width: min(100%, 460px);
    padding: 34px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--card);
    box-shadow: var(--shadow-lg);
  }

  .login-card h1,
  .admin-header h1 {
    margin: 0;
    font-family: var(--display);
  }

  .login-card form {
    display: grid;
    gap: 16px;
    margin-top: 24px;
  }

  .admin-kicker {
    margin: 0 0 6px;
    color: var(--math-ink);
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.08em;
  }

  label {
    display: grid;
    gap: 6px;
    color: var(--ink-soft);
    font-size: 0.86rem;
    font-weight: 600;
  }

  input,
  select,
  textarea,
  button {
    font: inherit;
  }

  input,
  select,
  textarea {
    width: 100%;
    min-height: 42px;
    padding: 9px 11px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    color: var(--ink);
    background: var(--paper);
  }

  button {
    min-height: 38px;
    padding: 0 14px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-pill);
    color: var(--ink);
    background: var(--card);
    cursor: pointer;
  }

  button:disabled {
    cursor: wait;
    opacity: 0.6;
  }

  button.danger {
    color: #9b3f2f;
    border-color: #f3c5bb;
    background: var(--error-pale);
  }

  .primary-action {
    color: var(--primary-ink);
    border-color: #bce9d0;
    background: var(--primary);
    font-weight: 700;
  }

  .back-home {
    display: inline-block;
    margin-top: 18px;
    color: var(--ink-soft);
    font-size: 0.86rem;
  }

  .admin-header {
    display: flex;
    max-width: 1320px;
    margin: 0 auto 18px;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
  }

  .admin-header h1 {
    font-size: clamp(1.8rem, 3vw, 2.5rem);
  }

  .admin-header-actions {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .admin-tabs {
    display: flex;
    max-width: 1320px;
    margin: 0 auto 18px;
    gap: 8px;
    overflow-x: auto;
  }

  .admin-tabs button {
    flex: none;
    border-radius: 12px;
  }

  .admin-tabs button.active {
    color: var(--math-ink);
    border-color: #b8dcf5;
    background: var(--math-pale);
    font-weight: 700;
  }

  .admin-error,
  .admin-notice {
    max-width: 1320px;
    margin: 0 auto 14px;
    padding: 10px 14px;
    border-radius: var(--radius-sm);
  }

  .admin-error {
    color: #8a3e2e;
    background: var(--error-pale);
  }

  .admin-notice {
    color: var(--success-ink);
    background: var(--success-pale);
  }

  .admin-content {
    max-width: 1320px;
    margin: 0 auto;
    padding: 0;
  }

  .admin-section {
    display: grid;
    gap: 18px;
  }

  .section-heading,
  .detail-heading {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
  }

  .section-heading h2,
  .detail-heading h3,
  .question-form h3,
  .flag-card h3 {
    margin: 0;
    font-family: var(--display);
  }

  .section-heading p,
  .detail-heading p,
  .flag-card p {
    margin: 4px 0 0;
    color: var(--ink-soft);
  }

  .family-layout {
    display: grid;
    grid-template-columns: minmax(280px, 0.9fr) minmax(0, 1.4fr);
    gap: 18px;
  }

  .family-list,
  .family-detail,
  .creation-card,
  .question-form,
  .secret-reveal,
  .flag-card,
  .question-card {
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--card);
    box-shadow: var(--shadow-sm);
  }

  .family-list {
    display: grid;
    gap: 8px;
    padding: 10px;
    align-content: start;
  }

  .family-row {
    display: grid;
    grid-template-columns: 1fr auto;
    width: 100%;
    min-height: auto;
    padding: 12px;
    border-radius: 10px;
    text-align: left;
  }

  .family-row.selected {
    border-color: #b8dcf5;
    background: var(--math-pale);
  }

  .family-row strong,
  .family-row small {
    display: block;
  }

  .family-counts {
    grid-column: 1 / -1;
    color: var(--ink-soft);
    font-size: 0.78rem;
  }

  .status-pill {
    display: inline-flex;
    width: fit-content;
    align-items: center;
    padding: 2px 9px;
    border-radius: var(--radius-pill);
    color: var(--success-ink);
    background: var(--success-pale);
    font-size: 0.76rem;
    font-weight: 700;
  }

  .status-pill.disabled {
    color: #8a3e2e;
    background: var(--error-pale);
  }

  .family-detail {
    padding: 20px;
  }

  .family-detail h4 {
    margin: 22px 0 8px;
  }

  .inline-form {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 12px;
  }

  .inline-form label {
    min-width: 130px;
    flex: 1;
  }

  .compact-list {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .compact-list li {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 11px;
    border-radius: 10px;
    background: var(--paper-deep);
  }

  .compact-list small {
    color: var(--ink-soft);
  }

  .compact-list button {
    margin-left: auto;
  }

  .creation-card,
  .question-form {
    display: grid;
    gap: 14px;
    padding: 18px;
  }

  .creation-card {
    grid-template-columns: 1fr 1fr auto;
    align-items: end;
  }

  .question-form .inline-form {
    align-items: start;
  }

  .secret-reveal {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px 18px;
    background: var(--notice-pale);
  }

  .secret-reveal code {
    padding: 6px 10px;
    border-radius: 8px;
    background: var(--card);
    font-size: 1rem;
    word-break: break-all;
  }

  .secret-reveal button {
    margin-left: auto;
  }

  .admin-table-wrap {
    overflow-x: auto;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--card);
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.85rem;
  }

  th,
  td {
    padding: 11px 12px;
    border-bottom: 1px solid var(--line);
    text-align: left;
    vertical-align: top;
  }

  th {
    color: var(--ink-soft);
    background: var(--paper-deep);
    font-weight: 700;
  }

  tr:last-child td {
    border-bottom: 0;
  }

  td code {
    white-space: nowrap;
  }

  .question-list,
  .flag-list {
    display: grid;
    gap: 12px;
  }

  .question-card,
  .flag-card {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding: 16px;
  }

  .question-card {
    display: grid;
  }

  .question-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    color: var(--ink-soft);
    font-size: 0.78rem;
  }

  .question-prompt {
    margin: 0;
    font-weight: 600;
  }

  .question-actions {
    display: flex;
    gap: 8px;
  }

  .toggle {
    min-width: 88px;
  }

  .toggle.active-switch {
    color: var(--success-ink);
    border-color: #bce9d0;
    background: var(--success-pale);
    font-weight: 700;
  }

  .inline-check {
    display: flex;
    align-items: center;
    gap: 7px;
    white-space: nowrap;
  }

  .inline-check input {
    width: auto;
    min-height: auto;
  }

  .empty-state {
    margin: 0;
    padding: 24px;
    color: var(--ink-soft);
    text-align: center;
  }

  @media (max-width: 860px) {
    .admin-shell {
      padding: 16px;
    }

    .family-layout,
    .creation-card {
      grid-template-columns: 1fr;
    }

    .section-heading,
    .detail-heading,
    .question-card,
    .flag-card {
      align-items: stretch;
      flex-direction: column;
    }
  }
</style>
