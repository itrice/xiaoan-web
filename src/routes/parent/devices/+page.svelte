<script lang="ts">
  import { onMount } from "svelte";
  import {
    issueManualPairingCode,
    listFamilyDevices,
    listFamilyStudents,
    rebindFamilyDevice,
    revokeFamilyDevice,
    type FamilyDevice,
    type FamilyStudentDetail,
    type ManualPairingCode
  } from "../../../lib/family-api";

  let devices = $state<FamilyDevice[]>([]);
  let students = $state<FamilyStudentDetail[]>([]);
  let loading = $state(true);
  let busyId = $state<number | "code" | null>(null);
  let errorMessage = $state("");
  let successMessage = $state("");
  let pairStudentId = $state(0);
  let manualCode = $state<ManualPairingCode | null>(null);

  function formatTime(value: string | null) {
    if (!value) return "尚未上报";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "时间无效";
    return new Intl.DateTimeFormat("zh-CN", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(date);
  }

  function deviceKind(kind: string) {
    return { eink: "学习终端", tablet: "平板", phone: "手机", other: "其他设备" }[kind] || "设备";
  }

  async function load() {
    loading = true;
    errorMessage = "";
    try {
      const [nextDevices, nextStudents] = await Promise.all([
        listFamilyDevices(),
        listFamilyStudents()
      ]);
      devices = nextDevices;
      students = nextStudents.filter((student) => student.status === "active");
      if (!pairStudentId && students.length) pairStudentId = students[0].id;
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "设备数据加载失败";
    } finally {
      loading = false;
    }
  }

  async function createCode() {
    if (!pairStudentId) return;
    busyId = "code";
    errorMessage = "";
    successMessage = "";
    try {
      manualCode = await issueManualPairingCode(pairStudentId);
      successMessage = "手动配对码已生成，10 分钟内有效且只能使用一次。";
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "生成配对码失败";
    } finally {
      busyId = null;
    }
  }

  async function rebind(device: FamilyDevice, studentId: number) {
    if (device.boundStudentId === studentId) return;
    busyId = device.id;
    errorMessage = "";
    successMessage = "";
    try {
      await rebindFamilyDevice(device.id, studentId);
      await load();
      successMessage = `“${device.name}”已改绑到所选孩子。`;
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "改绑设备失败";
    } finally {
      busyId = null;
    }
  }

  async function revoke(device: FamilyDevice) {
    if (
      !window.confirm(
        `确认吊销“${device.name}”？设备会立即失去学习数据访问权限，需要重新扫码绑定。`
      )
    ) {
      return;
    }
    busyId = device.id;
    errorMessage = "";
    successMessage = "";
    try {
      await revokeFamilyDevice(device.id);
      await load();
      successMessage = `“${device.name}”已吊销。`;
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "吊销设备失败";
    } finally {
      busyId = null;
    }
  }

  onMount(() => {
    void load();
  });
</script>

<svelte:head>
  <title>设备管理 · 小安</title>
</svelte:head>

<section class="parent-page" aria-labelledby="devices-title">
  <header class="page-heading">
    <div>
      <a href="/parent">← 家长中心</a>
      <h1 id="devices-title">设备管理</h1>
      <p>查看终端状态、绑定孩子、改绑或吊销设备。</p>
    </div>
  </header>

  {#if errorMessage}<p class="notice error" role="alert">{errorMessage}</p>{/if}
  {#if successMessage}<p class="notice success" role="status">{successMessage}</p>{/if}

  <section class="pair-panel">
    <div>
      <span class="kicker">安全配对</span>
      <h2>绑定一台新终端</h2>
      <p>推荐：在设备上打开“扫码绑定”，家长用手机扫描设备屏幕二维码后确认孩子。二维码短时有效、单次领取，设备不会把长期令牌显示在屏幕上。</p>
    </div>
    <div class="manual-code">
      <label>
        <span>手动配对码绑定孩子</span>
        <select bind:value={pairStudentId} disabled={!students.length}>
          {#each students as student (student.id)}
            <option value={student.id}>{student.name} · {student.grade} 年级</option>
          {/each}
        </select>
      </label>
      <button class="primary-button" type="button" onclick={createCode} disabled={busyId === "code" || !pairStudentId}>
        {busyId === "code" ? "生成中…" : "生成 10 分钟配对码"}
      </button>
      {#if manualCode}
        <div class="code-result" role="status">
          <span>{manualCode.code}</span>
          <small>有效至 {formatTime(manualCode.expiresAt)} · 仅可使用一次</small>
        </div>
      {/if}
    </div>
  </section>

  <div class="list-heading">
    <h2>家庭设备</h2>
    <span>{devices.filter((device) => device.status === "active").length} 台有效</span>
  </div>

  {#if loading}
    <p class="empty">正在读取设备…</p>
  {:else if devices.length === 0}
    <p class="empty">还没有设备。请先在终端发起扫码绑定。</p>
  {:else}
    <div class="device-list">
      {#each devices as device (device.id)}
        <article class:revoked={device.status === "revoked"} class="device-card">
          <div class="device-top">
            <div class="device-icon" aria-hidden="true">{device.kind === "eink" ? "屏" : "机"}</div>
            <div class="device-copy">
              <h3>{device.name || deviceKind(device.kind)}</h3>
              <p>{deviceKind(device.kind)} · {device.publicId}</p>
            </div>
            {#if device.status === "revoked"}
              <span class="status revoked">已吊销</span>
            {:else if device.online}
              <span class="status online">在线</span>
            {:else}
              <span class="status offline">离线</span>
            {/if}
          </div>
          <dl>
            <div><dt>最近心跳</dt><dd>{formatTime(device.lastSeenAt)}</dd></div>
            <div><dt>绑定时间</dt><dd>{formatTime(device.pairedAt)}</dd></div>
          </dl>
          {#if device.status === "active"}
            <div class="device-actions">
              <label>
                <span>当前孩子</span>
                <select
                  value={device.boundStudentId}
                  onchange={(event) => rebind(device, Number(event.currentTarget.value))}
                  disabled={busyId === device.id}
                >
                  {#each students as student (student.id)}
                    <option value={student.id}>{student.name} · {student.grade} 年级</option>
                  {/each}
                </select>
              </label>
              <button class="danger-button" type="button" onclick={() => revoke(device)} disabled={busyId === device.id}>
                吊销设备
              </button>
            </div>
          {/if}
        </article>
      {/each}
    </div>
  {/if}
</section>

<style>
  .parent-page { display: grid; gap: 18px; }
  .page-heading a { color: var(--ink-soft); font-size: 0.82rem; text-decoration: none; }
  .page-heading h1 { margin: 8px 0 4px; font-family: var(--display); font-size: clamp(1.8rem, 4vw, 2.5rem); }
  .page-heading p, .empty, .device-copy p { margin: 0; color: var(--ink-soft); }
  .notice { margin: 0; padding: 11px 14px; border-radius: 12px; }
  .notice.error { color: #8f2d2d; background: #fff0ee; }
  .notice.success { color: #1f6d48; background: #edf9f2; }
  .pair-panel {
    display: grid;
    grid-template-columns: minmax(0, 1.25fr) minmax(260px, 0.75fr);
    gap: 20px;
    padding: 19px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: linear-gradient(135deg, var(--math-pale), var(--card) 55%);
  }
  .kicker { color: var(--math-ink); font-size: 0.74rem; font-weight: 700; letter-spacing: 0.08em; }
  .pair-panel h2, .list-heading h2 { margin: 4px 0 6px; font-size: 1.1rem; }
  .pair-panel p { margin: 0; color: var(--ink-soft); line-height: 1.6; }
  .manual-code { display: grid; align-content: start; gap: 10px; }
  label { display: grid; gap: 6px; color: var(--ink-soft); font-size: 0.78rem; }
  select { min-height: 42px; padding: 0 11px; border: 1px solid var(--line); border-radius: 11px; color: var(--ink); background: #fff; font: inherit; }
  button { min-height: 42px; padding: 0 15px; border-radius: 11px; font: inherit; cursor: pointer; }
  .primary-button { border: 0; color: #fff; background: var(--math); font-weight: 700; }
  .danger-button { border: 1px solid #f1c4c0; color: #9b342d; background: #fff8f7; }
  button:disabled { opacity: 0.55; cursor: wait; }
  .code-result { display: grid; gap: 3px; padding: 11px 13px; border: 1px dashed var(--math); border-radius: 12px; background: #fff; }
  .code-result span { color: var(--math-ink); font-size: 1.35rem; font-weight: 800; letter-spacing: 0.12em; }
  .code-result small { color: var(--ink-soft); }
  .list-heading { display: flex; align-items: baseline; justify-content: space-between; }
  .list-heading span { color: var(--ink-soft); font-size: 0.82rem; }
  .device-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .device-card { display: grid; gap: 14px; padding: 17px; border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--card); }
  .device-card.revoked { opacity: 0.68; }
  .device-top { display: flex; align-items: center; gap: 11px; }
  .device-icon { display: grid; width: 42px; height: 42px; place-items: center; border-radius: 13px; color: var(--math-ink); background: var(--math-pale); font-weight: 800; }
  .device-copy { flex: 1; min-width: 0; }
  .device-copy h3 { margin: 0 0 3px; font-size: 0.98rem; }
  .device-copy p { overflow: hidden; font-size: 0.75rem; text-overflow: ellipsis; white-space: nowrap; }
  .status { padding: 5px 8px; border-radius: 999px; font-size: 0.72rem; font-weight: 700; }
  .status.online { color: #17683f; background: #ddf6e8; }
  .status.offline { color: #735c37; background: #f4eedf; }
  .status.revoked { color: #8d3b35; background: #f8e3e0; }
  dl { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 0; }
  dl div { display: grid; gap: 3px; }
  dt { color: var(--ink-soft); font-size: 0.72rem; }
  dd { margin: 0; font-size: 0.8rem; }
  .device-actions { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 9px; align-items: end; }
  @media (max-width: 820px) {
    .pair-panel, .device-list { grid-template-columns: 1fr; }
  }
  @media (max-width: 520px) {
    .device-actions { grid-template-columns: 1fr; }
  }
</style>
