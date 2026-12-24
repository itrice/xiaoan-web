<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { page } from "$app/state";
  import { authState } from "../../lib/auth.svelte";
  import type { ApiError } from "../../lib/api";
  import {
    autoWaitDescription,
    autoWaitNextAction,
    canCompleteDictation,
    dictationNavigation,
    dictationProgress
  } from "../../lib/dictation-flow";
  import {
    clearLearningSessionId,
    createLearningEventId,
    createLearningSession,
    fetchLearningAudio,
    getLearningSession,
    isLearningKind,
    isSubjectForKind,
    learningSessionStorageKey,
    readLearningSessionId,
    saveLearningSessionId,
    sendLearningEvent,
    type LearningEventInput,
    type LearningKind,
    type LearningSessionView,
    type LearningSubject
  } from "../../lib/learning-api";

  type Selection = { kind: LearningKind; subject: LearningSubject };

  const chooser = [
    {
      kind: "math" as const,
      subject: "math" as const,
      title: "数学基础",
      description: "诊断一个基础缺口，提示、独立重做和延迟复习。",
      tone: "math"
    },
    {
      kind: "dictation" as const,
      subject: "english" as const,
      title: "英语单词听写",
      description: "先听标准发音并自评；错词本场末尾重做一次，次日再听写。",
      tone: "english"
    },
    {
      kind: "dictation" as const,
      subject: "chinese" as const,
      title: "语文词语听写",
      description: "听音写词并由孩子自评；错词本场末尾统一订正一次。",
      tone: "chinese"
    }
  ];

  let selection = $state<Selection | null>(null);
  let view = $state<LearningSessionView | null>(null);
  let loading = $state(false);
  let busy = $state(false);
  let errorMessage = $state("");
  let feedbackMessage = $state("");
  let answerInput = $state("");
  let pendingEvent = $state<LearningEventInput | null>(null);
  let audioLoading = $state(false);
  let audioPlaying = $state(false);
  let audioElement: HTMLAudioElement | null = null;
  let audioObjectUrl = "";
  let audioId = "";
  let completedAudioId = $state("");
  let autoWaitRemaining = $state<number | null>(null);
  let autoWaitDeadline = 0;
  let autoWaitTimer: number | null = null;
  let pointerStartX: number | null = null;
  let requestSequence = 0;

  let task = $derived(view?.task || null);
  let presentation = $derived(task?.presentation || null);
  let isDictation = $derived(selection?.kind === "dictation");
  let dictationFlow = $derived(view?.dictationFlow ?? null);
  let dictationProgressState = $derived(
    dictationFlow ? dictationProgress(dictationFlow) : null
  );
  let dictationNav = $derived(
    dictationFlow ? dictationNavigation(dictationFlow) : null
  );
  let dictationCanComplete = $derived(
    dictationFlow && view
      ? canCompleteDictation(dictationFlow, view.allowedActions)
      : false
  );
  let isPaused = $derived(view?.session.status === "paused");
  let isFinished = $derived(
    Boolean(view && (view.completed || view.session.status === "completed" || view.session.status === "ended" || !view.task))
  );
  let canSubmitTyped = $derived(Boolean(answerInput.trim()) && !busy);

  function selectionTitle(value: Selection | null): string {
    if (!value) return "今日学习";
    if (value.subject === "math") return "数学基础";
    if (value.subject === "english") return "英语单词听写";
    return "语文词语听写";
  }

  function taskLabel(kind: string): string {
    const labels: Record<string, string> = {
      diagnostic: "先诊断这个知识缺口",
      repair: "修补最小知识缺口",
      independent: "独立再做一次",
      transfer: "换一道题验证变式",
      retention: "隔一段时间再保持",
      math_repair: "先修补一个关键步骤",
      math_transfer: "换一个新情境再试",
      math_retention: "隔一段时间再独立做",
      dictation_new: "先听，再写",
      dictation_retest: "再来听一次",
      dictation_repair: "把刚才没写稳的词再练一次"
    };
    return labels[kind] || "按步骤完成这一题";
  }

  function phaseLabel(phase: string): string {
    return taskLabel(phase);
  }

  function formatReviewDate(value: string | null | undefined): string {
    if (!value) return "完成本次后生成";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "完成本次后生成";
    return new Intl.DateTimeFormat("zh-CN", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(date);
  }

  function can(action: string): boolean {
    return Boolean(view?.allowedActions.includes(action)) && !busy;
  }

  function storageKey(selectionValue: Selection): string {
    return learningSessionStorageKey(
      authState.currentStudent?.id || 0,
      selectionValue.kind,
      selectionValue.subject
    );
  }

  function clearAutoWaitTimer() {
    if (autoWaitTimer !== null && typeof window !== "undefined") {
      window.clearInterval(autoWaitTimer);
    }
    autoWaitTimer = null;
    autoWaitDeadline = 0;
  }

  function cancelAutoWait() {
    clearAutoWaitTimer();
    autoWaitRemaining = null;
  }

  function releaseAudio() {
    audioElement?.pause();
    audioElement = null;
    audioId = "";
    audioPlaying = false;
    if (audioObjectUrl) {
      URL.revokeObjectURL(audioObjectUrl);
      audioObjectUrl = "";
    }
  }

  async function advanceAfterAutoWait(action: "next_item" | "begin_grading") {
    if (
      !selection ||
      !view ||
      busy ||
      view.session.status !== "active" ||
      view.dictationFlow?.phase !== "dictation"
    ) {
      return;
    }
    clearAutoWaitTimer();
    autoWaitRemaining = null;
    const input: LearningEventInput = {
      eventId: createLearningEventId(`auto_${action}`),
      kind: action,
      payload: { source: "web_auto_wait" }
    };
    const next = await runEvent(input, selection);
    if (
      action === "next_item" &&
      next?.session.status === "active" &&
      next.dictationFlow?.phase === "dictation" &&
      next.task?.presentation.audioId
    ) {
      // 第一词由用户点击启动后，浏览器已获得本次页面的播放许可；
      // 自动等待触发的下一词继续自动播放，形成完整的自动听写链路。
      void playCurrentAudio();
    }
  }

  function beginAutoWait(seconds: number) {
    clearAutoWaitTimer();
    autoWaitRemaining = Math.max(0, Math.round(seconds));
    if (autoWaitRemaining <= 0) {
      const flow = view?.dictationFlow;
      const action = flow ? autoWaitNextAction(flow) : null;
      if (action) void advanceAfterAutoWait(action);
      return;
    }
    autoWaitDeadline = Date.now() + autoWaitRemaining * 1000;
    autoWaitTimer = window.setInterval(() => {
      const remaining = Math.max(
        0,
        Math.ceil((autoWaitDeadline - Date.now()) / 1000)
      );
      autoWaitRemaining = remaining;
      if (remaining > 0) return;
      clearAutoWaitTimer();
      const flow = view?.dictationFlow;
      const action = flow ? autoWaitNextAction(flow) : null;
      if (action) void advanceAfterAutoWait(action);
    }, 250);
  }

  function applyView(
    next: LearningSessionView,
    selectionValue: Selection,
    { keepFeedback = false }: { keepFeedback?: boolean } = {}
  ) {
    const previousTaskId = view?.task?.id || "";
    const nextAudioId = next.task?.presentation.audioId || "";
    clearAutoWaitTimer();
    autoWaitRemaining = null;
    audioElement?.pause();
    audioPlaying = false;
    if (audioId !== nextAudioId) releaseAudio();
    if (
      previousTaskId !== (next.task?.id || "") ||
      completedAudioId !== nextAudioId
    ) {
      completedAudioId = "";
    }
    view = next;
    answerInput = "";
    pendingEvent = null;
    if (!keepFeedback) {
      feedbackMessage = next.result?.feedback || "";
    }
    if (next.completed || !next.task) {
      clearLearningSessionId(storageKey(selectionValue));
    } else {
      saveLearningSessionId(storageKey(selectionValue), next.session.id);
    }
    const remainingWait = next.dictationFlow?.autoWaitRemainingSeconds;
    if (
      next.session.status === "paused" &&
      remainingWait !== null &&
      remainingWait !== undefined
    ) {
      autoWaitRemaining = remainingWait;
    }
    if (
      next.session.status === "active" &&
      next.dictationFlow?.phase === "dictation" &&
      remainingWait !== null &&
      remainingWait !== undefined &&
      nextAudioId
    ) {
      completedAudioId = nextAudioId;
      beginAutoWait(remainingWait);
    }
  }

  async function openSelection(selectionValue: Selection, resume = true) {
    const sequence = ++requestSequence;
    cancelAutoWait();
    releaseAudio();
    selection = selectionValue;
    view = null;
    errorMessage = "";
    feedbackMessage = "";
    answerInput = "";
    pendingEvent = null;
    loading = true;
    try {
      if (resume) {
        const storedId = readLearningSessionId(storageKey(selectionValue));
        if (storedId) {
          try {
            const existing = await getLearningSession(storedId);
            if (sequence !== requestSequence) return;
            if (existing.session.kind === selectionValue.kind) {
              applyView(existing, selectionValue);
              return;
            }
          } catch {
            clearLearningSessionId(storageKey(selectionValue));
          }
        }
      }
      const created = await createLearningSession({
        kind: selectionValue.kind,
        subject: selectionValue.subject,
        requestId: createLearningEventId("start")
      });
      if (sequence !== requestSequence) return;
      applyView(created, selectionValue);
    } catch (error) {
      if (sequence !== requestSequence) return;
      const apiError = error as ApiError;
      errorMessage =
        apiError.message ||
        "暂时无法开始学习，请检查当前孩子的题目或词书设置。";
    } finally {
      if (sequence === requestSequence) loading = false;
    }
  }

  function choose(selectionValue: Selection) {
    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        `/practice?kind=${selectionValue.kind}&subject=${selectionValue.subject}`
      );
    }
    void openSelection(selectionValue, true);
  }

  function returnToChooser() {
    requestSequence += 1;
    cancelAutoWait();
    releaseAudio();
    selection = null;
    view = null;
    errorMessage = "";
    feedbackMessage = "";
    pendingEvent = null;
    loading = false;
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", "/practice");
    }
  }

  async function playCurrentAudio() {
    const currentAudioId = presentation?.audioId;
    if (!currentAudioId || audioLoading) return;
    cancelAutoWait();
    completedAudioId = "";
    errorMessage = "";
    audioLoading = true;
    try {
      if (!audioElement || audioId !== currentAudioId) {
        releaseAudio();
        const blob = await fetchLearningAudio(currentAudioId, "mp3");
        if (presentation?.audioId !== currentAudioId) return;
        audioObjectUrl = URL.createObjectURL(blob);
        audioId = currentAudioId;
        audioElement = new Audio(audioObjectUrl);
        audioElement.addEventListener("ended", () => {
          audioPlaying = false;
          if (audioId !== currentAudioId) return;
          completedAudioId = currentAudioId;
          const activeFlow = view?.dictationFlow;
          if (
            view?.session.status === "active" &&
            activeFlow?.phase === "dictation" &&
            view.task?.presentation.audioId === currentAudioId
          ) {
            beginAutoWait(activeFlow.autoWaitSeconds);
          }
        });
        audioElement.addEventListener("error", () => {
          audioPlaying = false;
          if (audioId === currentAudioId) {
            errorMessage = "音频没有播放成功，请再点一次重听。";
          }
        });
      }
      audioElement.pause();
      audioElement.currentTime = 0;
      audioPlaying = true;
      await audioElement.play().catch(() => {
        audioPlaying = false;
        errorMessage = "音频没有开始，请再点一次“播放发音”。";
      });
    } catch (error) {
      const apiError = error as ApiError;
      errorMessage =
        apiError.message || "音频暂时无法播放，可以通过纸笔听写继续。";
    } finally {
      audioLoading = false;
    }
  }

  async function runEvent(
    input: LearningEventInput,
    selectionValue: Selection
  ): Promise<LearningSessionView | null> {
    busy = true;
    errorMessage = "";
    try {
      const next = await sendLearningEvent(view!.session.id, input);
      applyView(next, selectionValue);
      if (next.result?.feedback) feedbackMessage = next.result.feedback;
      return next;
    } catch (error) {
      const apiError = error as ApiError;
      errorMessage = apiError.message || "提交没有完成，请重试。";
      if (!apiError.status || apiError.status >= 500) pendingEvent = input;
      return null;
    } finally {
      busy = false;
    }
  }

  function emit(
    kind: LearningEventInput["kind"],
    payload?: Record<string, unknown>
  ) {
    if (!selection || !view || busy) return;
    const input: LearningEventInput = {
      eventId: createLearningEventId(kind),
      kind,
      payload
    };
    void runEvent(input, selection);
  }

  function submitTypedAnswer(event: SubmitEvent) {
    event.preventDefault();
    if (isDictation || !canSubmitTyped || !can("submit_answer")) return;
    emit("submit_answer", {
      answerMode: "typed",
      answer: answerInput.trim()
    });
  }

  function submitSelfReport(
    result: "correct" | "incorrect",
    kind: "submit_answer" | "record_repair" = "submit_answer"
  ) {
    if (!isDictation || !can(kind) || !task?.answerRevealed) return;
    emit(kind, {
      answerMode: "paper_self_check",
      result
    });
  }

  function beginDictationGrading() {
    if (
      !isDictation ||
      !view ||
      !selection ||
      busy ||
      dictationFlow?.phase !== "dictation" ||
      !dictationCanComplete
    ) {
      return;
    }
    cancelAutoWait();
    audioElement?.pause();
    audioPlaying = false;
    emit("begin_grading", { source: "web_manual_complete" });
  }

  function navigateDictation(
    direction: "previous_item" | "next_item"
  ) {
    if (!view || !selection || busy || !dictationFlow || !dictationNav) return;
    if (!can(direction)) return;
    if (direction === "previous_item" && !dictationNav.previous) return;
    if (direction === "next_item" && !dictationNav.next) return;
    cancelAutoWait();
    audioElement?.pause();
    audioPlaying = false;
    emit(direction, { source: "web_navigation" });
  }

  function pauseSession() {
    if (!view || !selection || busy) return;
    audioElement?.pause();
    audioPlaying = false;
    if (
      isDictation &&
      dictationFlow?.phase === "dictation" &&
      autoWaitRemaining !== null
    ) {
      const remaining = Math.max(0, autoWaitRemaining);
      clearAutoWaitTimer();
      autoWaitRemaining = remaining;
      emit("pause", { autoWaitRemainingSeconds: remaining });
      return;
    }
    cancelAutoWait();
    emit("pause");
  }

  function resumeSession() {
    if (!view || !selection || busy) return;
    emit("resume");
  }

  function handlePracticeKeydown(event: KeyboardEvent) {
    if (!isDictation || busy || !view?.task) return;
    const target = event.target as HTMLElement | null;
    if (
      target?.closest("input, textarea, select, button, a, [contenteditable]")
    ) {
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      navigateDictation("previous_item");
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      navigateDictation("next_item");
    }
  }

  function handleTaskPointerDown(event: PointerEvent) {
    if (!isDictation || busy) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, input, a, textarea, select")) return;
    pointerStartX = event.clientX;
  }

  function handleTaskPointerUp(event: PointerEvent) {
    if (pointerStartX === null || !isDictation) return;
    const delta = event.clientX - pointerStartX;
    pointerStartX = null;
    if (Math.abs(delta) < 56) return;
    navigateDictation(delta < 0 ? "next_item" : "previous_item");
  }

  function retryPending() {
    if (!pendingEvent || !selection || busy) return;
    void runEvent(pendingEvent, selection);
  }

  function endCurrentSession() {
    if (!selection) return;
    if (typeof window !== "undefined" && !window.confirm("要结束这次学习吗？已提交的结果会保留。")) return;
    emit("end_session");
  }

  onMount(() => {
    const kindParam = page.url.searchParams.get("kind");
    const subjectParam = page.url.searchParams.get("subject");
    if (
      isLearningKind(kindParam) &&
      isSubjectForKind(kindParam, subjectParam)
    ) {
      void openSelection(
        { kind: kindParam, subject: subjectParam },
        true
      );
    }
  });

  onDestroy(() => {
    requestSequence += 1;
    cancelAutoWait();
    releaseAudio();
  });
</script>

<svelte:window onkeydown={handlePracticeKeydown} />

<svelte:head>
  <title>{selectionTitle(selection)} · 小步学习</title>
  <meta
    name="description"
    content="按提示、独立尝试和间隔复习完成今天的基础学习。"
  />
</svelte:head>

<section class="learning-page" aria-labelledby="learning-title">
  <header class="learning-heading">
    <div>
      <p class="eyebrow">今天的 10–15 分钟</p>
      <h1 id="learning-title">{selectionTitle(selection)}</h1>
    </div>
    {#if selection && view}
      <button class="ghost-button" type="button" onclick={returnToChooser} disabled={busy}>
        换一项学习
      </button>
    {/if}
  </header>

  {#if !selection}
    <div class="choice-intro">
      <h2>今天想先走哪一步？</h2>
      <p>每次只完成一组。系统会根据当前孩子的到期内容安排任务。</p>
    </div>
    <div class="choice-grid">
      {#each chooser as item}
        <button
          class={`choice-card tone-${item.tone}`}
          type="button"
          onclick={() => choose({ kind: item.kind, subject: item.subject })}
        >
          <span>{item.kind === "math" ? "数学" : item.subject === "english" ? "英语" : "语文"}</span>
          <strong>{item.title}</strong>
          <small>{item.description}</small>
        </button>
      {/each}
    </div>
    <p class="legacy-links">
      需要查看完整词表、听写计划或调整教材？
      <a href="/parent">进入家长设置</a>
      <a href="/english">英语词库</a>
      <a href="/chinese">语文字词</a>
    </p>
  {:else if loading}
    <div class="state-card" role="status">
      <span class="loading-dot" aria-hidden="true"></span>
      <p>正在准备 {selectionTitle(selection)}…</p>
    </div>
  {:else if errorMessage && !view}
    <div class="state-card error" role="alert">
      <h2>这一步暂时没有准备好</h2>
      <p>{errorMessage}</p>
      <div class="state-actions">
        <button class="primary-action" type="button" onclick={() => selection && choose(selection)}>
          再试一次
        </button>
        <button class="ghost-button" type="button" onclick={returnToChooser}>
          选择其他学习
        </button>
      </div>
    </div>
  {:else if view && isFinished}
    <div class="state-card complete" role="status">
      <span class="complete-mark" aria-hidden="true">✓</span>
      <h2>这一组完成了</h2>
      {#if feedbackMessage}<p>{feedbackMessage}</p>{/if}
      {#if view.dictationResult}
        <p>
          自评正确 {view.dictationResult.summary.correctCount} 项 · 自评错误
          {view.dictationResult.summary.incorrectCount} 项 · 已重做错词
          {view.dictationResult.summary.repairedCount} / {view.dictationResult.summary.retryCount} 项。
        </p>
        <p>
          次日再次听写：{formatReviewDate(
            view.dictationResult.summary.nextReviewAt
          )}。
        </p>
      {:else}
        <p>
          已完成 {view.progress.completed} / {view.progress.total} 项。下一次复习会自动安排。
        </p>
      {/if}
      {#if view.mathFlow?.reviewPlan}
        <p>
          下次复习：{view.mathFlow.reviewPlan.knowledgePoint} ·
          {formatReviewDate(view.mathFlow.reviewPlan.nextReviewAt)}
        </p>
      {/if}
      <div class="state-actions">
        <button class="primary-action" type="button" onclick={() => selection && void openSelection(selection, false)}>
          再学一组
        </button>
        <button class="ghost-button" type="button" onclick={returnToChooser}>
          换一项学习
        </button>
      </div>
    </div>
  {:else if view && isPaused}
    <div class="state-card" role="status">
      <h2>学习已暂停</h2>
      <p>
        进度已经保留。准备好后再接着完成当前这一项。
        {#if autoWaitRemaining !== null}
          自动播放已冻结在 {autoWaitRemaining} 秒，继续后会从剩余时间恢复。
        {/if}
      </p>
      <div class="state-actions">
        <button class="primary-action" type="button" onclick={resumeSession} disabled={busy}>
          继续学习
        </button>
        <button class="ghost-button" type="button" onclick={endCurrentSession} disabled={busy}>
          结束本次
        </button>
      </div>
    </div>
  {:else if view && task && presentation}
    <div class="session-topline">
      <div class="progress-copy">
        {#if isDictation && dictationFlow && dictationProgressState}
          <strong>
            第 {dictationFlow.currentIndex + 1} / {Math.max(
              dictationFlow.currentTotal,
              1
            )} 项
          </strong>
          <span>{dictationProgressState.label}</span>
        {:else}
          <strong>{view.progress.completed + 1} / {Math.max(view.progress.total, 1)}</strong>
          <span>{taskLabel(task.phase || task.taskKind)}</span>
        {/if}
      </div>
      <div class="progress-track" aria-hidden="true">
        <i
          style={`width:${
            isDictation && dictationProgressState
              ? Math.min(
                  100,
                  Math.round(
                    (dictationProgressState.completed /
                      Math.max(dictationProgressState.total, 1)) *
                      100
                  )
                )
              : Math.min(
                  100,
                  Math.round(
                    (view.progress.completed /
                      Math.max(view.progress.total, 1)) *
                      100
                  )
                )
          }%`}
        ></i>
      </div>
    </div>

    {#if feedbackMessage}
      <p class="feedback-banner" role="status">{feedbackMessage}</p>
    {/if}

    {#if !isDictation && view.mathFlow}
      <section class="math-flow-panel" aria-label="数学学习闭环">
        <div class="flow-heading">
          <div>
            <span>当前知识缺口</span>
            <strong>{view.mathFlow.focus.selectedGap || "数学基础"}</strong>
          </div>
          <span class="flow-phase">{phaseLabel(view.mathFlow.phase)}</span>
        </div>
        {#if view.mathFlow.focus.reason}
          <p>{view.mathFlow.focus.reason}</p>
        {/if}
        <ol class="flow-steps">
          {#each ["diagnostic", "repair", "independent", "transfer"] as phase}
            <li class:done={view.mathFlow.steps.some((step) => step.phase === phase && step.status === "completed")} class:current={view.mathFlow.phase === phase}>
              {phaseLabel(phase)}
            </li>
          {/each}
        </ol>
        {#if view.mathFlow.reviewPlan?.nextReviewAt}
          <p class="review-note">
            下次复习：{formatReviewDate(view.mathFlow.reviewPlan.nextReviewAt)}
            {#if view.mathFlow.reviewPlan.intervalDays}
              · {view.mathFlow.reviewPlan.intervalDays} 天后
            {/if}
          </p>
        {/if}
      </section>
    {/if}

    {#if errorMessage}
      <div class="inline-error" role="alert">
        <span>{errorMessage}</span>
        {#if pendingEvent}
          <button type="button" onclick={retryPending} disabled={busy}>用同一份记录重试</button>
        {/if}
      </div>
    {/if}

    <article
      class="task-card"
      onpointerdown={handleTaskPointerDown}
      onpointerup={handleTaskPointerUp}
    >
      {#if isDictation}
        <div class="dictation-stage">
          <p class="task-kicker">
            {dictationFlow?.phase === "retry"
              ? "错词重做 · 本场仅一次"
              : dictationFlow?.phase === "grading"
                ? "第一遍核对批改"
                : selection.subject === "english"
                  ? "听音拼写"
                  : "听音写词"}
          </p>
          <h2>
            {dictationFlow?.phase === "retry"
              ? "重听并订正这个错词"
              : dictationFlow?.phase === "grading"
                ? "核对刚才写的答案"
                : selection.subject === "english"
                  ? "听一听，再把这个英语单词写出来"
                  : "听一听，再把听到的词语写出来"}
          </h2>
          {#if dictationFlow?.phase === "dictation"}
            <p class="task-note">
              先完整听完并写下这一组词。到达最后一个词后点击“完成听写”，或等待倒计时结束，再统一核对答案和自评。
            </p>
            <div class="auto-wait-note">
              <strong>
                {#if autoWaitRemaining !== null}
                  {autoWaitRemaining} 秒后
                  {dictationFlow.isLast ? "进入核对批改" : "自动播放下一词"}
                {:else if audioPlaying}
                  正在播放标准发音
                {:else}
                  {autoWaitDescription(dictationFlow.autoWaitSeconds)}
                {/if}
              </strong>
              <span>暂停会冻结倒计时；手动切换会取消本轮倒计时。</span>
            </div>
          {:else if dictationFlow?.phase === "grading"}
            <p class="task-note">
              先对照参考答案自评。点击“正确”或“错误”会立即保存并自动进入下一词；需要修改时可点“上一个”返回。
            </p>
          {:else if dictationFlow?.phase === "retry"}
            <p class="task-note">
              这是本场末尾统一重做。听一遍并订正后，再自评一次；每个错词只重做一次，之后都会安排次日再次听写。
            </p>
          {/if}

          <button
            class="audio-button"
            type="button"
            onclick={playCurrentAudio}
            disabled={audioLoading || !presentation.audioId}
          >
            <span class="audio-icon" aria-hidden="true">{audioPlaying ? "◉" : "▶"}</span>
            {audioLoading
              ? "正在准备发音…"
              : audioPlaying
                ? "正在播放，可再点重听"
                : dictationFlow?.phase === "dictation"
                  ? "播放标准发音"
                  : "重听当前词"}
          </button>

          {#if dictationFlow?.phase === "dictation" && presentation.dictationCue}
            <div class="hint-box dictation-cue" role="note">
              <strong>
                {presentation.dictationCue.type === "pinyin" ? "拼音" : "释义提示"}
              </strong>
              <p>{presentation.dictationCue.text}</p>
            </div>
          {/if}

          {#if presentation.hint}
            <div class="hint-box">
              <strong>本次提示</strong>
              <p>{presentation.hint}</p>
            </div>
          {/if}

          {#if dictationFlow && dictationNav}
            <nav class="dictation-navigation" aria-label="听写词条导航">
              <button
                class="ghost-button"
                type="button"
                onclick={() => navigateDictation("previous_item")}
                disabled={busy || !dictationNav.previous || !can("previous_item")}
                aria-label={
                  dictationNav.previous ? "上一个词条" : "当前是第一个词条"
                }
              >
                上一个
              </button>
              <span class="dictation-position">
                {dictationFlow.currentIndex + 1} / {Math.max(
                  dictationFlow.currentTotal,
                  1
                )}
              </span>
              {#if dictationFlow.phase === "dictation" && dictationFlow.isLast}
                <button
                  class="primary-action"
                  type="button"
                  onclick={beginDictationGrading}
                  disabled={busy || !dictationCanComplete}
                >
                  完成听写
                </button>
              {:else}
                <button
                  class="ghost-button"
                  type="button"
                  onclick={() => navigateDictation("next_item")}
                  disabled={busy || !dictationNav.next || !can("next_item")}
                  aria-label={
                    dictationNav.next ? "下一个词条" : "当前是最后一个词条"
                  }
                >
                  下一个
                </button>
              {/if}
            </nav>
          {/if}
        </div>

        {#if task.answerRevealed}
          <section class="answer-panel" aria-label="核对答案">
            <span>参考写法</span>
            <strong class="dictation-answer">{presentation.answer}</strong>
            {#if presentation.phonetic}<p class="pronunciation">{presentation.phonetic}</p>{/if}
            {#if presentation.meaning}<p>{presentation.meaning}</p>{/if}
            {#if presentation.example}
              <blockquote>
                {presentation.example}
                {#if presentation.exampleTranslation}<span>{presentation.exampleTranslation}</span>{/if}
              </blockquote>
            {/if}
          </section>

          {#if dictationFlow?.phase === "retry"}
            {#if can("record_repair")}
              <div class="paper-check-actions">
                <button
                  class="primary-action"
                  type="button"
                  onclick={() => submitSelfReport("correct", "record_repair")}
                  disabled={busy}
                >
                  订正后写对了
                </button>
                <button
                  class="secondary-action"
                  type="button"
                  onclick={() => submitSelfReport("incorrect", "record_repair")}
                  disabled={busy}
                >
                  订正后还需练习
                </button>
              </div>
              <p class="evidence-note">
                无论本次自评结果如何，这个词都会安排次日再次听写。
              </p>
            {/if}
          {:else if dictationFlow?.phase === "grading" && can("submit_answer")}
            <div class="paper-check-actions">
              <button
                class="primary-action"
                type="button"
                onclick={() => submitSelfReport("correct", "submit_answer")}
                disabled={busy}
              >
                自评正确
              </button>
              <button
                class="secondary-action"
                type="button"
                onclick={() => submitSelfReport("incorrect", "submit_answer")}
                disabled={busy}
              >
                自评错误
              </button>
            </div>
            <p class="evidence-note">
              自评正确或错误都会以孩子的判断为准，并直接保存；该词会安排次日再次听写。
            </p>
          {/if}
        {:else}
          {#if !isDictation}
            <div class="alternate-modes">
              {#if can("request_hint")}
                <button class="text-action" type="button" onclick={() => emit("request_hint")} disabled={busy}>
                  需要一点提示
                </button>
              {/if}
              {#if can("reveal_answer")}
                <button class="text-action" type="button" onclick={() => emit("reveal_answer")} disabled={busy}>
                  我写在纸上了，核对答案
                </button>
              {/if}
            </div>
          {/if}
        {/if}
      {:else}
        <div class="math-stage">
          <p class="task-kicker">{presentation.knowledgePoint || "数学基础"}</p>
          <h2>{taskLabel(task.phase || task.taskKind)}</h2>
          <p class="question-copy">{presentation.question}</p>

          {#if presentation.hint}
            <div class="hint-box">
              <strong>提示 {task.hintLevel}</strong>
              <p>{presentation.hint}</p>
            </div>
          {/if}

          {#if task.answerRevealed}
            <section class="answer-panel math-answer" aria-label="答案与讲解">
              <span>参考答案</span>
              <strong>{presentation.answer}</strong>
              {#if presentation.analysis}<p>{presentation.analysis}</p>{/if}
              {#if presentation.methodSteps?.length}
                <ol>
                  {#each presentation.methodSteps as step}
                    <li>{step}</li>
                  {/each}
                </ol>
              {/if}
            </section>
          {/if}

          <form class="typed-form" onsubmit={submitTypedAnswer}>
            <label>
              <span>{task.answerRevealed ? "看完后独立重做一次" : "写下你的答案"}</span>
              <input
                name="answer"
                autocomplete="off"
                bind:value={answerInput}
                placeholder="写出结果或解题思路要点…"
                disabled={busy}
              />
            </label>
            <button class="primary-action" type="submit" disabled={!canSubmitTyped || !can("submit_answer")}>
              {busy ? "正在判断…" : "提交这次作答"}
            </button>
          </form>

          <div class="alternate-modes">
            {#if task.hintLevel < 5 && can("request_hint")}
              <button class="text-action" type="button" onclick={() => emit("request_hint")} disabled={busy}>
                给我一级提示
              </button>
            {/if}
            {#if !task.answerRevealed && can("reveal_answer")}
              <button class="text-action" type="button" onclick={() => emit("reveal_answer")} disabled={busy}>
                充分尝试后查看答案
              </button>
            {/if}
          </div>
          {#if task.answerRevealed}
            <p class="evidence-note">查看答案后的重做会作为受提示练习记录，不会直接提升为独立掌握。</p>
          {/if}
        </div>
      {/if}
    </article>

    <footer class="session-controls">
      {#if can("pause")}
        <button class="ghost-button" type="button" onclick={pauseSession} disabled={busy}>
          暂停一下
        </button>
      {/if}
      <button class="ghost-button quiet" type="button" onclick={endCurrentSession} disabled={busy}>
        结束本次
      </button>
    </footer>
  {:else if errorMessage}
    <div class="state-card error" role="alert">
      <p>{errorMessage}</p>
      <button class="primary-action" type="button" onclick={() => selection && void openSelection(selection, false)}>
        重新开始
      </button>
    </div>
  {/if}
</section>

<style>
  .learning-page {
    display: grid;
    width: min(100%, 940px);
    min-height: calc(100dvh - 154px);
    margin: 0 auto;
    align-content: start;
    gap: 18px;
    padding: 8px 0 30px;
  }

  .learning-heading {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 16px;
  }

  .eyebrow,
  .task-kicker {
    margin: 0 0 5px;
    color: var(--math-ink);
    font-size: 0.8rem;
    font-weight: 750;
    letter-spacing: 0.08em;
  }

  h1 {
    margin: 0;
    font-family: var(--display);
    font-size: clamp(1.9rem, 4vw, 2.85rem);
    font-weight: 650;
    letter-spacing: -0.035em;
    line-height: 1.15;
  }

  .choice-intro {
    margin-top: 6px;
  }

  .choice-intro h2 {
    margin: 0 0 6px;
    font-size: 1.3rem;
  }

  .choice-intro p,
  .legacy-links,
  .task-note,
  .evidence-note,
  .task-card p {
    color: var(--ink-soft);
  }

  .choice-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px;
  }

  .choice-card {
    display: grid;
    min-height: 184px;
    align-content: start;
    gap: 8px;
    padding: 22px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    color: var(--ink);
    background: var(--card);
    text-align: left;
    box-shadow: var(--shadow-sm);
    cursor: pointer;
    transition: transform 160ms ease, box-shadow 160ms ease;
  }

  .choice-card:hover {
    transform: translateY(-2px);
    box-shadow: var(--shadow-md);
  }

  .choice-card > span {
    width: fit-content;
    padding: 4px 9px;
    border-radius: var(--radius-pill);
    font-size: 0.78rem;
    font-weight: 700;
  }

  .choice-card.tone-math > span {
    color: var(--math-ink);
    background: var(--math-pale);
  }

  .choice-card.tone-english > span {
    color: var(--english-ink);
    background: var(--english-pale);
  }

  .choice-card.tone-chinese > span {
    color: var(--chinese-ink);
    background: var(--chinese-pale);
  }

  .choice-card strong {
    font-size: 1.15rem;
  }

  .choice-card small {
    color: var(--ink-soft);
    font-size: 0.9rem;
    line-height: 1.55;
  }

  .legacy-links {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 16px;
    margin: 6px 0 0;
    font-size: 0.88rem;
  }

  .legacy-links a,
  .text-action,
  .inline-error button {
    padding: 0;
    border: 0;
    color: var(--math-ink);
    background: none;
    font-weight: 650;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }

  .state-card {
    display: grid;
    min-height: 280px;
    place-items: center;
    align-content: center;
    gap: 10px;
    padding: 30px;
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    background: var(--card);
    text-align: center;
    box-shadow: var(--shadow-md);
  }

  .state-card h2,
  .state-card p {
    margin: 0;
  }

  .state-card.error {
    background: linear-gradient(180deg, var(--card), var(--error-pale));
  }

  .complete-mark {
    display: grid;
    width: 58px;
    height: 58px;
    place-items: center;
    border-radius: 50%;
    color: var(--english-ink);
    background: var(--english-pale);
    font-size: 1.8rem;
    font-weight: 700;
  }

  .state-actions,
  .alternate-modes,
  .session-controls,
  .paper-check-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
  }

  .primary-action,
  .secondary-action,
  .ghost-button,
  .audio-button,
  .dictation-navigation button {
    min-height: 46px;
    padding: 0 18px;
    border-radius: var(--radius-pill);
    font-weight: 700;
    cursor: pointer;
  }

  .primary-action {
    border: 0;
    color: var(--primary-ink);
    background: var(--primary);
  }

  .secondary-action {
    border: 1px solid var(--notice);
    color: #725021;
    background: var(--notice-pale);
  }

  .ghost-button {
    border: 1px solid var(--line);
    color: var(--ink-soft);
    background: var(--card);
  }

  .ghost-button.quiet {
    border-color: transparent;
    background: transparent;
  }

  button:disabled {
    cursor: not-allowed;
    opacity: 0.58;
  }

  .session-topline {
    display: grid;
    gap: 8px;
  }

  .progress-copy {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }

  .progress-copy strong {
    font-family: var(--latin);
    font-size: 1.15rem;
    color: var(--math-ink);
  }

  .progress-copy span {
    color: var(--ink-soft);
    font-size: 0.9rem;
  }

  .progress-track {
    height: 7px;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--math-pale);
  }

  .progress-track i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--math);
    transition: width 200ms ease;
  }

  .feedback-banner,
  .inline-error {
    margin: 0;
    padding: 12px 15px;
    border-radius: var(--radius-md);
    background: var(--english-pale);
    color: var(--english-ink);
  }

  .inline-error {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    color: #8a3e2e;
    background: var(--error-pale);
  }

  .task-card {
    display: grid;
    gap: 20px;
    padding: clamp(22px, 5vw, 42px);
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    background: var(--card);
    box-shadow: var(--shadow-lg);
  }

  .dictation-stage,
  .math-stage {
    display: grid;
    gap: 14px;
  }

  .auto-wait-note {
    display: grid;
    gap: 3px;
    padding: 11px 14px;
    border-radius: var(--radius-md);
    color: var(--english-ink);
    background: var(--english-pale);
    font-size: 0.86rem;
  }

  .auto-wait-note span {
    color: var(--ink-soft);
    font-size: 0.76rem;
  }

  .dictation-navigation {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 10px;
  }

  .dictation-navigation button:first-child {
    justify-self: start;
  }

  .dictation-navigation button:last-child {
    justify-self: end;
  }

  .dictation-position {
    color: var(--ink-soft);
    font-family: var(--latin);
    font-size: 0.82rem;
    font-weight: 700;
  }

  .task-card h2 {
    margin: 0;
    font-family: var(--display);
    font-size: clamp(1.35rem, 3vw, 2rem);
    line-height: 1.3;
  }

  .audio-button {
    display: inline-flex;
    width: fit-content;
    min-height: 56px;
    align-items: center;
    gap: 10px;
    border: 0;
    color: #184c35;
    background: var(--english);
    box-shadow: var(--shadow-sm);
  }

  .audio-icon {
    display: grid;
    width: 28px;
    height: 28px;
    place-items: center;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.72);
    font-size: 0.72rem;
  }

  .hint-box,
  .answer-panel {
    padding: 16px 18px;
    border-radius: var(--radius-md);
    background: var(--math-pale);
  }

  .hint-box strong,
  .answer-panel > span {
    color: var(--math-ink);
    font-size: 0.85rem;
    font-weight: 750;
  }

  .hint-box p {
    margin: 4px 0 0;
    color: var(--ink);
  }

  .dictation-cue {
    background: var(--english-pale);
  }

  .dictation-cue strong {
    color: var(--english-ink);
  }

  .dictation-cue p {
    font-size: 1.18rem;
    font-weight: 700;
    letter-spacing: 0.03em;
  }

  .answer-panel {
    display: grid;
    gap: 8px;
    background: var(--english-pale);
  }

  .answer-panel > span {
    color: var(--english-ink);
  }

  .dictation-answer {
    font-family: var(--display);
    font-size: clamp(1.8rem, 4vw, 2.6rem);
    letter-spacing: 0.03em;
  }

  .pronunciation {
    margin: 0;
    color: var(--ink-soft);
    font-family: var(--latin);
  }

  .answer-panel blockquote {
    margin: 4px 0 0;
    padding-left: 12px;
    border-left: 3px solid var(--english);
    color: var(--ink);
  }

  .answer-panel blockquote span {
    display: block;
    margin-top: 2px;
    color: var(--ink-soft);
    font-size: 0.9rem;
  }

  .typed-form {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: end;
    gap: 12px;
  }

  .typed-form label {
    display: grid;
    gap: 7px;
    color: var(--ink-soft);
    font-size: 0.9rem;
    font-weight: 650;
  }

  .math-flow-panel {
    display: grid;
    gap: 10px;
    padding: 16px 18px;
    border: 1px solid color-mix(in srgb, var(--math) 28%, var(--line));
    border-radius: var(--radius-md);
    background: linear-gradient(135deg, var(--math-pale), #fffdf9);
  }

  .math-flow-panel p {
    margin: 0;
    color: var(--ink-soft);
    line-height: 1.55;
  }

  .flow-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .flow-heading div {
    display: grid;
    gap: 2px;
  }

  .flow-heading span {
    color: var(--ink-soft);
    font-size: 0.78rem;
  }

  .flow-heading strong {
    color: var(--math-ink);
    font-size: 1.05rem;
  }

  .flow-phase {
    padding: 5px 10px;
    border-radius: var(--radius-pill);
    color: var(--math-ink) !important;
    background: #fff;
    font-weight: 700;
  }

  .flow-steps {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 7px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .flow-steps li {
    padding: 7px 8px;
    border: 1px solid var(--line);
    border-radius: 10px;
    color: var(--ink-soft);
    background: rgba(255, 255, 255, 0.65);
    font-size: 0.74rem;
    line-height: 1.35;
    text-align: center;
  }

  .flow-steps li.done {
    border-color: color-mix(in srgb, var(--math) 35%, var(--line));
    color: var(--math-ink);
    background: #fff;
  }

  .flow-steps li.current {
    border-color: var(--math);
    color: #fff;
    background: var(--math);
    font-weight: 700;
  }

  .review-note {
    font-size: 0.82rem;
  }

  .typed-form input {
    width: 100%;
    min-height: 52px;
    padding: 0 15px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-md);
    color: var(--ink);
    background: var(--paper);
    font-size: 1.08rem;
  }

  .typed-form input:focus {
    outline: 3px solid rgba(65, 139, 102, 0.24);
    border-color: var(--primary);
  }

  .session-controls {
    justify-content: space-between;
  }

  .session-controls .quiet {
    margin-left: auto;
  }

  @media (max-width: 760px) {
    .choice-grid {
      grid-template-columns: 1fr;
    }

    .choice-card {
      min-height: 0;
    }

    .typed-form {
      grid-template-columns: 1fr;
    }

    .typed-form .primary-action,
    .audio-button {
      width: 100%;
      justify-content: center;
    }
  }

  @media (max-width: 520px) {
    .learning-heading {
      align-items: flex-start;
      flex-direction: column;
    }

    .learning-heading .ghost-button {
      min-height: 40px;
    }

    .task-card {
      padding: 20px 16px;
    }

    .progress-copy {
      align-items: flex-start;
      flex-direction: column;
      gap: 2px;
    }
  }
</style>
