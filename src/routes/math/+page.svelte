<script lang="ts">
  import { onMount } from "svelte";
  import { api } from "../../lib/api";

  interface HomeSummary {
    date: string;
    tasks: {
      math: {
        due: number;
        total?: number;
        mastered?: number;
      };
    };
  }

  interface DailyFeedback {
    totals: {
      attempts: number;
    };
  }

  let loading = $state(true);
  let loadError = $state("");
  let home = $state<HomeSummary | null>(null);
  let daily = $state<DailyFeedback | null>(null);

  async function load() {
    loading = true;
    loadError = "";
    try {
      const nextHome = await api<HomeSummary>("/home/summary");
      const nextDaily = await api<DailyFeedback>(
        `/feedback/daily?date=${encodeURIComponent(nextHome.date)}`
      ).catch(() => null);
      home = nextHome;
      daily = nextDaily;
    } catch (error) {
      loadError = error instanceof Error ? error.message : "数学数据加载失败。";
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void load();
  });
</script>

<svelte:head>
  <title>数学 · 学习中心</title>
</svelte:head>

<section class="math-page" aria-labelledby="math-title">
  <header class="training-heading">
    <h1 id="math-title">
      <span class="subject-name">数学</span>
      <span class="title-separator" aria-hidden="true">·</span>
      <span>基础学习</span>
    </h1>
  </header>

  {#if loading}
    <div class="state-card" role="status">正在加载数学任务…</div>
  {:else if loadError}
    <div class="state-card">
      <p>{loadError}</p>
      <button class="secondary-button" type="button" onclick={load}>
        重新加载
      </button>
    </div>
  {:else if home}
    <section class="math-overview" aria-label="数学复习概览">
      <div class="metric">
        <strong>{home.tasks.math.due}</strong>
        <span>待复习</span>
      </div>
      <div class="metric">
        <strong>{daily?.totals.attempts || 0}</strong>
        <span>今日已练</span>
      </div>
      <div class="metric">
        <strong>{home.tasks.math.mastered || 0}</strong>
        <span>已掌握</span>
      </div>
    </section>

    <section class="action-card">
      <div class="action-list">
        <a class="math-action primary" href="/practice?kind=math&subject=math">
          <span class="action-copy">
            <strong>开始诊断与练习</strong>
            <small>按知识缺口完成今天的数学任务</small>
          </span>
          <span class="action-arrow" aria-hidden="true">→</span>
        </a>

        <div class="review-entry">
          <a class="math-action review" href="/math/review">
            <span class="action-copy">
              <strong>
                错题复习
                <em class:empty={home.tasks.math.due === 0}>
                  {home.tasks.math.due > 0 ? `${home.tasks.math.due} 道到期` : "今日暂无"}
                </em>
              </strong>
              <small>
                {home.tasks.math.due > 0
                  ? "先完成到期错题，再结束今天的学习"
                  : "入口会一直保留，下一次到期时会自动提示"}
              </small>
            </span>
            <span class="action-arrow" aria-hidden="true">→</span>
          </a>
          {#if home.tasks.math.due === 0}
            <p class="empty-review-note">
              今天没有到期错题。已经答对的题会在下一次计划日期自动回来。
            </p>
          {/if}
        </div>

        <a class="math-action" href="/math/library">
          <span class="action-copy">
            <strong>数学题库</strong>
            <small>查看孩子维护的错题和知识点</small>
          </span>
          <span class="action-arrow" aria-hidden="true">→</span>
        </a>
      </div>
    </section>
  {/if}
</section>

<style>
  .math-page {
    display: flex;
    width: min(100%, 940px);
    height: calc(100dvh - 154px);
    min-height: 470px;
    flex-direction: column;
    gap: 18px;
    overflow: hidden;
    margin: 0 auto;
  }

  .training-heading h1 {
    display: inline-flex;
    align-items: baseline;
    gap: 9px;
    margin: 0;
    font-family: var(--display);
    font-size: clamp(1.9rem, 3.6vw, 2.9rem);
    font-weight: 600;
    letter-spacing: -0.035em;
    line-height: 1.15;
    white-space: nowrap;
  }

  .subject-name,
  .title-separator {
    color: var(--math-ink);
  }

  .subject-name {
    font-weight: 650;
  }

  .math-overview {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
  }

  .metric {
    display: grid;
    min-height: 108px;
    place-items: center;
    align-content: center;
    gap: 4px;
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--math-pale);
  }

  .metric strong {
    color: var(--math-ink);
    font-family: var(--latin);
    font-size: 2rem;
  }

  .metric span {
    color: var(--ink-soft);
    font-size: 0.88rem;
  }

  .action-card,
  .state-card {
    display: grid;
    min-height: 160px;
    place-items: center;
    gap: 10px;
    padding: 20px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--card);
    box-shadow: var(--shadow-md);
  }

  .state-card {
    display: flex;
    flex-direction: column;
  }

  .action-list {
    display: grid;
    width: min(100%, 560px);
    gap: 10px;
  }

  .review-entry {
    display: grid;
    gap: 7px;
  }

  .math-action {
    display: flex;
    min-height: 62px;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 11px 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    color: var(--ink);
    background: var(--card);
    text-decoration: none;
    transition:
      transform 160ms ease,
      border-color 160ms ease,
      box-shadow 160ms ease;
  }

  .math-action:hover {
    border-color: var(--line-strong);
    box-shadow: var(--shadow-sm);
    transform: translateY(-1px);
  }

  .math-action.primary {
    border-color: var(--primary);
    color: var(--primary-ink);
    background: var(--primary);
  }

  .math-action.review {
    border-color: color-mix(in srgb, var(--math) 60%, var(--line));
    background: color-mix(in srgb, var(--math-pale) 52%, var(--card));
  }

  .action-copy {
    display: grid;
    gap: 3px;
  }

  .action-copy strong {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 0.98rem;
    line-height: 1.25;
  }

  .action-copy small {
    color: var(--ink-soft);
    font-size: 0.81rem;
    line-height: 1.4;
  }

  .math-action.primary .action-copy small {
    color: color-mix(in srgb, var(--primary-ink) 78%, transparent);
  }

  .action-copy em {
    padding: 3px 8px;
    border-radius: var(--radius-pill);
    color: var(--math-ink);
    background: var(--math-pale);
    font-size: 0.72rem;
    font-style: normal;
    font-weight: 750;
  }

  .action-copy em.empty {
    color: var(--ink-soft);
    background: var(--card);
  }

  .action-arrow {
    flex: 0 0 auto;
    color: var(--math-ink);
    font-size: 1.15rem;
    line-height: 1;
  }

  .math-action.primary .action-arrow {
    color: var(--primary-ink);
  }

  .empty-review-note {
    margin: 0;
    padding: 8px 11px;
    border-radius: var(--radius-sm);
    color: var(--ink-soft);
    background: var(--paper-deep);
    font-size: 0.78rem;
    line-height: 1.45;
  }

  .state-card p {
    margin: 0;
    color: var(--ink-soft);
  }

  @media (max-width: 620px) {
    .math-page {
      height: calc(100dvh - 174px);
      min-height: 0;
      gap: 12px;
    }

    .training-heading h1 {
      gap: 5px;
      font-size: 1.65rem;
    }

    .metric {
      min-height: 88px;
      padding: 8px;
    }

    .metric strong {
      font-size: 1.55rem;
    }

    .action-card {
      padding: 14px;
    }

    .math-action {
      min-height: 58px;
      padding: 10px 13px;
    }
  }
</style>
