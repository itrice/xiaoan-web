<script lang="ts">
  import { onMount } from "svelte";
  import {
    bookMeta,
    getSubjectTextbooks,
    getSubjectTrainingPlan,
    getVocabSettings,
    saveSubjectAutoWaitSeconds,
    saveSubjectTrainingPlan,
    saveVocabTextbook,
    type SubjectTrainingPlan
  } from "../../../lib/parent-settings";
  import {
    DICTATION_AUTO_WAIT_DEFAULT_SECONDS,
    DICTATION_AUTO_WAIT_MAX_SECONDS,
    DICTATION_AUTO_WAIT_MIN_SECONDS,
    normalizeDictationAutoWaitSeconds,
    parseDictationAutoWaitSeconds
  } from "../../../lib/dictation-playback";
  import {
    estimateTrainingPlan,
    parseTrainingDailyCount,
    parseTrainingDuration,
    type TrainingPlanMode,
    type VocabularyBook,
    type VocabularyBooksResponse,
    type VocabularySettings
  } from "../../../lib/english-settings";

  type Tab = "textbook" | "plan";

  let tab = $state<Tab>("textbook");
  let loading = $state(true);
  let loadError = $state("");
  let booksResponse = $state<VocabularyBooksResponse | null>(null);
  let settings = $state<VocabularySettings | null>(null);
  let currentId = $state<number | null>(null);
  let selectedId = $state<number | null>(null);
  let savingTextbook = $state(false);
  let textbookFeedback = $state("");

  let plan = $state<SubjectTrainingPlan | null>(null);
  let planLoading = $state(false);
  let planError = $state("");
  let planInputMode = $state<TrainingPlanMode>("duration");
  let planDays = $state("");
  let planDailyCount = $state("");
  let savingPlan = $state(false);
  let planFeedback = $state<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  let autoWaitSeconds = $state<string | number>(
    DICTATION_AUTO_WAIT_DEFAULT_SECONDS
  );
  let savingAutoWait = $state(false);
  let autoWaitFeedback = $state<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  let textbooks = $derived(booksResponse?.textbooks ?? []);
  let currentBook = $derived(
    textbooks.find((book) => book.id === currentId) ?? null
  );
  let selectedDiffers = $derived(
    selectedId != null && selectedId !== currentId
  );
  let planEstimate = $derived(
    estimateTrainingPlan({
      mode: planInputMode,
      durationDays: parseTrainingDuration(planDays),
      dailyNewCount: parseTrainingDailyCount(
        planDailyCount,
        plan?.dailyLimit ?? 100
      ),
      plan
    })
  );
  let savedAutoWaitSeconds = $derived(
    settings?.chineseAutoWaitSeconds ?? DICTATION_AUTO_WAIT_DEFAULT_SECONDS
  );
  let parsedAutoWaitSeconds = $derived(
    parseDictationAutoWaitSeconds(autoWaitSeconds)
  );

  function errorText(cause: unknown, fallback: string) {
    const error = cause as { status?: number; message?: string };
    if (error.status === 404) return "教材不存在或已被移除";
    if (error.status === 400) return error.message || "填写内容不符合要求";
    return fallback;
  }

  function readTabFromUrl(): Tab {
    const value = new URLSearchParams(window.location.search).get("tab");
    return value === "plan" ? "plan" : "textbook";
  }

  function setTab(next: Tab) {
    if (tab === next) return;
    tab = next;
    const url = new URL(window.location.href);
    if (next === "textbook") url.searchParams.delete("tab");
    else url.searchParams.set("tab", "plan");
    window.history.replaceState({}, "", url);
    if (next === "plan") void loadPlan();
  }

  async function loadBooks(syncAutoWait = true) {
    loading = true;
    loadError = "";
    textbookFeedback = "";
    try {
      const [books, storedSettings] = await Promise.all([
        getSubjectTextbooks("chinese"),
        getVocabSettings()
      ]);
      booksResponse = books;
      settings = storedSettings;
      if (syncAutoWait) {
        autoWaitSeconds = normalizeDictationAutoWaitSeconds(
          storedSettings.chineseAutoWaitSeconds
        );
      }
      const id =
        storedSettings.textbooks?.chinese ?? books.currentTextbookId ?? null;
      currentId = id;
      selectedId = id;
      planFeedback = null;
    } catch (cause) {
      loadError = errorText(cause, "语文教材读取失败，请重试");
    } finally {
      loading = false;
    }
  }

  async function loadPlan() {
    if (currentId == null) {
      plan = null;
      planError = "";
      return;
    }
    planLoading = true;
    planError = "";
    planFeedback = null;
    try {
      const data = await getSubjectTrainingPlan("chinese", currentId);
      plan = data;
      planInputMode = data.planMode ?? "duration";
      planDays = String(data.durationDays ?? data.recommendedDays ?? "");
      planDailyCount =
        data.dailyNewCount !== null
          ? String(data.dailyNewCount)
          : data.remainingNewWords > 0
            ? String(
                Math.min(
                  data.dailyLimit,
                  Math.max(
                    1,
                    Math.ceil(
                      data.remainingNewWords / data.recommendedDays
                    )
                  )
                )
              )
            : "";
    } catch (cause) {
      plan = null;
      planError = errorText(cause, "学习计划读取失败，请重试");
    } finally {
      planLoading = false;
    }
  }

  async function saveTextbookChoice() {
    if (savingTextbook || selectedId == null || !selectedDiffers) return;
    savingTextbook = true;
    textbookFeedback = "";
    try {
      await saveVocabTextbook("chinese", selectedId);
      const stored = await getVocabSettings();
      settings = stored;
      currentId = stored.textbooks?.chinese ?? selectedId;
      await loadBooks(false);
      await loadPlan();
      textbookFeedback = "教材已保存";
    } catch (cause) {
      textbookFeedback = errorText(cause, "教材保存失败，请稍后重试");
    } finally {
      savingTextbook = false;
    }
  }

  async function savePlan() {
    if (savingPlan || currentId == null) return;
    const days = parseTrainingDuration(planDays);
    const maxDailyCount = plan?.dailyLimit ?? 100;
    const dailyCount = parseTrainingDailyCount(
      planDailyCount,
      maxDailyCount
    );
    if (planInputMode === "duration" && !days) {
      planFeedback = {
        kind: "error",
        text: "完成天数需为 1～3650 的整数"
      };
      return;
    }
    if (planInputMode === "daily" && !dailyCount) {
      planFeedback = {
        kind: "error",
        text: `每日字词数需为 1～${maxDailyCount} 的整数`
      };
      return;
    }
    if (planInputMode === "daily" && plan?.remainingNewWords === 0) {
      planFeedback = {
        kind: "error",
        text: "当前没有剩余新词，无法按每日字词数计算计划天数"
      };
      return;
    }
    savingPlan = true;
    planFeedback = null;
    try {
      await saveSubjectTrainingPlan(
        "chinese",
        currentId,
        planInputMode === "duration"
          ? { durationDays: days! }
          : { dailyNewCount: dailyCount! }
      );
      await loadPlan();
      planFeedback = { kind: "success", text: "计划已保存" };
    } catch (cause) {
      planFeedback = {
        kind: "error",
        text: errorText(cause, "计划保存失败，请稍后重试")
      };
    } finally {
      savingPlan = false;
    }
  }

  async function saveAutoWait(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (savingAutoWait) return;
    const seconds = parseDictationAutoWaitSeconds(autoWaitSeconds);
    autoWaitFeedback = null;
    if (seconds === null) {
      autoWaitFeedback = {
        kind: "error",
        text: `等待时间需为 ${DICTATION_AUTO_WAIT_MIN_SECONDS}–${DICTATION_AUTO_WAIT_MAX_SECONDS} 的整数秒。`
      };
      return;
    }
    if (seconds === savedAutoWaitSeconds) {
      autoWaitSeconds = seconds;
      autoWaitFeedback = {
        kind: "success",
        text: `当前已是 ${seconds} 秒，无需重复保存。`
      };
      return;
    }

    savingAutoWait = true;
    try {
      const nextSettings = await saveSubjectAutoWaitSeconds(
        "chinese",
        seconds
      );
      settings = nextSettings;
      autoWaitSeconds = normalizeDictationAutoWaitSeconds(
        nextSettings.chineseAutoWaitSeconds
      );
      autoWaitFeedback = {
        kind: "success",
        text: "语文自动等待时间已保存，将从下一场语文听写开始生效。"
      };
    } catch (cause) {
      autoWaitFeedback = {
        kind: "error",
        text: errorText(cause, "语文自动等待时间保存失败，请重试。")
      };
    } finally {
      savingAutoWait = false;
    }
  }

  onMount(() => {
    tab = readTabFromUrl();
    void loadBooks().then(() => {
      if (tab === "plan") void loadPlan();
    });
  });
</script>

<svelte:head>
  <title>语文设置 · 家长中心</title>
</svelte:head>

<section class="settings-page" aria-labelledby="chinese-title">
  <header class="settings-heading">
    <a class="back-link" href="/parent">返回家长中心</a>
    <h1 id="chinese-title">语文设置</h1>
  </header>

  <div class="settings-tabs" role="tablist" aria-label="语文设置分类">
    <button
      type="button"
      role="tab"
      aria-selected={tab === "textbook"}
      class:active={tab === "textbook"}
      onclick={() => setTab("textbook")}
    >字词教材</button>
    <button
      type="button"
      role="tab"
      aria-selected={tab === "plan"}
      class:active={tab === "plan"}
      onclick={() => setTab("plan")}
    >学习计划</button>
  </div>

  {#if loading}
    <div class="page-state" role="status">正在读取语文设置…</div>
  {:else if loadError}
    <div class="page-state">
      <p>{loadError}</p>
      <button class="secondary-button" type="button" onclick={() => loadBooks()}>重新读取</button>
    </div>
  {:else}
    {#if tab === "textbook"}
      <section class="paper-panel" aria-labelledby="textbook-title">
        <header class="panel-heading">
          <div>
            <span class="panel-kicker">字词训练</span>
            <h2 id="textbook-title">字词教材</h2>
          </div>
          {#if booksResponse?.isDefault}
            <span class="status-pill">系统默认教材</span>
          {/if}
        </header>

        {#if currentBook}
          <div class="current-book">
            <span class="current-label">当前教材</span>
            <strong>{currentBook.name}</strong>
            <span class="current-meta">{bookMeta(currentBook)}</span>
          </div>
        {:else}
          <div class="inline-state">暂无当前语文教材</div>
        {/if}

        {#if textbooks.length === 0}
          <div class="inline-state">当前没有可选的语文教材</div>
        {:else}
          <fieldset class="book-options">
            <legend>可选语文教材</legend>
            {#each textbooks as book (book.id)}
              <label class="book-option" class:selected={selectedId === book.id}>
                <input
                  type="radio"
                  name="chinese-textbook"
                  value={book.id}
                  checked={selectedId === book.id}
                  onchange={() => (selectedId = book.id)}
                />
                <span class="radio-mark" aria-hidden="true"></span>
                <span class="option-copy">
                  <span class="option-name">{book.name}</span>
                  <span class="option-meta">{bookMeta(book)}</span>
                </span>
                {#if book.id === currentId}
                  <span class="current-badge">当前</span>
                {/if}
              </label>
            {/each}
          </fieldset>
        {/if}

        <footer class="panel-actions">
          <button
            class="primary-button"
            type="button"
            disabled={savingTextbook || !selectedDiffers}
            onclick={saveTextbookChoice}
          >{savingTextbook ? "保存中…" : selectedDiffers ? "保存教材" : "已是当前教材"}</button>
          {#if textbookFeedback}
            <span class="feedback" role="status">{textbookFeedback}</span>
          {/if}
        </footer>
      </section>
    {:else}
      <section class="paper-panel" aria-labelledby="plan-title">
        <header class="panel-heading">
          <div>
            <span class="panel-kicker">学习计划</span>
            <h2 id="plan-title">语文学习计划</h2>
          </div>
          {#if currentBook}
            <span class="plan-book">{currentBook.name}</span>
          {/if}
        </header>

        <section
          class="auto-wait-setting"
          aria-labelledby="chinese-auto-wait-title"
        >
          <div class="auto-wait-heading">
            <div>
              <span class="panel-kicker">自动播放节奏</span>
              <h3 id="chinese-auto-wait-title">语文自动等待时间</h3>
            </div>
            <span class="auto-wait-current">
              当前 {savedAutoWaitSeconds} 秒
            </span>
          </div>
          <form
            class="auto-wait-form"
            onsubmit={saveAutoWait}
            novalidate
          >
            <div class="auto-wait-controls">
              <label class="plan-editor-field auto-wait-field">
                <span>每词结束后等待</span>
                <div class="auto-wait-input">
                  <input
                    type="number"
                    min={DICTATION_AUTO_WAIT_MIN_SECONDS}
                    max={DICTATION_AUTO_WAIT_MAX_SECONDS}
                    step="1"
                    inputmode="numeric"
                    bind:value={autoWaitSeconds}
                    aria-describedby="chinese-auto-wait-help"
                    disabled={savingAutoWait}
                  />
                  <span>秒</span>
                </div>
              </label>
              <div class="auto-wait-presets" aria-label="常用等待时间">
                {#each [5, 10, 15] as seconds}
                  <button
                    type="button"
                    class="secondary-button compact-button"
                    class:is-selected={parsedAutoWaitSeconds === seconds}
                    aria-pressed={parsedAutoWaitSeconds === seconds}
                    onclick={() => {
                      autoWaitSeconds = seconds;
                      autoWaitFeedback = null;
                    }}
                    disabled={savingAutoWait}
                  >
                    {seconds} 秒
                  </button>
                {/each}
              </div>
            </div>
            <p class="plan-hint" id="chinese-auto-wait-help">
              当前字词最后一轮朗读结束后，等待
              {parsedAutoWaitSeconds ?? savedAutoWaitSeconds}
              秒再自动播下一词（最后一个词后进入核对）。范围
              {DICTATION_AUTO_WAIT_MIN_SECONDS}–{DICTATION_AUTO_WAIT_MAX_SECONDS}
              秒的整数，仅对当前孩子生效，不影响英语和其他孩子。
            </p>
            <div class="auto-wait-actions">
              <button
                class="primary-button"
                type="submit"
                disabled={savingAutoWait}
              >
                {savingAutoWait ? "保存中…" : "保存等待时间"}
              </button>
            </div>
          </form>
          {#if autoWaitFeedback}
            <p
              class="feedback"
              class:is-error={autoWaitFeedback.kind === "error"}
              role={autoWaitFeedback.kind === "error" ? "alert" : "status"}
            >
              {autoWaitFeedback.text}
            </p>
          {/if}
        </section>

        {#if currentId == null}
          <div class="inline-state">请先选择语文教材</div>
        {:else if planLoading}
          <div class="inline-state" role="status">正在读取学习计划…</div>
        {:else if planError}
          <div class="inline-state">
            <p>{planError}</p>
            <button class="secondary-button" type="button" onclick={loadPlan}>重新读取</button>
          </div>
        {:else if plan}
          <div class="plan-grid">
            <div><strong>{plan.totalWords}</strong><span>总字词数</span></div>
            <div><strong>{plan.remainingNewWords}</strong><span>剩余新词</span></div>
            <div><strong>{plan.todayNewCount}</strong><span>今日新字词</span></div>
            <div><strong>{plan.dueReviewCount}</strong><span>待复习</span></div>
            <div><strong>{plan.masteredReviewCount}</strong><span>已掌握</span></div>
            <div><strong>{plan.activeReviewCount}</strong><span>学习中</span></div>
          </div>

          <div class="plan-dates">
            {#if plan.planMode}
              <span>
                计划方式：{plan.planMode === "daily" ? "按每日词数" : "按完成天数"}
              </span>
            {/if}
            <span>计划天数：{plan.durationDays ?? "未设置"}</span>
            {#if plan.dailyNewCount !== null}
              <span>每日新字词：{plan.dailyNewCount}</span>
            {/if}
            <span>开始日期：{plan.startedOn || "未开始"}</span>
            <span>目标日期：{plan.targetDate || "未设置"}</span>
            <span>剩余天数：{plan.daysRemaining ?? "—"}</span>
          </div>

          <fieldset class="plan-mode">
            <legend>计划方式</legend>
            <label
              class="plan-mode-option"
              class:is-selected={planInputMode === "duration"}
            >
              <input
                type="radio"
                name="chinese-plan-mode"
                value="duration"
                bind:group={planInputMode}
              />
              <span>按完成天数</span>
            </label>
            <label
              class="plan-mode-option"
              class:is-selected={planInputMode === "daily"}
            >
              <input
                type="radio"
                name="chinese-plan-mode"
                value="daily"
                bind:group={planInputMode}
              />
              <span>按每日词数</span>
            </label>
          </fieldset>

          <div class="plan-editor">
            {#if planInputMode === "duration"}
              <label>
                <span>完成天数</span>
                <input
                  type="number"
                  min="1"
                  max="3650"
                  step="1"
                  bind:value={planDays}
                  aria-label="完成天数"
                  aria-describedby="chinese-plan-help"
                />
              </label>
            {:else}
              <label>
                <span>每天字词数</span>
                <input
                  type="number"
                  min="1"
                  max={plan.dailyLimit}
                  step="1"
                  bind:value={planDailyCount}
                  aria-label="每天字词数"
                  aria-describedby="chinese-plan-help"
                />
              </label>
            {/if}
            <button
              class="primary-button"
              type="button"
              disabled={savingPlan}
              onclick={savePlan}
            >{savingPlan ? "保存中…" : "保存计划"}</button>
          </div>
          <p class="plan-hint" id="chinese-plan-help">
            {#if planInputMode === "duration"}
              1～3650 天。
              {#if planEstimate}
                保存后预计每天约 {planEstimate.dailyNewCount} 个新字词。
              {/if}
            {:else}
              每天 1～{plan.dailyLimit} 个新字词（不超过每日上限）。
              {#if planEstimate}
                保存后预计共 {planEstimate.durationDays} 天完成。
              {:else if plan.remainingNewWords === 0}
                当前没有剩余新词。
              {/if}
            {/if}
          </p>
          {#if plan.durationDays == null}
            <p class="plan-hint">未设置计划，已填入推荐天数 {plan.recommendedDays} 天，保存后生效。</p>
          {/if}
          {#if planFeedback}
            <p
              class="feedback"
              class:is-error={planFeedback.kind === "error"}
              role={planFeedback.kind === "error" ? "alert" : "status"}
            >
              {planFeedback.text}
            </p>
          {/if}
        {:else}
          <div class="inline-state">尚未读取到学习计划</div>
        {/if}
      </section>
    {/if}
  {/if}
</section>

<style>
  .settings-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .settings-heading {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .settings-heading h1 {
    margin: 0;
    font-family: var(--display);
    font-size: clamp(1.8rem, 2.8vw, 2.4rem);
    font-weight: 600;
    letter-spacing: -0.03em;
  }

  .back-link {
    display: inline-flex;
    min-height: 38px;
    align-items: center;
    padding: 0 13px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    color: var(--ink-soft);
    background: var(--card);
    font-size: 0.78rem;
    text-decoration: none;
  }

  .settings-tabs {
    display: inline-flex;
    align-self: flex-start;
    gap: 4px;
    padding: 4px;
    border-radius: var(--radius-pill);
    background: var(--paper-deep);
  }

  .settings-tabs button {
    min-height: 36px;
    padding: 0 16px;
    border: 0;
    border-radius: var(--radius-pill);
    color: var(--ink-soft);
    background: transparent;
    font-size: 0.82rem;
    cursor: pointer;
  }

  .settings-tabs button.active {
    color: var(--chinese-ink);
    background: var(--card);
    box-shadow: var(--shadow-sm);
    font-weight: 700;
  }

  .paper-panel {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: clamp(16px, 2vw, 22px);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--card);
    box-shadow: var(--shadow-sm);
  }

  .panel-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  .panel-kicker {
    color: var(--chinese-ink);
    font-size: 0.7rem;
    font-weight: 700;
    letter-spacing: 0.08em;
  }

  .panel-heading h2 {
    margin: 4px 0 0;
    font-size: 1.2rem;
    font-weight: 650;
  }

  .status-pill,
  .current-badge {
    flex: none;
    padding: 4px 9px;
    border-radius: var(--radius-pill);
    color: var(--chinese-ink);
    background: var(--chinese-pale);
    font-size: 0.72rem;
    font-weight: 700;
  }

  .current-book {
    display: grid;
    gap: 5px;
    padding: 12px 14px;
    border-radius: var(--radius-md);
    background: var(--chinese-pale);
  }

  .current-label {
    color: var(--chinese-ink);
    font-size: 0.7rem;
    font-weight: 700;
  }

  .current-book strong {
    color: var(--ink);
    font-size: 0.92rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .current-meta {
    color: var(--ink-soft);
    font-size: 0.74rem;
  }

  .book-options {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .book-options legend {
    margin-bottom: 8px;
    padding: 0;
    color: var(--ink-soft);
    font-size: 0.76rem;
  }

  .book-option {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 11px 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    cursor: pointer;
  }

  .book-option.selected {
    border-color: var(--chinese);
    background: var(--chinese-pale);
  }

  .book-option input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }

  .radio-mark {
    position: relative;
    width: 18px;
    height: 18px;
    flex: none;
    border: 1.5px solid var(--line-strong);
    border-radius: 50%;
    background: var(--card);
  }

  .book-option.selected .radio-mark {
    border-color: var(--chinese-ink);
  }

  .book-option.selected .radio-mark::after {
    position: absolute;
    inset: 3px;
    border-radius: 50%;
    background: var(--chinese-ink);
    content: "";
  }

  .option-copy {
    display: grid;
    min-width: 0;
    gap: 4px;
  }

  .option-name {
    color: var(--ink);
    font-size: 0.85rem;
    font-weight: 650;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .option-meta {
    color: var(--ink-soft);
    font-size: 0.72rem;
  }

  .current-badge {
    margin-left: auto;
  }

  .panel-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
  }

  .feedback {
    color: var(--success-ink);
    font-size: 0.76rem;
  }

  .feedback.is-error {
    color: #8a3e2e;
  }

  .plan-book {
    max-width: 60%;
    color: var(--ink-soft);
    font-size: 0.74rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .auto-wait-setting {
    display: grid;
    gap: 10px;
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--paper-deep);
  }

  .auto-wait-heading {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 12px;
  }

  .auto-wait-heading h3 {
    margin: 4px 0 0;
    font-size: 1rem;
  }

  .auto-wait-current {
    flex: none;
    padding: 4px 9px;
    border-radius: var(--radius-pill);
    color: var(--chinese-ink);
    background: var(--chinese-pale);
    font-size: 0.72rem;
    font-weight: 700;
  }

  .auto-wait-form {
    display: grid;
    gap: 10px;
  }

  .auto-wait-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 12px;
  }

  .auto-wait-field {
    display: grid;
    width: min(180px, 100%);
    gap: 5px;
    color: var(--ink-soft);
    font-size: 0.76rem;
  }

  .auto-wait-input {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .auto-wait-input input {
    width: 112px;
    min-height: 40px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    color: var(--ink);
    background: var(--card);
    font: inherit;
  }

  .auto-wait-input > span {
    color: var(--ink-soft);
    font-size: 0.8rem;
    font-weight: 700;
  }

  .auto-wait-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding-bottom: 2px;
  }

  .auto-wait-presets .is-selected {
    border-color: var(--chinese);
    color: var(--chinese-ink);
    background: var(--chinese-pale);
  }

  .auto-wait-actions {
    display: flex;
    justify-content: flex-end;
  }

  .plan-grid {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 8px;
  }

  .plan-grid div {
    display: grid;
    align-content: center;
    gap: 4px;
    min-height: 72px;
    padding: 9px 10px;
    border-radius: var(--radius-md);
    background: var(--chinese-pale);
  }

  .plan-grid strong {
    color: var(--chinese-ink);
    font-family: var(--latin);
    font-size: 1.2rem;
    line-height: 1;
  }

  .plan-grid span {
    color: var(--ink-soft);
    font-size: 0.68rem;
  }

  .plan-dates {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 16px;
    color: var(--ink-soft);
    font-size: 0.75rem;
  }

  .plan-mode {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .plan-mode legend {
    width: 100%;
    margin-bottom: 6px;
    color: var(--ink-soft);
    font-size: 0.74rem;
  }

  .plan-mode-option {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--paper);
    color: var(--ink-soft);
    cursor: pointer;
    font-size: 0.78rem;
  }

  .plan-mode-option.is-selected {
    border-color: var(--chinese);
    background: var(--chinese-pale);
    color: var(--chinese-ink);
  }

  .plan-mode-option input {
    margin: 0;
    accent-color: var(--chinese);
  }

  .plan-editor {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 10px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
  }

  .plan-editor label {
    display: grid;
    gap: 5px;
    color: var(--ink-soft);
    font-size: 0.76rem;
  }

  .plan-editor input {
    width: 140px;
    min-height: 40px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    color: var(--ink);
    background: var(--card);
    font: inherit;
  }

  .plan-hint {
    margin: 0;
    color: var(--ink-soft);
    font-size: 0.74rem;
  }

  .page-state,
  .inline-state {
    display: grid;
    place-items: center;
    align-content: center;
    gap: 10px;
    min-height: 150px;
    padding: 20px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    color: var(--ink-soft);
    background: var(--card);
    font-size: 0.82rem;
    text-align: center;
  }

  .inline-state {
    min-height: 96px;
    border-radius: var(--radius-md);
    background: var(--paper-deep);
  }

  .inline-state p {
    margin: 0;
  }

  @media (max-width: 900px) {
    .plan-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  @media (max-width: 620px) {
    .settings-tabs {
      align-self: stretch;
    }

    .settings-tabs button {
      flex: 1;
    }

    .settings-heading h1 {
      font-size: 1.7rem;
    }

    .plan-book {
      max-width: 100%;
    }

    .plan-editor input {
      width: 100%;
    }

    .plan-editor label {
      width: 100%;
    }
  }
</style>
