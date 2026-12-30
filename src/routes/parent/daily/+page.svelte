<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import type { ApiError } from "../../../lib/api";
  import { authState } from "../../../lib/auth.svelte";
  import DailyLearningRecordDialog from "../../../lib/components/DailyLearningRecordDialog.svelte";
  import {
    getChildDailyLearning,
    type DailyLearningList,
    type DailyLearningRecord,
    type DailyLearningSession,
    type DailyLearningSubject
  } from "../../../lib/learning-api";
  import {
    answerModeLabel,
    appendDailyLearningPage,
    assistanceLabel,
    DAILY_LEARNING_SUBJECTS,
    dateKeyInTimeZone,
    errorCategoryLabel,
    filteredRecordTotal,
    formatClockRange,
    formatClockTime,
    formatDateKey,
    isValidDateKey,
    loadedRecordCount,
    operatorRoleLabel,
    recordDisplayClue,
    recordDisplayTitle,
    resultLabel,
    resultSymbol,
    sessionSourceLabel,
    shiftDateKey,
    stageLabel,
    subjectLabel,
    subjectShortLabel,
    type DailyLearningSubjectFilter,
    verificationLabel
  } from "../../../lib/parent-learning-records";

  const PAGE_LIMIT = 30;
  const initialToday = typeof window !== "undefined"
    ? dateKeyInTimeZone(new Date(), "Asia/Shanghai")
    : "";

  let todayDate = $state(initialToday);
  let selectedDate = $state(initialToday);
  let subjectFilter = $state<DailyLearningSubjectFilter>("all");
  let daily = $state<DailyLearningList | null>(null);
  let loadingFirst = $state(false);
  let loadingMore = $state(false);
  let firstError = $state("");
  let firstErrorStatus = $state<number | null>(null);
  let inlineError = $state("");
  let inlineErrorKind = $state<"more" | "reload" | null>(null);
  let staleReloading = $state(false);

  let detailOpen = $state(false);
  let detailRecordId = $state<string | null>(null);
  let detailSessionSource = $state<string | null>(null);

  let pageGeneration = 0;
  let firstController: AbortController | null = null;
  let moreController: AbortController | null = null;

  let childId = $derived(authState.currentStudent?.id ?? null);
  let childName = $derived(authState.currentStudent?.name || "当前孩子");
  let timeZone = $derived(daily?.timeZone || "Asia/Shanghai");
  let displayDate = $derived(daily?.date || selectedDate);
  let displayDateLabel = $derived(
    displayDate ? formatDateKey(displayDate) : "正在读取日期"
  );
  let canGoNext = $derived(
    Boolean(selectedDate && todayDate && selectedDate < todayDate)
  );
  let isToday = $derived(Boolean(selectedDate && selectedDate === todayDate));
  let loadedCount = $derived(loadedRecordCount(daily));
  let totalCount = $derived(filteredRecordTotal(daily, subjectFilter));
  let hasDayData = $derived(Boolean(daily && daily.summary.recordCount > 0));
  let hasVisibleRecords = $derived(
    Boolean(
      daily?.sections.some((section) =>
        section.sessions.some((session) => session.records.length > 0)
      )
    )
  );
  let dictationSummary = $derived(
    combinedSubjectCounts(daily, ["english", "chinese"])
  );
  let mathSummary = $derived(combinedSubjectCounts(daily, ["math"]));

  function isAbortError(error: unknown): boolean {
    return (
      error instanceof DOMException
        ? error.name === "AbortError"
        : error instanceof Error && error.name === "AbortError"
    );
  }

  function errorStatus(error: unknown): number | null {
    const status = (error as ApiError)?.status;
    return typeof status === "number" ? status : null;
  }

  function readableError(error: unknown): string {
    const status = errorStatus(error);
    if (status === 401) return "家庭会话已失效，请重新登录。";
    if (status === 403) return "当前账号不能查看每日学习明细。";
    if (status === 404) {
      return "无法查看这个孩子的学习记录。孩子可能已被删除，或不属于当前家庭。";
    }
    if (status === 503) return "每日学习明细暂不可用，请稍后重试。";
    if (status === null) return "网络连接失败，请检查网络后重试。";
    return error instanceof Error && error.message
      ? error.message
      : "每日学习明细加载失败，请稍后重试。";
  }

  function combinedSubjectCounts(
    list: DailyLearningList | null,
    subjects: DailyLearningSubject[]
  ): {
    present: boolean;
    correct: number;
    incorrect: number;
    unchecked: number;
  } {
    let present = false;
    let correct = 0;
    let incorrect = 0;
    let unchecked = 0;
    for (const subject of subjects) {
      const item = list?.summary.subjects.find(
        (summary) => summary.subject === subject
      );
      if (!item) continue;
      present = true;
      correct += item.correct;
      incorrect += item.incorrect;
      unchecked += item.unchecked;
    }
    return { present, correct, incorrect, unchecked };
  }

  function subjectCounts(subject: DailyLearningSubject) {
    return (
      daily?.summary.subjects.find((item) => item.subject === subject) ?? null
    );
  }

  function abortActiveRequests(): void {
    firstController?.abort();
    moreController?.abort();
    firstController = null;
    moreController = null;
    pageGeneration += 1;
    loadingFirst = false;
    loadingMore = false;
  }

  async function loadFirstPage(
    { preserveVisible = false }: { preserveVisible?: boolean } = {}
  ): Promise<void> {
    if (!childId || !selectedDate) return;
    abortActiveRequests();
    const generation = pageGeneration;
    const requestedChild = childId;
    const requestedDate = selectedDate;
    const requestedSubject = subjectFilter;
    const controller = new AbortController();
    firstController = controller;
    loadingFirst = true;
    firstError = "";
    firstErrorStatus = null;
    inlineError = "";
    inlineErrorKind = null;
    if (!preserveVisible) {
      daily = null;
      staleReloading = false;
    }
    try {
      const response = await getChildDailyLearning(requestedChild, {
        date: requestedDate,
        subject:
          requestedSubject === "all" ? undefined : requestedSubject,
        limit: PAGE_LIMIT,
        signal: controller.signal
      });
      if (
        generation !== pageGeneration ||
        requestedChild !== childId ||
        requestedDate !== selectedDate ||
        requestedSubject !== subjectFilter
      ) {
        return;
      }
      daily = response;
      staleReloading = false;
    } catch (error) {
      if (
        isAbortError(error) ||
        generation !== pageGeneration ||
        requestedChild !== childId ||
        requestedDate !== selectedDate ||
        requestedSubject !== subjectFilter
      ) {
        return;
      }
      const status = errorStatus(error);
      const message = readableError(error);
      staleReloading = false;
      if (status === 403 || status === 404) {
        daily = null;
        firstError = message;
        firstErrorStatus = status;
      } else if (preserveVisible && daily) {
        inlineError = `列表更新失败：${message}`;
        inlineErrorKind = "reload";
      } else {
        daily = null;
        firstError = message;
        firstErrorStatus = status;
      }
    } finally {
      if (generation === pageGeneration) {
        loadingFirst = false;
        if (firstController === controller) firstController = null;
      }
    }
  }

  async function loadMore(): Promise<void> {
    const cursor = daily?.page.nextCursor;
    if (
      !childId ||
      !daily ||
      !daily.page.hasMore ||
      !cursor ||
      loadingMore ||
      loadingFirst ||
      staleReloading
    ) {
      return;
    }
    const generation = pageGeneration;
    const requestedChild = childId;
    const requestedDate = daily.date;
    const requestedSubject = subjectFilter;
    const controller = new AbortController();
    moreController = controller;
    loadingMore = true;
    inlineError = "";
    inlineErrorKind = null;
    try {
      const next = await getChildDailyLearning(requestedChild, {
        date: requestedDate,
        subject:
          requestedSubject === "all" ? undefined : requestedSubject,
        cursor,
        limit: PAGE_LIMIT,
        signal: controller.signal
      });
      if (
        generation !== pageGeneration ||
        requestedChild !== childId ||
        daily?.date !== requestedDate ||
        requestedSubject !== subjectFilter
      ) {
        return;
      }
      daily = appendDailyLearningPage(daily, next);
    } catch (error) {
      if (isAbortError(error) || generation !== pageGeneration) return;
      const status = errorStatus(error);
      if (status === 410) {
        staleReloading = true;
        loadingMore = false;
        await loadFirstPage({ preserveVisible: true });
        return;
      }
      if (status === 403 || status === 404) {
        daily = null;
        firstError = readableError(error);
        firstErrorStatus = status;
        inlineError = "";
        inlineErrorKind = null;
        return;
      }
      inlineError = `继续加载失败：${readableError(error)}。已加载内容仍保留。`;
      inlineErrorKind = "more";
    } finally {
      if (generation === pageGeneration) {
        loadingMore = false;
        if (moreController === controller) moreController = null;
      }
    }
  }

  function retryFirstPage(): void {
    if (!loadingFirst) void loadFirstPage({ preserveVisible: Boolean(daily) });
  }

  function retryStaleReload(): void {
    if (loadingFirst) return;
    staleReloading = true;
    void loadFirstPage({ preserveVisible: true });
  }

  function retryInlineError(): void {
    if (inlineErrorKind === "more") {
      void loadMore();
    } else {
      retryStaleReload();
    }
  }

  function navigateDate(value: string): void {
    if (!isValidDateKey(value) || !todayDate || value > todayDate) return;
    if (value === selectedDate) return;
    selectedDate = value;
    void loadFirstPage();
  }

  function handleDateInput(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    const value = input.value;
    if (!isValidDateKey(value) || !todayDate || value > todayDate) {
      input.value = selectedDate;
      return;
    }
    navigateDate(value);
  }

  function filterSubject(value: DailyLearningSubjectFilter): void {
    if (value === subjectFilter) return;
    subjectFilter = value;
    void loadFirstPage();
  }

  function openRecord(
    record: DailyLearningRecord,
    session: DailyLearningSession
  ): void {
    detailRecordId = record.recordId;
    detailSessionSource = session.source;
    detailOpen = true;
  }

  function closeRecord(): void {
    detailOpen = false;
    detailRecordId = null;
    detailSessionSource = null;
  }

  function sessionTime(session: DailyLearningSession): string {
    return formatClockRange(
      session.firstSubmittedAt,
      session.lastSubmittedAt,
      timeZone
    );
  }

  function emptyDayMessage(): string {
    return isToday
      ? "今天还没有已提交的学习记录"
      : `${displayDateLabel} 还没有已提交的学习记录`;
  }

  function subjectFilterLabel(filter: DailyLearningSubjectFilter): string {
    return filter === "all" ? "全部学科" : subjectLabel(filter);
  }

  function showCaptureNote(record: DailyLearningRecord): string {
    if (record.answerMode === "typed") {
      return record.capturedAnswer
        ? `提交内容：${record.capturedAnswer}`
        : "未记录提交答案";
    }
    if (record.answerMode === "manual_check") {
      return "纸笔作答，未采集字迹";
    }
    if (record.answerMode === "unchecked") {
      return "未核对，不计入正确率，不推进掌握与复习";
    }
    return answerModeLabel(record.answerMode);
  }

  onMount(() => {
    if (!todayDate) {
      todayDate = dateKeyInTimeZone(new Date(), "Asia/Shanghai");
      selectedDate = todayDate;
    }
    if (childId && selectedDate) void loadFirstPage();
  });

  onDestroy(() => {
    abortActiveRequests();
  });
</script>

<svelte:head>
  <title>每日学习 · 小安</title>
</svelte:head>

<section class="parent-page" aria-labelledby="daily-title">
  <header class="page-heading">
    <div>
      <a href="/parent">← 家长中心</a>
      <h1 id="daily-title">每日学习</h1>
      <p>
        {childName} · {displayDateLabel} · 按家庭时区 {timeZone}
      </p>
    </div>
    <span class="readonly-pill">家长只读</span>
  </header>

  {#if !childId}
    <section class="state-card">
      <span class="state-mark" aria-hidden="true">孩</span>
      <h2>还没有可查看的孩子</h2>
      <p>请先在孩子管理中建立并选择当前孩子，再查看已提交的学习记录。</p>
      <a class="primary-button" href="/parent/children">前往孩子管理</a>
    </section>
  {:else}
    <section class="toolbar" aria-label="日期与学科筛选">
      <div class="date-nav" aria-label="日期导航">
        <button
          type="button"
          class="nav-button"
          onclick={() => navigateDate(shiftDateKey(selectedDate, -1))}
          disabled={!selectedDate || loadingFirst}
        >
          ← 前一天
        </button>
        <label class="date-field">
          <span>学习日期</span>
          <input
            type="date"
            value={selectedDate}
            max={todayDate}
            onchange={handleDateInput}
            aria-label="选择学习日期"
          />
        </label>
        <button
          type="button"
          class="nav-button"
          onclick={() => navigateDate(shiftDateKey(selectedDate, 1))}
          disabled={!canGoNext || loadingFirst}
        >
          后一天 →
        </button>
        <button
          type="button"
          class="today-button"
          onclick={() => navigateDate(todayDate)}
          disabled={isToday || !todayDate || loadingFirst}
        >
          回到今天
        </button>
      </div>

      <div class="subject-filter" role="group" aria-label="按学科筛选">
        <button
          type="button"
          class:active={subjectFilter === "all"}
          aria-pressed={subjectFilter === "all"}
          onclick={() => filterSubject("all")}
        >
          全部
        </button>
        {#each DAILY_LEARNING_SUBJECTS as subject}
          <button
            type="button"
            class:active={subjectFilter === subject}
            aria-pressed={subjectFilter === subject}
            onclick={() => filterSubject(subject)}
          >
            {subjectShortLabel(subject)}
          </button>
        {/each}
      </div>
    </section>

    <p class="scope-note">
      只展示已经提交的学习事实；按家庭时区划分日期，不自动轮询，也不显示实时学习状态。
    </p>

    {#if loadingFirst && !daily}
      <section class="loading-layout" aria-live="polite">
        <div class="loading-copy">
          <span class="state-dot" aria-hidden="true"></span>
          正在读取 {displayDateLabel} 的已提交记录…
        </div>
        <div class="skeleton-row">
          <div class="skeleton metric"></div>
          <div class="skeleton metric"></div>
          <div class="skeleton metric"></div>
          <div class="skeleton metric"></div>
        </div>
        <div class="skeleton block"></div>
        <div class="skeleton block short-block"></div>
      </section>
    {:else if firstError}
      <section
        class="state-card error-card"
        class:permission-card={firstErrorStatus === 403 || firstErrorStatus === 404}
        role="alert"
      >
        <span class="state-mark" aria-hidden="true">
          {firstErrorStatus === 403 ? "权" : firstErrorStatus === 404 ? "无" : "!"}
        </span>
        {#if firstErrorStatus === 403}
          <h2>没有权限查看每日学习明细</h2>
          <p>{firstError}</p>
        {:else if firstErrorStatus === 404}
          <h2>无法查看这个孩子的学习记录</h2>
          <p>{firstError}</p>
          <small>孩子已删除、不存在或不在当前家庭时统一使用这一提示。</small>
        {:else}
          <h2>每日学习明细加载失败</h2>
          <p>{firstError}</p>
        {/if}
        <div class="state-actions">
          {#if firstErrorStatus === 403 || firstErrorStatus === 404}
            <a class="primary-button" href="/parent">返回家长中心</a>
          {:else}
            <button
              class="primary-button"
              type="button"
              onclick={retryFirstPage}
              disabled={loadingFirst}
            >
              {loadingFirst ? "正在重试…" : "重试"}
            </button>
          {/if}
        </div>
      </section>
    {:else if daily}
      <section class="overview-grid" aria-label="当日学习概览">
        <article class="overview-card">
          <span>已完成学习场次</span>
          <strong>{daily.summary.sessionCount}</strong>
        </article>
        <article class="overview-card">
          <span>已提交记录</span>
          <strong>{daily.summary.recordCount}</strong>
        </article>
        <article class="overview-card subject-overview english-overview">
          <span>听写</span>
          {#if dictationSummary.present}
            <strong class="count-line">
              <i>正确 {dictationSummary.correct}</i>
              <i>错误 {dictationSummary.incorrect}</i>
              <i>未核对 {dictationSummary.unchecked}</i>
            </strong>
          {:else}
            <p>这一天没有听写记录</p>
          {/if}
        </article>
        <article class="overview-card subject-overview math-overview">
          <span>数学</span>
          {#if mathSummary.present}
            <strong class="count-line">
              <i>正确 {mathSummary.correct}</i>
              <i>错误 {mathSummary.incorrect}</i>
              <i>未核对 {mathSummary.unchecked}</i>
            </strong>
          {:else}
            <p>这一天没有数学记录</p>
          {/if}
        </article>
      </section>

      {#if staleReloading}
        <p class="inline-notice info" role="status">
          学习记录已更新，正在重新加载当天首屏；旧内容不会被重复合并。
        </p>
      {/if}

      {#if inlineError}
        <div class="inline-notice error" role="alert">
          <span>{inlineError}</span>
          <button
            type="button"
            class="small-button"
            onclick={retryInlineError}
            disabled={loadingFirst || loadingMore}
          >
            重试
          </button>
        </div>
      {/if}

      {#if !hasDayData}
        <section class="state-card empty-card">
          <span class="empty-plus" aria-hidden="true">＋</span>
          <h2>{emptyDayMessage()}</h2>
          <p>开始作答或提交核对后，已确认的学习记录会出现在这里。</p>
          {#if !isToday}
            <button
              type="button"
              class="secondary-button"
              onclick={() => navigateDate(todayDate)}
            >
              回到今天
            </button>
          {/if}
        </section>
      {:else if !hasVisibleRecords}
        <section class="state-card empty-card">
          <span class="empty-plus" aria-hidden="true">筛</span>
          <h2>{subjectFilterLabel(subjectFilter)}在这一天没有已提交记录</h2>
          <p>其他学科仍有记录。切换学科即可查看对应已提交事实。</p>
          <button
            type="button"
            class="secondary-button"
            onclick={() => filterSubject("all")}
          >
            查看全部学科
          </button>
        </section>
      {:else}
        <div class="learning-sections">
          {#each daily.sections as section (section.subject)}
            {#if section.sessions.some((session) => session.records.length > 0)}
              <section class="subject-section" aria-labelledby={`subject-${section.subject}`}>
                <header class="subject-heading">
                  <div>
                    <span class={`subject-mark subject-${section.subject}`}>
                      {subjectShortLabel(section.subject)}
                    </span>
                    <h2 id={`subject-${section.subject}`}>{subjectLabel(section.subject)}</h2>
                  </div>
                  {#if subjectCounts(section.subject)}
                    {@const counts = subjectCounts(section.subject)}
                    <span class="subject-tally">
                      正确 {counts?.correct} · 错误 {counts?.incorrect} · 未核对 {counts?.unchecked}
                    </span>
                  {/if}
                </header>

                <div class="session-list">
                  {#each section.sessions as session (session.sessionId)}
                    {#if session.records.length > 0}
                      <article class="session-card">
                        <header class="session-heading">
                          <div>
                            <strong>{session.title || subjectLabel(section.subject)}</strong>
                            <span>
                              {sessionSourceLabel(session.source)} · {sessionTime(session)}
                            </span>
                          </div>
                          <small>仅展示已提交项，会话可能提前结束</small>
                        </header>

                        <div class="record-list">
                          {#each session.records as record (record.recordId)}
                            <button
                              type="button"
                              class="record-row"
                              onclick={() => openRecord(record, session)}
                            >
                              <span class={`result-tag result-${record.result}`}>
                                <b aria-hidden="true">{resultSymbol(record.result)}</b>
                                {resultLabel(record.result)}
                              </span>

                              <span class="record-main">
                                <span class="record-title-row">
                                  <strong>{recordDisplayTitle(record)}</strong>
                                  {#if record.correctionCount > 0}
                                    <em>已更正 {record.correctionCount} 次</em>
                                  {/if}
                                </span>
                                {#if recordDisplayClue(record)}
                                  <span class="record-clue">{recordDisplayClue(record)}</span>
                                {/if}
                                {#if record.snapshotStatus === "unavailable" || !record.item}
                                  <span class="record-warning">当时展示内容未保存</span>
                                {/if}
                                <span class="record-capture">
                                  {showCaptureNote(record)}
                                </span>
                                <span class="record-meta">
                                  <span>{stageLabel(record.taskStage)}</span>
                                  {#if record.result !== "unchecked"}
                                    <span>{verificationLabel(record.verification)}</span>
                                  {/if}
                                  {#if record.hintUsed}
                                    <span>使用提示{record.hintLevel > 0 ? ` · ${record.hintLevel} 级` : ""}</span>
                                  {/if}
                                  {#if record.answerRevealed}
                                    <span>查看过答案</span>
                                  {/if}
                                  {#if record.assistance !== "none"}
                                    <span>{assistanceLabel(record.assistance)}</span>
                                  {/if}
                                  {#if record.errorCategory}
                                    <span>{errorCategoryLabel(record.errorCategory)}</span>
                                  {/if}
                                  {#if operatorRoleLabel(record.operatorRole) && record.operatorRole !== "student"}
                                    <span>{operatorRoleLabel(record.operatorRole)}</span>
                                  {/if}
                                </span>
                              </span>

                              <span class="record-time">
                                <time datetime={record.submittedAt}>
                                  {formatClockTime(record.submittedAt, timeZone)}
                                </time>
                                <span>查看详情 →</span>
                              </span>
                            </button>
                          {/each}
                        </div>
                      </article>
                    {/if}
                  {/each}
                </div>
              </section>
            {/if}
          {/each}
        </div>

        <footer class="pagination-bar">
          <span>已加载 {loadedCount} / {totalCount} 条</span>
          {#if daily.page.hasMore && daily.page.nextCursor}
            <button
              type="button"
              class="load-more-button"
              onclick={loadMore}
              disabled={loadingMore || loadingFirst || staleReloading}
            >
              {loadingMore ? "正在继续加载…" : "继续加载"}
            </button>
          {:else}
            <span class="pagination-complete">已显示全部记录</span>
          {/if}
          <small>页面不提供编辑、重评、催学或设备控制操作。</small>
        </footer>
      {/if}
    {/if}
  {/if}
</section>

<DailyLearningRecordDialog
  open={detailOpen}
  childId={childId}
  recordId={detailRecordId}
  sessionSource={detailSessionSource}
  onClose={closeRecord}
/>

<style>
  .parent-page {
    display: grid;
    gap: 17px;
  }

  .page-heading {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 16px;
  }

  .page-heading a {
    color: var(--ink-soft);
    font-size: 0.82rem;
    text-decoration: none;
  }

  .page-heading h1 {
    margin: 8px 0 4px;
    font-family: var(--display);
    font-size: clamp(1.9rem, 4vw, 2.6rem);
    font-weight: 600;
    letter-spacing: -0.03em;
  }

  .page-heading p {
    margin: 0;
    color: var(--ink-soft);
    font-size: 0.84rem;
  }

  .readonly-pill {
    flex: none;
    padding: 6px 11px;
    border-radius: var(--radius-pill);
    color: var(--success-ink);
    background: var(--success-pale);
    font-size: 0.72rem;
    font-weight: 800;
  }

  .toolbar {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 14px;
    padding: 13px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--card);
  }

  .date-nav {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 7px;
  }

  .date-field {
    display: grid;
    gap: 3px;
    color: var(--ink-soft);
    font-size: 0.68rem;
  }

  .date-field input {
    min-height: 38px;
    padding: 0 9px;
    border: 1px solid var(--line);
    border-radius: 10px;
    color: var(--ink);
    background: var(--paper);
    font: inherit;
    font-size: 0.83rem;
    font-weight: 700;
  }

  .nav-button,
  .today-button,
  .subject-filter button,
  .load-more-button,
  .small-button {
    min-height: 38px;
    padding: 0 11px;
    border: 1px solid var(--line);
    border-radius: 10px;
    color: var(--ink);
    background: var(--card);
    cursor: pointer;
    font: inherit;
    font-size: 0.78rem;
    font-weight: 700;
  }

  .today-button {
    border-color: transparent;
    color: var(--math-ink);
    background: var(--math-pale);
  }

  .nav-button:disabled,
  .today-button:disabled,
  .load-more-button:disabled,
  .small-button:disabled {
    cursor: not-allowed;
    opacity: 0.48;
  }

  .subject-filter {
    display: flex;
    flex: none;
    gap: 5px;
    padding: 3px;
    border-radius: 12px;
    background: var(--paper-deep);
  }

  .subject-filter button {
    min-height: 32px;
    padding: 0 10px;
    border-color: transparent;
    border-radius: 9px;
    color: var(--ink-soft);
    background: transparent;
    font-size: 0.74rem;
  }

  .subject-filter button.active {
    border-color: var(--line);
    color: var(--ink);
    background: var(--card);
    box-shadow: var(--shadow-sm);
  }

  .scope-note {
    margin: -8px 2px 0;
    color: var(--ink-soft);
    font-size: 0.73rem;
  }

  .loading-layout {
    display: grid;
    gap: 12px;
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--card);
  }

  .loading-copy {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--ink-soft);
    font-size: 0.8rem;
  }

  .state-dot {
    width: 17px;
    height: 17px;
    flex: none;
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

  .skeleton-row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
  }

  .skeleton {
    border-radius: 14px;
    background: linear-gradient(
      90deg,
      var(--paper-deep),
      #eef4f8,
      var(--paper-deep)
    );
  }

  .skeleton.metric {
    height: 92px;
  }

  .skeleton.block {
    height: 150px;
  }

  .skeleton.short-block {
    height: 104px;
  }

  .state-card {
    display: grid;
    justify-items: center;
    gap: 9px;
    padding: 34px 22px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--card);
    text-align: center;
  }

  .state-card h2,
  .state-card p {
    margin: 0;
  }

  .state-card p {
    max-width: 540px;
    color: var(--ink-soft);
    font-size: 0.84rem;
    line-height: 1.6;
  }

  .state-card small {
    color: var(--ink-soft);
    font-size: 0.72rem;
  }

  .error-card {
    justify-items: start;
    text-align: left;
    border-color: color-mix(in srgb, var(--error) 40%, var(--line));
    background: #fffdfc;
  }

  .permission-card {
    border-color: var(--line);
    background: var(--card);
  }

  .state-mark,
  .empty-plus {
    display: grid;
    width: 46px;
    height: 46px;
    place-items: center;
    border-radius: 16px;
    color: var(--math-ink);
    background: var(--math-pale);
    font-size: 1rem;
    font-weight: 800;
  }

  .empty-plus {
    border: 1px solid color-mix(in srgb, var(--notice) 48%, var(--line));
    color: #a05d11;
    background: #fff7e7;
    font-size: 1.3rem;
  }

  .primary-button,
  .secondary-button {
    display: inline-flex;
    min-height: 38px;
    align-items: center;
    justify-content: center;
    padding: 0 15px;
    border: 0;
    border-radius: 11px;
    color: var(--ink);
    background: var(--card);
    cursor: pointer;
    font: inherit;
    font-size: 0.82rem;
    font-weight: 800;
    text-decoration: none;
  }

  .primary-button {
    color: #fff;
    background: var(--math);
  }

  .secondary-button {
    border: 1px solid var(--line);
    background: var(--card);
  }

  .primary-button:disabled {
    cursor: wait;
    opacity: 0.6;
  }

  .state-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .overview-grid {
    display: grid;
    grid-template-columns: 0.72fr 0.72fr 1.12fr 1.02fr;
    gap: 10px;
  }

  .overview-card {
    display: grid;
    min-width: 0;
    gap: 4px;
    padding: 13px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--card);
  }

  .overview-card > span {
    color: var(--ink-soft);
    font-size: 0.7rem;
  }

  .overview-card > strong:not(.count-line) {
    color: var(--ink);
    font-family: var(--latin);
    font-size: 1.55rem;
    line-height: 1.2;
  }

  .overview-card > p {
    margin: 2px 0 0;
    color: var(--ink-soft);
    font-size: 0.78rem;
  }

  .subject-overview {
    border-color: color-mix(in srgb, var(--math) 28%, var(--line));
  }

  .english-overview {
    background: linear-gradient(135deg, var(--english-pale), #fff);
  }

  .math-overview {
    background: linear-gradient(135deg, var(--math-pale), #fff);
  }

  .count-line {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    margin-top: 2px;
    font-size: 0.79rem;
  }

  .count-line i {
    font-style: normal;
    font-weight: 800;
  }

  .inline-notice {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin: 0;
    padding: 10px 12px;
    border-radius: 12px;
    font-size: 0.78rem;
  }

  .inline-notice.info {
    color: #704712;
    background: #fff4dd;
  }

  .inline-notice.error {
    color: #8f2d2d;
    background: var(--error-pale);
  }

  .inline-notice .small-button {
    min-height: 32px;
    flex: none;
    border-color: transparent;
    background: var(--card);
  }

  .learning-sections {
    display: grid;
    gap: 13px;
  }

  .subject-section {
    display: grid;
    gap: 9px;
  }

  .subject-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 0 2px;
  }

  .subject-heading > div {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .subject-heading h2 {
    margin: 0;
    font-family: var(--display);
    font-size: 1.18rem;
  }

  .subject-mark {
    display: inline-flex;
    min-height: 25px;
    align-items: center;
    padding: 0 9px;
    border-radius: var(--radius-pill);
    font-size: 0.7rem;
    font-weight: 800;
  }

  .subject-english {
    color: var(--english-ink);
    background: var(--english-pale);
  }

  .subject-chinese {
    color: var(--chinese-ink);
    background: var(--chinese-pale);
  }

  .subject-math {
    color: var(--math-ink);
    background: var(--math-pale);
  }

  .subject-tally {
    color: var(--ink-soft);
    font-size: 0.72rem;
  }

  .session-list {
    display: grid;
    gap: 10px;
  }

  .session-card {
    overflow: hidden;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--card);
  }

  .session-heading {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 12px;
    padding: 11px 14px;
    border-bottom: 1px solid var(--line);
    background: var(--paper-deep);
  }

  .session-heading > div {
    display: grid;
    gap: 2px;
  }

  .session-heading strong {
    font-size: 0.85rem;
  }

  .session-heading span,
  .session-heading small {
    color: var(--ink-soft);
    font-size: 0.7rem;
  }

  .session-heading small {
    flex: none;
    padding-top: 2px;
    text-align: right;
  }

  .record-list {
    display: grid;
  }

  .record-row {
    display: grid;
    width: 100%;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    gap: 12px;
    padding: 12px 14px;
    border: 0;
    border-bottom: 1px solid var(--line);
    color: var(--ink);
    background: var(--card);
    cursor: pointer;
    font: inherit;
    text-align: left;
  }

  .record-row:last-child {
    border-bottom: 0;
  }

  .record-row:hover {
    background: #fffdf8;
  }

  .record-row:focus-visible {
    position: relative;
    z-index: 1;
    outline: 3px solid color-mix(in srgb, var(--math) 60%, transparent);
    outline-offset: -3px;
  }

  .result-tag {
    display: inline-flex;
    min-height: 28px;
    align-items: center;
    gap: 4px;
    padding: 0 9px;
    border-radius: var(--radius-pill);
    font-size: 0.72rem;
    font-weight: 800;
    white-space: nowrap;
  }

  .result-tag b {
    font-size: 0.8rem;
  }

  .result-correct {
    color: var(--success-ink);
    background: var(--success-pale);
  }

  .result-incorrect {
    color: #9b3d2e;
    background: var(--error-pale);
  }

  .result-unchecked {
    color: #59616d;
    background: #edf0f4;
  }

  .record-main {
    display: grid;
    min-width: 0;
    gap: 3px;
  }

  .record-title-row {
    display: flex;
    min-width: 0;
    align-items: baseline;
    gap: 7px;
  }

  .record-title-row strong {
    display: -webkit-box;
    overflow: hidden;
    font-size: 0.88rem;
    line-height: 1.45;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow-wrap: anywhere;
  }

  .record-title-row em {
    flex: none;
    padding: 2px 6px;
    border-radius: var(--radius-pill);
    color: var(--math-ink);
    background: var(--math-pale);
    font-size: 0.62rem;
    font-style: normal;
    font-weight: 800;
  }

  .record-clue {
    color: var(--ink-soft);
    font-size: 0.75rem;
    line-height: 1.5;
  }

  .record-warning {
    justify-self: start;
    padding: 2px 7px;
    border-radius: 6px;
    color: #704712;
    background: #fff4dd;
    font-size: 0.68rem;
    font-weight: 700;
  }

  .record-capture {
    color: var(--ink);
    font-size: 0.75rem;
    overflow-wrap: anywhere;
  }

  .record-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 5px;
    margin-top: 2px;
  }

  .record-meta span {
    padding: 2px 7px;
    border-radius: 6px;
    color: var(--ink-soft);
    background: var(--paper-deep);
    font-size: 0.66rem;
  }

  .record-time {
    display: grid;
    flex: none;
    justify-items: end;
    gap: 4px;
    color: var(--ink-soft);
    font-size: 0.68rem;
    text-align: right;
  }

  .record-time time {
    color: var(--ink);
    font-weight: 700;
  }

  .pagination-bar {
    display: grid;
    grid-template-columns: auto auto 1fr;
    align-items: center;
    gap: 10px;
    padding: 11px 13px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--card);
    color: var(--ink-soft);
    font-size: 0.74rem;
  }

  .pagination-bar small {
    justify-self: end;
    font-size: 0.68rem;
    text-align: right;
  }

  .load-more-button {
    border-color: transparent;
    color: var(--math-ink);
    background: var(--math-pale);
  }

  .pagination-complete {
    color: var(--success-ink);
    font-weight: 700;
  }

  @media (max-width: 900px) {
    .toolbar {
      align-items: stretch;
      flex-direction: column;
    }

    .overview-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 620px) {
    .page-heading {
      align-items: start;
    }

    .readonly-pill {
      margin-top: 2px;
    }

    .date-nav {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .date-field {
      grid-column: 1 / -1;
      grid-row: 1;
    }

    .date-field input {
      width: 100%;
    }

    .nav-button,
    .today-button {
      width: 100%;
    }

    .subject-filter {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .skeleton-row {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .session-heading {
      flex-direction: column;
    }

    .session-heading small {
      text-align: left;
    }

    .record-row {
      grid-template-columns: auto minmax(0, 1fr);
      gap: 8px 10px;
    }

    .record-time {
      grid-column: 2;
      grid-template-columns: auto auto;
      align-items: center;
      justify-items: start;
    }

    .subject-heading {
      align-items: start;
      flex-direction: column;
    }

    .pagination-bar {
      grid-template-columns: 1fr 1fr;
    }

    .pagination-bar small {
      grid-column: 1 / -1;
      justify-self: start;
      text-align: left;
    }
  }
</style>
