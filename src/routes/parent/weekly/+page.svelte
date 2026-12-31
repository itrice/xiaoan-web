<script lang="ts">
  import { onMount } from "svelte";
  import {
    getLearningWeeklyReport,
    type LegacyReportType,
    type LearningWeeklyReport
  } from "../../../lib/learning-api";
  import LegacyReportHistoryDialog from "../../../lib/components/LegacyReportHistoryDialog.svelte";

  function todayKey() {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date());
    const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${value.year}-${value.month}-${value.day}`;
  }

  function dayLabel(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      month: "numeric",
      day: "numeric"
    }).format(date);
  }

  const stageLabels: Record<string, string> = {
    NOT_STARTED: "待诊断",
    GUIDED: "补给中",
    INDEPENDENT: "可独立完成",
    TRANSFER: "可迁移变式",
    RETAINED: "已稳定保持"
  };

  let selectedEnd = $state(todayKey());
  let report = $state<LearningWeeklyReport | null>(null);
  let loading = $state(true);
  let errorMessage = $state("");
  let historyOpen = $state(false);
  let historyTarget = $state<{
    reportType: LegacyReportType;
    periodKey: string;
  } | null>(null);

  function openLegacyReport(item: { reportType: string; periodKey: string }) {
    const reportType: LegacyReportType | null =
      item.reportType === "weekly"
        ? "weekly"
        : item.reportType === "daily"
          ? "daily"
          : null;
    if (!reportType) return;
    historyTarget = {
      reportType,
      periodKey: item.periodKey
    };
    historyOpen = true;
  }

  function closeLegacyReport() {
    historyOpen = false;
    historyTarget = null;
  }

  async function load() {
    if (!selectedEnd) return;
    loading = true;
    errorMessage = "";
    try {
      const end = new Date(`${selectedEnd}T23:59:59+08:00`).toISOString();
      report = await getLearningWeeklyReport(end);
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "周报加载失败";
      report = null;
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void load();
  });
</script>

<svelte:head>
  <title>学习周报 · 小安</title>
</svelte:head>

<section class="parent-page" aria-labelledby="weekly-title">
  <header class="page-heading">
    <div>
      <a href="/parent">← 家长中心</a>
      <h1 id="weekly-title">学习周报</h1>
      <p>只根据真实学习证据总结，不用作答次数代替掌握程度。</p>
    </div>
    <form class="date-form" onsubmit={(event) => { event.preventDefault(); void load(); }}>
      <label>
        <span>周报截止日</span>
        <input type="date" bind:value={selectedEnd} />
      </label>
      <button class="primary-button" type="submit" disabled={loading}>生成周报</button>
    </form>
  </header>

  {#if errorMessage}
    <p class="notice error" role="alert">{errorMessage}</p>
  {:else if loading}
    <p class="empty">正在汇总本周学习证据…</p>
  {:else if report}
    <section class="hero-card">
      <div>
        <span class="kicker">{report.student.name} · {dayLabel(report.period.from)}—{dayLabel(report.period.to)}</span>
        <h2>{report.encouragement}</h2>
        <p>{report.parentAction}</p>
      </div>
      <div class="week-count">
        <strong>{report.totals.attempts}</strong>
        <span>真实作答</span>
      </div>
    </section>

    {#if report.hasData}
      <section class="metrics" aria-label="本周学习数据">
        <article><span>独立答对</span><strong>{report.totals.independentCorrect}</strong></article>
        <article><span>全部答对</span><strong>{report.totals.correct}</strong></article>
        <article><span>使用提示</span><strong>{report.totals.hints}</strong></article>
        <article><span>进入变式/保持</span><strong>{report.totals.toTransferOrRetained}</strong></article>
      </section>

      <div class="report-grid">
        <section class="panel">
          <h2>本周稳定知识点</h2>
          {#if report.stableKnowledgePoints.length === 0}
            <p class="empty">本周还没有达到“变式”或“延迟保持”的知识点。继续完成诊断和独立练习，不急着下结论。</p>
          {:else}
            <ul class="stable-list">
              {#each report.stableKnowledgePoints as point}
                <li>
                  <strong>{point.knowledgePoint}</strong>
                  <span>{point.independentCorrect} 次独立答对 · 当前 {stageLabels[point.lastStage] || point.lastStage}</span>
                </li>
              {/each}
            </ul>
          {/if}
        </section>

        <section class="panel focus-panel">
          <h2>本周优先关注</h2>
          {#if report.focusKnowledgePoint}
            <strong>{report.focusKnowledgePoint.knowledgePoint}</strong>
            <p>{report.focusKnowledgePoint.reason}</p>
            <p>家长行动：{report.parentAction}</p>
          {:else}
            <p class="empty">本周没有显露出新的薄弱点。保持正常复习节奏即可。</p>
          {/if}
        </section>
      </div>

      <section class="panel">
        <h2>本周知识点明细</h2>
        <div class="point-table">
          {#each report.knowledgePoints as point}
            <article>
              <div>
                <strong>{point.knowledgePoint}</strong>
                <span>{stageLabels[point.lastStage] || point.lastStage}{point.stable ? " · 已稳定" : ""}</span>
              </div>
              <dl>
                <div><dt>作答</dt><dd>{point.attempts}</dd></div>
                <div><dt>独立正确</dt><dd>{point.independentCorrect}</dd></div>
                <div><dt>提示</dt><dd>{point.hints}</dd></div>
              </dl>
            </article>
          {/each}
        </div>
      </section>

      {#if report.limitations.length}
        <section class="limitations" role="note">
          <strong>数据边界</strong>
          {#each report.limitations as limitation}<p>{limitation}</p>{/each}
        </section>
      {/if}
    {:else}
      {#if report.legacy?.hasData}
        <section class="empty-card legacy-weekly">
          <h2>这一周还没有 learning v2 学习记录</h2>
          <p>
            旧系统保留了 {report.legacy.count} 份历史日报/周报，最近一份是
            {report.legacy.items[0]?.periodKey}。旧报告按当时教材保留，不会折算为新版周报。
          </p>
          <div class="legacy-report-list">
            {#each report.legacy.items.slice(0, 8) as item}
              <button
                type="button"
                aria-haspopup="dialog"
                onclick={() => openLegacyReport(item)}
              >
                <span>{item.reportType === "weekly" ? "周报" : "日报"} · {item.periodKey}</span>
                <small>查看快照 →</small>
              </button>
            {/each}
          </div>
          <a class="primary-button" href="/practice?kind=math&subject=math">开始数学诊断</a>
        </section>
      {:else}
        <section class="empty-card">
          <h2>这一周还没有 learning v2 学习记录</h2>
          <p>先完成一次数学诊断，周报就会开始积累真实的掌握证据。</p>
          <a class="primary-button" href="/practice?kind=math&subject=math">开始数学诊断</a>
        </section>
      {/if}
    {/if}
  {/if}
</section>

<LegacyReportHistoryDialog
  open={historyOpen}
  initialReport={historyTarget}
  onClose={closeLegacyReport}
/>

<style>
  .parent-page { display: grid; gap: 18px; }
  .page-heading { display: flex; align-items: end; justify-content: space-between; gap: 18px; }
  .page-heading a { color: var(--ink-soft); font-size: 0.82rem; text-decoration: none; }
  .page-heading h1 { margin: 8px 0 4px; font-family: var(--display); font-size: clamp(1.8rem, 4vw, 2.5rem); }
  .page-heading p, .empty { margin: 0; color: var(--ink-soft); }
  .date-form { display: flex; align-items: end; gap: 9px; }
  label { display: grid; gap: 5px; color: var(--ink-soft); font-size: 0.75rem; }
  input { min-height: 40px; padding: 0 10px; border: 1px solid var(--line); border-radius: 10px; background: #fff; font: inherit; }
  button { min-height: 40px; padding: 0 14px; border-radius: 10px; font: inherit; cursor: pointer; }
  .primary-button { display: inline-flex; align-items: center; border: 0; color: #fff; background: var(--math); font-weight: 700; text-decoration: none; }
  button:disabled { opacity: 0.55; cursor: wait; }
  .notice { margin: 0; padding: 11px 14px; border-radius: 12px; }
  .notice.error { color: #8f2d2d; background: #fff0ee; }
  .hero-card { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 22px; border: 1px solid color-mix(in srgb, var(--math) 34%, var(--line)); border-radius: var(--radius-lg); background: linear-gradient(135deg, var(--math-pale), #fffdf9); }
  .kicker { color: var(--math-ink); font-size: 0.75rem; font-weight: 700; letter-spacing: 0.06em; }
  .hero-card h2 { margin: 7px 0; font-size: clamp(1.15rem, 2vw, 1.45rem); line-height: 1.45; }
  .hero-card p { margin: 0; color: var(--ink-soft); line-height: 1.6; }
  .week-count { display: grid; flex: none; justify-items: center; padding: 13px 18px; border-radius: 16px; background: #fff; }
  .week-count strong { color: var(--math-ink); font-size: 2rem; }
  .week-count span { color: var(--ink-soft); font-size: 0.73rem; }
  .metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
  .metrics article { display: grid; gap: 4px; padding: 14px; border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--card); }
  .metrics span { color: var(--ink-soft); font-size: 0.75rem; }
  .metrics strong { font-size: 1.5rem; }
  .report-grid { display: grid; grid-template-columns: 1.2fr 0.8fr; gap: 13px; }
  .panel { padding: 18px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--card); }
  .panel h2 { margin: 0 0 12px; font-size: 1.05rem; }
  .stable-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
  .stable-list li { display: grid; gap: 3px; padding: 10px 12px; border-left: 3px solid #57ad7f; background: #eff9f3; }
  .stable-list span { color: var(--ink-soft); font-size: 0.77rem; }
  .focus-panel { background: #fffaf1; }
  .focus-panel > strong { display: block; margin-bottom: 6px; color: var(--math-ink); font-size: 1.1rem; }
  .focus-panel p { margin: 5px 0; color: var(--ink-soft); line-height: 1.55; }
  .point-table { display: grid; gap: 8px; }
  .point-table article { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 11px 13px; border: 1px solid var(--line); border-radius: 11px; }
  .point-table article div:first-child { display: grid; gap: 3px; }
  .point-table span { color: var(--ink-soft); font-size: 0.74rem; }
  .point-table dl { display: flex; gap: 16px; margin: 0; }
  .point-table dl div { display: grid; justify-items: end; gap: 2px; }
  dt { color: var(--ink-soft); font-size: 0.68rem; }
  dd { margin: 0; font-weight: 700; }
  .limitations { padding: 13px 15px; border-radius: 12px; color: #775013; background: #fff5dd; font-size: 0.8rem; }
  .limitations p { margin: 4px 0 0; }
  .empty-card { display: grid; justify-items: center; gap: 10px; padding: 32px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--card); text-align: center; }
  .empty-card h2, .empty-card p { margin: 0; }
  .legacy-weekly { background: #fffaf1; border-color: #e4d4b8; }
  .legacy-report-list { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  .legacy-report-list button { display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border: 1px solid #eadcc5; border-radius: 999px; color: #775013; background: #fff; cursor: pointer; font: inherit; font-size: 0.76rem; }
  .legacy-report-list button:hover { border-color: #d7b777; background: #fffdf8; }
  .legacy-report-list small { color: #9a5c16; font-size: 0.65rem; font-weight: 800; }
  @media (max-width: 780px) {
    .page-heading { align-items: flex-start; flex-direction: column; }
    .metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .report-grid { grid-template-columns: 1fr; }
  }
  @media (max-width: 560px) {
    .hero-card, .point-table article { align-items: flex-start; flex-direction: column; }
    .date-form { width: 100%; flex-wrap: wrap; }
    .point-table dl { width: 100%; justify-content: space-between; }
  }
</style>
