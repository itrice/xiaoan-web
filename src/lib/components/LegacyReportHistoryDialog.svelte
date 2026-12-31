<script lang="ts">
  import { untrack } from "svelte";
  import type { ApiError } from "../api";
  import {
    getLegacyReportDetail,
    getLegacyReportHistory,
    type LegacyReport,
    type LegacyReportDetail,
    type LegacyReportListItem,
    type LegacyReportType
  } from "../learning-api";
  import {
    formatDateTime,
    legacyMasteryStatusLabel,
    legacyOutcomeLabel,
    legacyPeriodLabel,
    legacyRateLabel,
    legacyReportTypeLabel
  } from "../parent-learning-records";

  interface ReportSelection {
    reportType: LegacyReportType;
    periodKey: string;
  }

  let {
    open = false,
    initialReport = null,
    onClose
  }: {
    open?: boolean;
    initialReport?: ReportSelection | null;
    onClose?: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement>();
  let reports = $state<LegacyReportListItem[]>([]);
  let listLoading = $state(false);
  let listLoaded = $state(false);
  let listError = $state("");
  let selected = $state<ReportSelection | null>(null);
  let detail = $state<LegacyReportDetail | null>(null);
  let detailLoading = $state(false);
  let detailError = $state("");
  let reportFilter = $state<"all" | LegacyReportType>("all");

  let listRequest = 0;
  let detailRequest = 0;
  let listController: AbortController | null = null;
  let detailController: AbortController | null = null;

  let filteredReports = $derived(
    reportFilter === "all"
      ? reports
      : reports.filter((item) => item.reportType === reportFilter)
  );
  let report = $derived(detail?.report ?? null);
  let selectedKey = $derived(
    selected ? `${selected.reportType}:${selected.periodKey}` : ""
  );

  function isAbortError(error: unknown): boolean {
    return (
      error instanceof DOMException
        ? error.name === "AbortError"
        : error instanceof Error && error.name === "AbortError"
    );
  }

  function readableError(error: unknown, fallback: string): string {
    const status = (error as ApiError)?.status;
    if (status === 403) return "当前账号不能查看历史报告。";
    if (status === 404) return "没有找到这份历史报告。";
    if (status === 503) return "历史报告服务暂不可用，请稍后重试。";
    return error instanceof Error && error.message
      ? error.message
      : fallback;
  }

  function abortListRequest(): void {
    listController?.abort();
    listController = null;
    listRequest += 1;
  }

  function abortDetailRequest(): void {
    detailController?.abort();
    detailController = null;
    detailRequest += 1;
  }

  function cancelRequests(): void {
    abortListRequest();
    abortDetailRequest();
    listLoading = false;
    detailLoading = false;
  }

  function resetAll(): void {
    cancelRequests();
    reports = [];
    listLoaded = false;
    listError = "";
    selected = null;
    detail = null;
    detailError = "";
    reportFilter = "all";
  }

  async function loadList(): Promise<void> {
    abortListRequest();
    const request = listRequest;
    const controller = new AbortController();
    listController = controller;
    listLoading = true;
    listError = "";
    try {
      const response = await getLegacyReportHistory(controller.signal);
      if (request !== listRequest || !open) return;
      reports = response.reports;
      listLoaded = true;
    } catch (error) {
      if (isAbortError(error) || request !== listRequest || !open) return;
      listError = readableError(error, "历史报告加载失败，请重试。");
    } finally {
      if (request === listRequest) {
        listLoading = false;
        if (listController === controller) listController = null;
      }
    }
  }

  function showList(): void {
    abortDetailRequest();
    selected = null;
    detail = null;
    detailError = "";
    detailLoading = false;
    if (!listLoaded && !listLoading) void loadList();
  }

  async function loadDetail(selection: ReportSelection): Promise<void> {
    abortDetailRequest();
    const request = detailRequest;
    const controller = new AbortController();
    detailController = controller;
    detailLoading = true;
    detailError = "";
    detail = null;
    try {
      const response = await getLegacyReportDetail(
        selection.reportType,
        selection.periodKey,
        controller.signal
      );
      if (
        request !== detailRequest ||
        !open ||
        selectedKey !==
          `${selection.reportType}:${selection.periodKey}`
      ) {
        return;
      }
      detail = response;
    } catch (error) {
      if (isAbortError(error) || request !== detailRequest || !open) return;
      detailError = readableError(error, "历史报告详情加载失败，请重试。");
    } finally {
      if (request === detailRequest) {
        detailLoading = false;
        if (detailController === controller) detailController = null;
      }
    }
  }

  function showDetail(selection: ReportSelection): void {
    selected = {
      reportType: selection.reportType,
      periodKey: selection.periodKey
    };
    void loadDetail(selected);
  }

  function retryList(): void {
    if (!listLoading) void loadList();
  }

  function retryDetail(): void {
    if (selected && !detailLoading) void loadDetail(selected);
  }

  function closeDialog(): void {
    if (dialog?.open) dialog.close();
  }

  function handleNativeClose(): void {
    const shouldNotify = open;
    untrack(() => resetAll());
    if (shouldNotify) onClose?.();
  }

  function textbookScopeLabel(item: LegacyReportListItem): string {
    return item.textbookLabel || "按当时教材";
  }

  function knowledgePointTeachingLabel(
    point: NonNullable<LegacyReport["knowledgePoints"]>[number]
  ): string {
    const parts = [
      point.unitTitle || point.unit || "",
      point.teachingUnitNo ? `第 ${point.teachingUnitNo} 单元` : ""
    ].filter(Boolean);
    return parts.join(" · ");
  }

  $effect(() => {
    const isOpen = open;
    const target = initialReport;
    const element = dialog;
    if (!element) return;

    untrack(() => {
      if (isOpen) {
        if (!element.open) element.showModal();
        if (target?.reportType && target.periodKey) {
          showDetail(target);
          if (!listLoaded && !listLoading) void loadList();
        } else {
          showList();
        }
      } else if (element.open) {
        element.close();
      }
    });

    return () => {
      untrack(() => cancelRequests());
    };
  });
</script>

<dialog
  bind:this={dialog}
  class="report-dialog"
  aria-labelledby="legacy-report-dialog-title"
  onclose={handleNativeClose}
>
  <div class="dialog-shell" class:has-detail={Boolean(selected)}>
    <header class="dialog-heading">
      <div>
        <span class="kicker">旧版学习记录 · 只读快照</span>
        <h2 id="legacy-report-dialog-title">历史报告</h2>
      </div>
      <button
        class="close-button"
        type="button"
        aria-label="关闭历史报告"
        onclick={closeDialog}
      >
        ×
      </button>
    </header>

    <div class="dialog-body">
      <aside class="list-pane" aria-label="历史报告列表">
        <div class="filter-row" role="group" aria-label="筛选报告类型">
          <button
            type="button"
            class:active={reportFilter === "all"}
            aria-pressed={reportFilter === "all"}
            onclick={() => (reportFilter = "all")}
          >
            全部
          </button>
          <button
            type="button"
            class:active={reportFilter === "daily"}
            aria-pressed={reportFilter === "daily"}
            onclick={() => (reportFilter = "daily")}
          >
            日报
          </button>
          <button
            type="button"
            class:active={reportFilter === "weekly"}
            aria-pressed={reportFilter === "weekly"}
            onclick={() => (reportFilter = "weekly")}
          >
            周报
          </button>
        </div>

        {#if listLoading}
          <div class="list-state" aria-live="polite">
            <span class="state-dot" aria-hidden="true"></span>
            <p>正在读取已保存的历史报告…</p>
          </div>
        {:else if listError}
          <div class="list-state is-error" role="alert">
            <strong>历史报告加载失败</strong>
            <p>{listError}</p>
            <button class="secondary-button" type="button" onclick={retryList}>
              重试
            </button>
          </div>
        {:else if listLoaded && reports.length === 0}
          <div class="list-state">
            <strong>还没有历史报告</strong>
            <p>旧版系统保存过的日报和周报会出现在这里。</p>
          </div>
        {:else if filteredReports.length === 0}
          <div class="list-state">
            <p>这个类型下没有历史报告。</p>
          </div>
        {:else}
          <div class="report-list">
            {#each filteredReports as item}
              {@const key = `${item.reportType}:${item.periodKey}`}
              <button
                type="button"
                class="report-row"
                class:selected={selectedKey === key}
                aria-current={selectedKey === key ? "true" : undefined}
                onclick={() => showDetail(item)}
              >
                <span class="row-title">
                  <strong>{legacyReportTypeLabel(item.reportType)} · {item.periodKey}</strong>
                  <em>只读</em>
                </span>
                <span class="row-meta">{textbookScopeLabel(item)}</span>
                <span class="row-foot">
                  <span>
                    {item.snapshotStatus === "available"
                      ? "快照可用"
                      : "快照缺失"}
                  </span>
                  <span aria-hidden="true">查看 →</span>
                </span>
              </button>
            {/each}
          </div>
        {/if}
      </aside>

      <section class="detail-pane" aria-live="polite">
        {#if !selected}
          <div class="detail-placeholder">
            <span class="placeholder-mark" aria-hidden="true">史</span>
            <strong>选择一份历史报告</strong>
            <p>这里只读取当时保存的快照，不会用当前题库或复习队列重算。</p>
          </div>
        {:else if detailLoading}
          <div class="detail-loading">
            <div class="skeleton wide"></div>
            <div class="skeleton"></div>
            <div class="skeleton short"></div>
            <p>正在读取报告快照…</p>
          </div>
        {:else if detailError}
          <div class="detail-error" role="alert">
            <button class="back-link" type="button" onclick={showList}>
              ← 历史报告列表
            </button>
            <strong>详情加载失败</strong>
            <p>{detailError}</p>
            <button class="secondary-button" type="button" onclick={retryDetail}>
              重试
            </button>
          </div>
        {:else if report}
          <div class="detail-scroll">
            <button class="back-link" type="button" onclick={showList}>
              ← 历史报告列表
            </button>

            <header class="detail-heading">
              <div>
                <span class="detail-kicker">
                  {legacyReportTypeLabel(report.reportType)} · {report.periodKey}
                </span>
                <h3>
                  {legacyReportTypeLabel(report.reportType)} · {report.periodKey}
                </h3>
                <p>保存于 {formatDateTime(report.createdAt, "Asia/Shanghai")}</p>
              </div>
              <span class="readonly-badge">只读快照</span>
            </header>

            {#if report.snapshotStatus === "unavailable"}
              <section class="unavailable-card" role="note">
                <strong>该历史报告快照暂不可用</strong>
                <p>
                  原始快照缺失或载荷无法读取。页面不会使用当前题库、词书、待复习队列或新版掌握表补算。
                </p>
              </section>
              <dl class="metadata-grid">
                <div>
                  <dt>报告归属</dt>
                  <dd>{report.periodKey}</dd>
                </div>
                <div>
                  <dt>当时教材</dt>
                  <dd>{report.textbookScope.label || "按当时教材"}</dd>
                </div>
                <div>
                  <dt>快照状态</dt>
                  <dd>暂不可用</dd>
                </div>
              </dl>
            {:else}
              <section class="scope-card">
                <div>
                  <span>当时教材范围</span>
                  <strong>{report.textbookScope.label || "按当时教材"}</strong>
                </div>
                <p>
                  {[report.textbookScope.grade ? `${report.textbookScope.grade} 年级` : "", report.textbookScope.semester, report.textbookScope.note]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {#if report.period}
                  <small>覆盖时间：{legacyPeriodLabel(report.periodKey, report.period)}</small>
                {/if}
              </section>

              {#if report.hasData === false}
                <section class="no-data-card" role="note">
                  <strong>这份报告保存时没有可用学习数据</strong>
                  <p>没有数据不代表孩子没有学习，只表示该快照当时的可用证据不足。</p>
                </section>
              {/if}

              {#if report.summary && (report.summary.headline || report.summary.sentences.length > 0 || report.summary.nextStep)}
                <section class="report-section summary-section">
                  <span class="section-label">报告摘要</span>
                  {#if report.summary.headline}
                    <h4>{report.summary.headline}</h4>
                  {/if}
                  {#each report.summary.sentences as sentence}
                    <p>{sentence}</p>
                  {/each}
                  {#if report.summary.nextStep}
                    <p class="next-step">
                      <strong>当时建议：</strong>{report.summary.nextStep}
                    </p>
                  {/if}
                </section>
              {/if}

              {#if report.totals}
                {@const totals = report.totals}
                <section class="report-section">
                  <span class="section-label">总量</span>
                  <dl class="metric-grid">
                    <div>
                      <dt>错题</dt>
                      <dd>{totals.mistakes}</dd>
                      <small>仍活跃 {totals.activeMistakes}</small>
                    </div>
                    <div>
                      <dt>作答</dt>
                      <dd>{totals.attempts}</dd>
                      <small>正确 {totals.correctAttempts}</small>
                    </div>
                    <div>
                      <dt>独立正确</dt>
                      <dd>{totals.independentCorrectAttempts}</dd>
                      <small>提示正确 {totals.hintDependentCorrectAttempts}</small>
                    </div>
                    <div>
                      <dt>旧版已掌握</dt>
                      <dd>{totals.masteredMistakes}</dd>
                      <small>需重学 {totals.relearningMistakes}</small>
                    </div>
                  </dl>
                </section>
              {/if}

              {#if report.rates}
                {@const rates = report.rates}
                <section class="report-section">
                  <span class="section-label">当时保存的比例</span>
                  <dl class="metric-grid">
                    <div>
                      <dt>正确率</dt>
                      <dd>{legacyRateLabel(rates.accuracy)}</dd>
                    </div>
                    <div>
                      <dt>独立正确率</dt>
                      <dd>{legacyRateLabel(rates.independentCorrectRate)}</dd>
                    </div>
                    <div>
                      <dt>提示依赖率</dt>
                      <dd>{legacyRateLabel(rates.hintDependencyRate)}</dd>
                    </div>
                    <div>
                      <dt>独立作答率</dt>
                      <dd>{legacyRateLabel(rates.independentAnswerRate)}</dd>
                    </div>
                  </dl>
                </section>
              {/if}

              {#if report.dueCount !== undefined && report.dueCount !== null}
                <p class="due-note">报告保存时的待复习数量：{report.dueCount}</p>
              {/if}

              {#if report.knowledgePoints && report.knowledgePoints.length > 0}
                <section class="report-section">
                  <span class="section-label">知识点</span>
                  <div class="knowledge-list">
                    {#each report.knowledgePoints as point}
                      <article>
                        <div class="knowledge-heading">
                          <strong>{point.knowledgePoint}</strong>
                          {#if knowledgePointTeachingLabel(point)}
                            <span>{knowledgePointTeachingLabel(point)}</span>
                          {/if}
                        </div>
                        <dl>
                          <div><dt>错题</dt><dd>{point.mistakes}</dd></div>
                          <div><dt>作答</dt><dd>{point.attempts}</dd></div>
                          <div><dt>正确</dt><dd>{point.correctAttempts}</dd></div>
                          <div><dt>独立正确</dt><dd>{point.independentCorrectAttempts}</dd></div>
                          <div><dt>提示</dt><dd>{point.hints}</dd></div>
                          <div>
                            <dt>旧版掌握度</dt>
                            <dd>{point.mastery === null ? "数据不足" : `${point.mastery}%`}</dd>
                          </div>
                        </dl>
                      </article>
                    {/each}
                  </div>
                </section>
              {/if}

              {#if report.masteryChanges}
                {@const changes = report.masteryChanges}
                <section class="report-section">
                  <span class="section-label">掌握变化</span>
                  <dl class="metric-grid compact-grid">
                    <div>
                      <dt>转为旧版已掌握</dt>
                      <dd>{changes.toMastered}</dd>
                    </div>
                    <div>
                      <dt>回到需重学</dt>
                      <dd>{changes.toRelearning}</dd>
                    </div>
                  </dl>
                  {#if changes.items.length > 0}
                    <ul class="change-list">
                      {#each changes.items as item}
                        <li>
                          <strong>{item.knowledgePoint}</strong>
                          <span>
                            {legacyMasteryStatusLabel(item.previousStatus)}
                            →
                            {legacyMasteryStatusLabel(item.nextStatus)}
                            {#if item.outcome}
                              · {legacyOutcomeLabel(item.outcome)}
                            {/if}
                            {#if item.independent === true} · 独立完成{/if}
                          </span>
                          {#if item.createdAt}
                            <small>{formatDateTime(item.createdAt, "Asia/Shanghai")}</small>
                          {/if}
                        </li>
                      {/each}
                    </ul>
                  {/if}
                </section>
              {/if}

              {#if report.limitations && report.limitations.length > 0}
                <section class="report-section limitations-section">
                  <span class="section-label">数据边界</span>
                  {#each report.limitations as limitation}
                    <p>{limitation}</p>
                  {/each}
                </section>
              {/if}

              <footer class="detail-footnote">
                这份旧版聚合快照不会折算为新版掌握、复习计划或每日逐词逐题明细。
              </footer>
            {/if}
          </div>
        {/if}
      </section>
    </div>
  </div>
</dialog>

<style>
  .report-dialog {
    width: min(calc(100% - 32px), 1040px);
    height: min(calc(100dvh - 32px), 780px);
    max-width: none;
    max-height: none;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    color: var(--ink);
    background: var(--card);
    box-shadow: var(--shadow-lg);
  }

  .report-dialog::backdrop {
    background: color-mix(in srgb, var(--ink) 28%, transparent);
  }

  .dialog-shell {
    display: grid;
    height: 100%;
    grid-template-rows: auto minmax(0, 1fr);
  }

  .dialog-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 18px 22px 14px;
    border-bottom: 1px solid var(--line);
  }

  .kicker,
  .detail-kicker,
  .section-label {
    color: var(--math-ink);
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.08em;
  }

  .dialog-heading h2 {
    margin: 3px 0 0;
    font-family: var(--display);
    font-size: 1.45rem;
  }

  .close-button {
    display: grid;
    width: 38px;
    height: 38px;
    flex: none;
    place-items: center;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    color: var(--ink-soft);
    background: var(--card);
    cursor: pointer;
    font-size: 1.35rem;
    line-height: 1;
  }

  .dialog-body {
    display: grid;
    min-height: 0;
    grid-template-columns: minmax(260px, 0.72fr) minmax(0, 1.48fr);
  }

  .list-pane {
    display: flex;
    min-height: 0;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border-right: 1px solid var(--line);
    background: #fffaf1;
  }

  .filter-row {
    display: flex;
    flex: none;
    gap: 6px;
  }

  .filter-row button {
    min-height: 32px;
    padding: 0 11px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    color: var(--ink-soft);
    background: var(--card);
    cursor: pointer;
    font-size: 0.75rem;
    font-weight: 700;
  }

  .filter-row button.active {
    border-color: color-mix(in srgb, var(--math) 70%, var(--line));
    color: var(--math-ink);
    background: var(--math-pale);
  }

  .report-list {
    display: grid;
    min-height: 0;
    align-content: start;
    gap: 8px;
    overflow-y: auto;
    padding-right: 2px;
  }

  .report-row {
    display: grid;
    width: 100%;
    gap: 5px;
    padding: 12px;
    border: 1px solid #eadcc5;
    border-radius: 13px;
    color: var(--ink);
    background: var(--card);
    cursor: pointer;
    font: inherit;
    text-align: left;
  }

  .report-row:hover {
    border-color: #d7b777;
    background: #fffdf8;
  }

  .report-row.selected {
    border-color: color-mix(in srgb, var(--math) 74%, var(--line));
    box-shadow: inset 3px 0 0 var(--math);
    background: var(--math-pale);
  }

  .row-title,
  .row-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .row-title strong {
    font-size: 0.87rem;
  }

  .row-title em,
  .readonly-badge {
    flex: none;
    padding: 3px 8px;
    border-radius: var(--radius-pill);
    color: var(--success-ink);
    background: var(--success-pale);
    font-size: 0.66rem;
    font-style: normal;
    font-weight: 800;
  }

  .row-meta,
  .row-foot {
    color: var(--ink-soft);
    font-size: 0.72rem;
  }

  .row-meta {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .list-state,
  .detail-placeholder,
  .detail-error {
    display: grid;
    flex: 1;
    place-items: center;
    align-content: center;
    gap: 9px;
    padding: 24px;
    color: var(--ink-soft);
    text-align: center;
  }

  .list-state p,
  .detail-placeholder p,
  .detail-error p {
    max-width: 360px;
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.55;
  }

  .list-state.is-error,
  .detail-error {
    color: #8f2d2d;
  }

  .state-dot {
    width: 18px;
    height: 18px;
    border: 3px solid var(--math-pale);
    border-top-color: var(--math-ink);
    border-radius: 50%;
    animation: spin 800ms linear infinite;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  .secondary-button,
  .back-link {
    min-height: 34px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    color: var(--ink);
    background: var(--card);
    cursor: pointer;
    font: inherit;
    font-size: 0.78rem;
    font-weight: 700;
  }

  .back-link {
    justify-self: start;
    border-color: transparent;
    background: transparent;
  }

  .detail-pane {
    display: grid;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    background: var(--card);
  }

  .detail-scroll {
    display: grid;
    min-height: 0;
    align-content: start;
    gap: 14px;
    overflow-y: auto;
    padding: 16px 20px 24px;
  }

  .detail-heading {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 16px;
  }

  .detail-heading h3 {
    margin: 4px 0 3px;
    font-family: var(--display);
    font-size: clamp(1.25rem, 2vw, 1.65rem);
  }

  .detail-heading p {
    margin: 0;
    color: var(--ink-soft);
    font-size: 0.76rem;
  }

  .placeholder-mark {
    display: grid;
    width: 48px;
    height: 48px;
    place-items: center;
    border-radius: 16px;
    color: var(--math-ink);
    background: var(--math-pale);
    font-weight: 800;
  }

  .detail-loading {
    display: grid;
    align-content: center;
    gap: 12px;
    padding: 30px;
  }

  .skeleton {
    height: 58px;
    border-radius: 14px;
    background: linear-gradient(
      90deg,
      var(--paper-deep),
      #eef4f8,
      var(--paper-deep)
    );
  }

  .skeleton.wide {
    height: 88px;
  }

  .skeleton.short {
    width: 62%;
  }

  .detail-loading p {
    margin: 0;
    color: var(--ink-soft);
    font-size: 0.8rem;
    text-align: center;
  }

  .unavailable-card,
  .scope-card,
  .no-data-card,
  .report-section {
    padding: 14px 15px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: #fff;
  }

  .unavailable-card {
    border-color: #efcf98;
    background: #fff7e7;
    color: #704712;
  }

  .no-data-card {
    border-color: #cad8e5;
    background: #f4f9fe;
  }

  .unavailable-card strong,
  .no-data-card strong {
    display: block;
    margin-bottom: 4px;
  }

  .unavailable-card p,
  .no-data-card p,
  .scope-card p,
  .scope-card small,
  .report-section p {
    margin: 0;
    color: var(--ink-soft);
    font-size: 0.8rem;
    line-height: 1.6;
  }

  .scope-card {
    display: grid;
    gap: 5px;
    border-color: color-mix(in srgb, var(--math) 38%, var(--line));
    background: linear-gradient(135deg, var(--math-pale), #fff);
  }

  .scope-card span,
  .metadata-grid dt,
  .metric-grid dt {
    color: var(--ink-soft);
    font-size: 0.7rem;
  }

  .scope-card strong {
    display: block;
    margin-top: 2px;
    font-size: 0.92rem;
  }

  .summary-section {
    background: #fffaf1;
  }

  .summary-section h4 {
    margin: 7px 0 6px;
    font-size: 0.98rem;
    line-height: 1.5;
  }

  .summary-section p + p {
    margin-top: 5px;
  }

  .summary-section .next-step {
    margin-top: 9px;
    padding-top: 9px;
    border-top: 1px solid #eadcc5;
    color: #704712;
  }

  .metric-grid,
  .metadata-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
    margin: 10px 0 0;
  }

  .metric-grid > div,
  .metadata-grid > div {
    display: grid;
    align-content: center;
    gap: 2px;
    min-width: 0;
    padding: 10px;
    border: 1px solid var(--line);
    border-radius: 11px;
    background: var(--paper-deep);
  }

  .metadata-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    margin-top: 0;
  }

  .metric-grid dd,
  .metadata-grid dd {
    margin: 0;
    color: var(--ink);
    font-size: 1.1rem;
    font-weight: 800;
    overflow-wrap: anywhere;
  }

  .metadata-grid dd {
    font-size: 0.82rem;
  }

  .metric-grid small {
    color: var(--ink-soft);
    font-size: 0.65rem;
  }

  .compact-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .due-note {
    margin: 0;
    padding: 9px 12px;
    border-radius: 11px;
    color: var(--math-ink);
    background: var(--math-pale);
    font-size: 0.78rem;
  }

  .knowledge-list,
  .change-list {
    display: grid;
    gap: 8px;
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
  }

  .knowledge-list article,
  .change-list li {
    display: grid;
    gap: 8px;
    padding: 11px;
    border: 1px solid var(--line);
    border-radius: 11px;
  }

  .knowledge-heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }

  .knowledge-heading span,
  .change-list span,
  .change-list small {
    color: var(--ink-soft);
    font-size: 0.72rem;
  }

  .knowledge-list dl {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 6px;
    margin: 0;
  }

  .knowledge-list dl div {
    display: grid;
    gap: 1px;
    padding: 7px;
    border-radius: 8px;
    background: var(--paper-deep);
  }

  .knowledge-list dd {
    margin: 0;
    font-size: 0.82rem;
    font-weight: 750;
    overflow-wrap: anywhere;
  }

  .limitations-section {
    border-color: #efcf98;
    background: #fff7e7;
  }

  .limitations-section p {
    margin-top: 5px;
    color: #704712;
  }

  .detail-footnote {
    color: var(--ink-soft);
    font-size: 0.72rem;
    line-height: 1.5;
  }

  @media (max-width: 760px) {
    .report-dialog {
      width: calc(100vw - 12px);
      height: calc(100dvh - 12px);
      border-radius: 18px;
    }

    .dialog-heading {
      padding: 14px 16px 11px;
    }

    .dialog-body {
      grid-template-columns: 1fr;
    }

    .list-pane {
      border-right: 0;
    }

    .detail-pane {
      display: none;
    }

    .dialog-shell.has-detail .list-pane {
      display: none;
    }

    .dialog-shell.has-detail .detail-pane {
      display: grid;
    }

    .detail-scroll {
      padding: 12px 14px 22px;
    }

    .metric-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .metadata-grid {
      grid-template-columns: 1fr;
    }

    .knowledge-list dl {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
</style>
