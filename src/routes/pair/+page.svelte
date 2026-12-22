<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { authState } from "../../lib/auth.svelte";
  import {
    approvePairingClaim,
    inspectPairingClaim,
    type PairingClaim
  } from "../../lib/family-api";

  let claimId = $state("");
  let claim = $state<PairingClaim | null>(null);
  let studentId = $state(0);
  let loading = $state(true);
  let busy = $state(false);
  let errorMessage = $state("");
  let successMessage = $state("");

  const kindLabels: Record<string, string> = {
    eink: "学习终端",
    tablet: "平板",
    phone: "手机",
    other: "设备"
  };

  function formatTime(value: string | null) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat("zh-CN", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(date);
  }

  async function loadClaim() {
    if (!claimId) {
      loading = false;
      errorMessage = "缺少绑定申请编号，请重新扫描设备上的二维码。";
      return;
    }
    loading = true;
    errorMessage = "";
    try {
      claim = await inspectPairingClaim(claimId);
      if (authState.currentStudent?.status !== "archived") {
        studentId = authState.currentStudent?.id || authState.students[0]?.id || 0;
      }
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "绑定申请读取失败";
    } finally {
      loading = false;
    }
  }

  async function approve() {
    if (!claim || !studentId) return;
    busy = true;
    errorMessage = "";
    successMessage = "";
    try {
      await approvePairingClaim(claim.id, studentId);
      const student = authState.students.find((item) => item.id === studentId);
      claim = { ...claim, status: "approved", approvedAt: new Date().toISOString() };
      successMessage = `已允许“${claim.name}”绑定到${student?.name || "所选孩子"}。设备会在下一次轮询时领取凭据并自动完成配对。`;
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "确认绑定失败";
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    claimId = page.url.searchParams.get("claim")?.trim() || "";
    void loadClaim();
  });
</script>

<svelte:head>
  <title>设备配对 · 小安</title>
</svelte:head>

<section class="pair-page" aria-labelledby="pair-title">
  <div class="pair-brand" aria-hidden="true">安</div>
  <p class="eyebrow">扫码绑定</p>
  <h1 id="pair-title">确认这台设备加入家庭</h1>
  <p class="lead">只有你确认后，设备才能获取访问令牌；令牌只由设备领取，不会显示在二维码或网页里。</p>

  {#if loading}
    <div class="state-card" role="status">正在读取设备绑定申请…</div>
  {:else if errorMessage}
    <p class="notice error" role="alert">{errorMessage}</p>
  {:else if successMessage}
    <section class="success-card" role="status">
      <span aria-hidden="true">✓</span>
      <h2>家长已确认</h2>
      <p>{successMessage}</p>
      <a href="/parent/devices">查看家庭设备</a>
    </section>
  {:else if claim}
    <section class="claim-card">
      <div class="device-row">
        <div class="device-mark" aria-hidden="true">屏</div>
        <div>
          <strong>{claim.name}</strong>
          <span>{kindLabels[claim.kind] || "设备"}</span>
        </div>
        <i class:expired={claim.status === "expired"} class="status">
          {claim.status === "pending" ? "等待确认" : claim.status === "approved" ? "已确认" : claim.status === "claimed" ? "已领取" : "已过期"}
        </i>
      </div>
      <dl>
        <div><dt>绑定申请</dt><dd>{claim.id}</dd></div>
        <div><dt>有效期至</dt><dd>{formatTime(claim.expiresAt)}</dd></div>
      </dl>
    </section>

    {#if claim.status === "pending"}
      <label class="student-select">
        <span>把设备绑定到哪个孩子？</span>
        <select bind:value={studentId}>
          {#each authState.students.filter((student) => student.status !== "archived") as student (student.id)}
            <option value={student.id}>{student.name} · {student.grade} 年级</option>
          {/each}
        </select>
      </label>
      <button class="primary-button" type="button" onclick={approve} disabled={busy || !studentId}>
        {busy ? "正在确认…" : "确认绑定"}
      </button>
      <p class="safety-note">如不是家人正在操作这台设备，请不要确认并关闭此页面。</p>
    {:else}
      <p class="notice">这个二维码已经处理，不能重复绑定。设备需要重新生成新的二维码。</p>
    {/if}
  {/if}
</section>

<style>
  .pair-page {
    display: grid;
    width: min(100%, 560px);
    margin: 0 auto;
    justify-items: center;
    gap: 13px;
    padding: 28px 0 40px;
    text-align: center;
  }
  .pair-brand {
    display: grid;
    width: 58px;
    height: 58px;
    place-items: center;
    border-radius: 20px;
    color: var(--math-ink);
    background: var(--math-pale);
    font-size: 1.45rem;
    font-weight: 800;
  }
  .eyebrow { margin: 0; color: var(--math-ink); font-size: 0.78rem; font-weight: 800; letter-spacing: 0.12em; }
  h1 { margin: 0; font-family: var(--display); font-size: clamp(1.8rem, 5vw, 2.55rem); }
  .lead, .safety-note { margin: 0; color: var(--ink-soft); line-height: 1.6; }
  .state-card, .claim-card, .success-card { width: 100%; padding: 18px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--card); }
  .success-card { display: grid; justify-items: center; gap: 8px; background: #eff9f3; }
  .success-card > span { display: grid; width: 42px; height: 42px; place-items: center; border-radius: 50%; color: #fff; background: #57ad7f; font-weight: 800; }
  .success-card h2, .success-card p { margin: 0; }
  .success-card a { color: #17683f; font-weight: 700; }
  .notice { margin: 0; padding: 12px 14px; border-radius: 12px; color: #775013; background: #fff5dd; }
  .notice.error { color: #8f2d2d; background: #fff0ee; }
  .claim-card { display: grid; gap: 14px; text-align: left; }
  .device-row { display: flex; align-items: center; gap: 11px; }
  .device-mark { display: grid; width: 44px; height: 44px; place-items: center; border-radius: 13px; color: var(--math-ink); background: var(--math-pale); font-weight: 800; }
  .device-row > div:nth-child(2) { display: grid; flex: 1; gap: 3px; }
  .device-row span { color: var(--ink-soft); font-size: 0.78rem; }
  .status { padding: 5px 8px; border-radius: 999px; color: #17683f; background: #ddf6e8; font-size: 0.72rem; font-style: normal; font-weight: 700; }
  .status.expired { color: #8d3b35; background: #f8e3e0; }
  dl { display: grid; gap: 8px; margin: 0; padding-top: 12px; border-top: 1px solid var(--line); }
  dl div { display: grid; grid-template-columns: 88px 1fr; gap: 8px; }
  dt { color: var(--ink-soft); font-size: 0.75rem; }
  dd { margin: 0; overflow-wrap: anywhere; font-size: 0.8rem; }
  .student-select { display: grid; width: 100%; gap: 7px; text-align: left; }
  .student-select span { color: var(--ink-soft); font-size: 0.78rem; }
  select { min-height: 44px; padding: 0 12px; border: 1px solid var(--line); border-radius: 12px; background: #fff; font: inherit; }
  .primary-button { width: 100%; min-height: 46px; border: 0; border-radius: 12px; color: #fff; background: var(--math); font: inherit; font-weight: 800; cursor: pointer; }
  button:disabled { opacity: 0.55; cursor: wait; }
</style>
