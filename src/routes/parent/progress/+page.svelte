<script lang="ts">
  import { onMount } from "svelte";
  import {
    getLearningProgress,
    type LearningProgress
  } from "../../../lib/learning-api";
  import LegacyReportHistoryDialog from "../../../lib/components/LegacyReportHistoryDialog.svelte";

  let progress = $state<LearningProgress | null>(null);
  let legacy = $derived(progress?.legacy ?? null);
  let loading = $state(true);
  let errorMessage = $state("");
  let reportHistoryOpen = $state(false);

  const stageLabels: Record<string, string> = {
    NOT_STARTED: "待诊断",
    GUIDED: "需要修补",
    INDEPENDENT: "可独立完成",
    TRANSFER: "可迁移变式",
    RETAINED: "延迟保持",
    practice: "练习"
  };

  function formatTime(value: string | null) {
    if (!value) return "尚未安排";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "时间无效";
    return new Intl.DateTimeFormat("zh-CN", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(date);
  }

  function formatDay(value: string | null) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return new Intl.DateTimeFormat("zh-CN", {
      year: "numeric",
      month: "numeric",
      day: "numeric"
    }).format(date);
  }

  async function load() {
    loading = true;
    errorMessage = "";
    try {
      progress = await getLearningProgress();
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "学习进度加载失败";
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void load();
  });

  function closeReportHistory(): void {
    reportHistoryOpen = false;
  }
</script>

<svelte:head>
  <title>学习进度 · 小安</title>
</svelte:head>

<section class="parent-page" aria-labelledby="progress-title">
  <header class="page-heading">
    <div>
      <a href="/parent">← 家长中心</a>
      <h1 id="progress-title">学习进度</h1>
      <p>{progress?.student.name || "当前孩子"} · {progress?.student.grade || "—"} 年级</p>
    </div>
    <button class="ghost-button" type="button" onclick={load} disabled={loading}>刷新</button>
  </header>

  {#if errorMessage}
    <p class="notice error" role="alert">{errorMessage}</p>
  {:else if loading}
    <p class="empty">正在汇总掌握证据…</p>
  {:else if progress}
    <section class="summary-grid" aria-label="学习进度摘要">
      <article><span>追踪知识点</span><strong>{progress.summary.tracked}</strong></article>
      <article><span>需要修补</span><strong>{progress.summary.learning}</strong></article>
      <article><span>可独立完成</span><strong>{progress.summary.independent}</strong></article>
      <article><span>稳定掌握</span><strong>{progress.summary.mastered}</strong></article>
      <article class:attention={progress.summary.due > 0}><span>到期复习</span><strong>{progress.summary.due}</strong></article>
    </section>

    {#if legacy && legacy.hasData}
      <section class="legacy-panel" aria-labelledby="legacy-progress-title">
        <div class="legacy-heading">
          <div>
            <span class="kicker">旧版学习记录（已迁移）</span>
            <h2 id="legacy-progress-title">旧系统留下的数学学习记录</h2>
            <p>
              {legacy.note}
              {#if legacy.range.from} · 学习时间：{formatDay(legacy.range.from)}—{formatDay(legacy.range.to)}{/if}
            </p>
          </div>
          {#if progress.summary.tracked === 0}
            <span class="legacy-badge">新版掌握证据待生成</span>
          {/if}
        </div>
        <div class="legacy-summary">
          <article><span>旧错题</span><strong>{legacy.totals.mistakes}</strong></article>
          <article><span>历史作答</span><strong>{legacy.totals.attempts}</strong></article>
          <article><span>旧版已标记掌握错题</span><strong>{legacy.totals.masteredMistakes}</strong></article>
          <article><span>覆盖知识点</span><strong>{legacy.totals.knowledgePoints}</strong></article>
          <button
            class="legacy-summary-card legacy-report-card"
            type="button"
            aria-haspopup="dialog"
            onclick={() => (reportHistoryOpen = true)}
          >
            <span>历史报告</span>
            <strong>{legacy.totals.reports}</strong>
            <em>查看全部详情 →</em>
          </button>
        </div>
        {#if legacy.knowledgePoints.length > 0}
          <div class="legacy-list">
            {#each legacy.knowledgePoints as point (point.knowledgePoint)}
              <article class="legacy-row">
                <div>
                  <strong>{point.knowledgePoint}</strong>
                  <small>数学 · 最近学习 {formatDay(point.lastStudiedAt)}</small>
                </div>
                <dl>
                  <div><dt>错题</dt><dd>{point.mistakeCount}</dd></div>
                  <div><dt>作答</dt><dd>{point.attemptCount}</dd></div>
                  <div><dt>旧标记掌握</dt><dd>{point.masteredMistakes}</dd></div>
                </dl>
              </article>
            {/each}
          </div>
        {/if}
      </section>
    {/if}

    {#if progress.recommendedFocus}
      <section class="focus-card">
        <span class="kicker">系统建议当前先补</span>
        <h2>{progress.recommendedFocus.knowledgePoint}</h2>
        <p>{progress.recommendedFocus.reason}</p>
        <a class="primary-button" href="/practice?kind=math&subject=math">开始数学诊断</a>
      </section>
    {/if}

    <div class="columns">
      <section class="panel">
        <h2>知识点掌握</h2>
        {#if progress.knowledgePoints.length === 0}
          <p class="empty">
            {#if legacy?.hasData}
              新版 learning v2 掌握证据还没有生成；旧版错题和作答记录已在上方保留。
            {:else}
              完成第一次诊断后，这里会出现真实掌握证据。
            {/if}
          </p>
        {:else}
          <div class="point-list">
            {#each progress.knowledgePoints as point (point.trackKey)}
              <article class="point-row">
                <div>
                  <div class="point-heading">
                    <strong>{point.knowledgePoint}</strong>
                    <span class={`stage stage-${point.stage.toLowerCase()}`}>
                      {stageLabels[point.stage] || point.stage}
                    </span>
                  </div>
                  {#if point.question}<p>{point.question}</p>{/if}
                  <small>
                    {point.subject === "math" ? "数学" : point.subject === "english" ? "英语" : "语文"}
                    · 复习 {point.reviewCount} 次
                    {#if point.consecutiveTrustedCorrect > 0}
                      · 连续可信答对 {point.consecutiveTrustedCorrect} 次
                    {/if}
                  </small>
                </div>
                <div class="next-review">
                  <span>下次复习</span>
                  <strong>{formatTime(point.nextReviewAt)}</strong>
                  {#if point.due}<i>已到期</i>{/if}
                </div>
              </article>
            {/each}
          </div>
        {/if}
      </section>

      <section class="panel">
        <h2>复习安排</h2>
        {#if progress.reviewPlan.length === 0}
          <p class="empty">还没有复习计划。</p>
        {:else}
          <ol class="review-list">
            {#each progress.reviewPlan as item (item.trackKey)}
              <li>
                <span>{item.knowledgePoint}</span>
                <strong>{formatTime(item.nextReviewAt)}</strong>
                <small>{stageLabels[item.stage] || item.stage}{#if item.intervalDays} · 间隔 {item.intervalDays} 天{/if}</small>
              </li>
            {/each}
          </ol>
        {/if}
        <a class="text-link" href="/parent/weekly">查看本周周报 →</a>
      </section>
    </div>
  {/if}
</section>

<LegacyReportHistoryDialog
  open={reportHistoryOpen}
  initialReport={null}
  onClose={closeReportHistory}
/>

<style>
  .parent-page { display: grid; gap: 18px; }
  .page-heading { display: flex; align-items: end; justify-content: space-between; gap: 16px; }
  .page-heading a { color: var(--ink-soft); font-size: 0.82rem; text-decoration: none; }
  .page-heading h1 { margin: 8px 0 4px; font-family: var(--display); font-size: clamp(1.8rem, 4vw, 2.5rem); }
  .page-heading p, .empty { margin: 0; color: var(--ink-soft); }
  .ghost-button { min-height: 38px; padding: 0 13px; border: 1px solid var(--line); border-radius: 10px; background: #fff; font: inherit; cursor: pointer; }
  .notice { margin: 0; padding: 11px 14px; border-radius: 12px; }
  .notice.error { color: #8f2d2d; background: #fff0ee; }
  .legacy-panel { display: grid; gap: 14px; padding: 18px; border: 1px solid #e4d4b8; border-radius: var(--radius-lg); background: #fffaf1; }
  .legacy-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
  .legacy-heading h2 { margin: 6px 0; font-size: 1.25rem; }
  .legacy-heading p { margin: 0; color: var(--ink-soft); font-size: 0.82rem; line-height: 1.55; }
  .legacy-badge { flex: none; padding: 5px 9px; border-radius: 999px; color: #775013; background: #ffe9bd; font-size: 0.7rem; font-weight: 700; }
  .legacy-summary { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 9px; }
  .legacy-summary article, .legacy-summary-card { display: grid; gap: 4px; padding: 11px; border: 1px solid #eadcc5; border-radius: 11px; color: inherit; background: #fff; font: inherit; text-align: left; }
  .legacy-summary-card { cursor: pointer; }
  .legacy-summary-card:hover { border-color: #d7b777; background: #fffdf8; }
  .legacy-summary-card:focus-visible { outline: 3px solid rgba(180, 101, 28, 0.25); outline-offset: 2px; }
  .legacy-report-card { border-color: #e2bd78; background: #fff7e7; }
  .legacy-report-card em { color: #9a5c16; font-size: 0.68rem; font-style: normal; font-weight: 800; }
  .legacy-summary span { color: var(--ink-soft); font-size: 0.72rem; }
  .legacy-summary strong { color: #7a4815; font-size: 1.35rem; }
  .legacy-list { display: grid; gap: 8px; }
  .legacy-row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 11px 13px; border: 1px solid #eadcc5; border-radius: 11px; background: #fff; }
  .legacy-row > div:first-child { display: grid; gap: 3px; }
  .legacy-row small { color: var(--ink-soft); font-size: 0.72rem; }
  .legacy-row dl { display: flex; gap: 16px; margin: 0; }
  .legacy-row dl div { display: grid; justify-items: end; gap: 2px; }
  .legacy-row dt { color: var(--ink-soft); font-size: 0.68rem; }
  .legacy-row dd { margin: 0; font-weight: 700; }
  .summary-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; }
  .summary-grid article { display: grid; gap: 5px; padding: 14px; border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--card); }
  .summary-grid span { color: var(--ink-soft); font-size: 0.75rem; }
  .summary-grid strong { color: var(--math-ink); font-size: 1.55rem; }
  .summary-grid .attention { border-color: var(--math); background: var(--math-pale); }
  .focus-card { display: grid; justify-items: start; gap: 6px; padding: 19px; border: 1px solid color-mix(in srgb, var(--math) 35%, var(--line)); border-radius: var(--radius-lg); background: linear-gradient(135deg, var(--math-pale), #fffdf9); }
  .kicker { color: var(--math-ink); font-size: 0.74rem; font-weight: 700; letter-spacing: 0.08em; }
  .focus-card h2 { margin: 0; font-size: 1.35rem; }
  .focus-card p { margin: 0 0 8px; color: var(--ink-soft); }
  .primary-button { display: inline-flex; min-height: 40px; align-items: center; padding: 0 15px; border-radius: 11px; color: #fff; background: var(--math); font-weight: 700; text-decoration: none; }
  .columns { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(280px, 0.55fr); gap: 14px; align-items: start; }
  .panel { padding: 17px; border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--card); }
  .panel h2 { margin: 0 0 12px; font-size: 1.05rem; }
  .point-list, .review-list { display: grid; gap: 9px; margin: 0; padding: 0; list-style: none; }
  .point-row { display: flex; justify-content: space-between; gap: 14px; padding: 12px; border: 1px solid var(--line); border-radius: 12px; background: #fff; }
  .point-heading { display: flex; align-items: center; gap: 8px; }
  .point-row p { margin: 5px 0; color: var(--ink-soft); font-size: 0.82rem; }
  .point-row small, .next-review span, .next-review strong, .review-list small { color: var(--ink-soft); font-size: 0.72rem; }
  .stage { padding: 4px 7px; border-radius: 999px; color: var(--ink-soft); background: #f3f1eb; font-size: 0.68rem; font-weight: 700; }
  .stage-guided { color: #92521d; background: #fff0d9; }
  .stage-independent, .stage-transfer { color: #17683f; background: #ddf6e8; }
  .stage-retained { color: #17537b; background: #dceffb; }
  .next-review { display: grid; flex: none; justify-items: end; align-content: center; gap: 3px; text-align: right; }
  .next-review strong { color: var(--ink); }
  .next-review i { color: #a44532; font-size: 0.7rem; font-style: normal; font-weight: 700; }
  .review-list li { display: grid; gap: 3px; padding: 10px; border-left: 3px solid var(--math); background: var(--math-pale); }
  .review-list strong { font-size: 0.82rem; }
  .text-link { display: inline-block; margin-top: 13px; color: var(--math-ink); font-size: 0.8rem; font-weight: 700; }
  @media (max-width: 850px) {
    .summary-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .legacy-summary { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .columns { grid-template-columns: 1fr; }
  }
  @media (max-width: 520px) {
    .summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .legacy-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .legacy-heading, .legacy-row { align-items: flex-start; flex-direction: column; }
    .legacy-row dl { width: 100%; justify-content: space-between; }
    .point-row { flex-direction: column; }
    .next-review { justify-items: start; text-align: left; }
  }
</style>
