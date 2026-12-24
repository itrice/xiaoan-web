<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { page } from "$app/state";
  import { authState } from "../../lib/auth.svelte";
  import type { ApiError } from "../../lib/api";
  import { protectedImage } from "../../lib/protected-image";
  import { calculationLayoutLabel } from "../../lib/question-types";
  import {
    clearLearningSessionId,
    createLearningEventId,
    createLearningSession,
    fetchLearningAudio,
    fetchLearningTaskAsset,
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
    type LearningSubject,
    type LearningTaskAsset
  } from "../../lib/learning-api";

  type Selection = { kind: LearningKind; subject: LearningSubject };
  type LoadedTaskAsset = LearningTaskAsset & { objectUrl: string };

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
      description: "先听标准发音，再拼写；错词会安排纠正和重测。",
      tone: "english"
    },
    {
      kind: "dictation" as const,
      subject: "chinese" as const,
      title: "语文词语听写",
      description: "听音写词，支持纸笔自评，也支持词语键入练习。",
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
  let requestSequence = 0;
  let taskImages = $state<LoadedTaskAsset[]>([]);
  let taskImagesLoading = $state(false);
  let taskImagesError = $state("");
  let taskImagePreview = $state<LoadedTaskAsset | null>(null);
  let taskImageRequest = 0;
  let taskImageAbort: AbortController | null = null;

  let task = $derived(view?.task || null);
  let presentation = $derived(task?.presentation || null);
  let isDictation = $derived(selection?.kind === "dictation");
  let isPaused = $derived(view?.session.status === "paused");
  let isFinished = $derived(
    Boolean(view && (view.completed || view.session.status === "completed" || view.session.status === "ended" || !view.task))
  );
  let taskAssets = $derived(presentation?.assets || []);
  let taskContentReady = $derived(
    taskAssets.length === 0 ||
      (!taskImagesLoading &&
        !taskImagesError &&
        taskImages.length === taskAssets.length)
  );
  let canSubmitTyped = $derived(
    Boolean(answerInput.trim()) && taskContentReady && !busy
  );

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

  function releaseTaskImages() {
    taskImageRequest += 1;
    taskImageAbort?.abort();
    taskImageAbort = null;
    taskImagesLoading = false;
    taskImagesError = "";
    taskImagePreview = null;
    for (const image of taskImages) {
      URL.revokeObjectURL(image.objectUrl);
    }
    taskImages = [];
  }

  function openTaskImagePreview(image: LoadedTaskAsset) {
    taskImagePreview = image;
  }

  async function loadTaskImages(nextTask = task) {
    if (!nextTask || !view?.session.id) return;
    const assets = nextTask.presentation.assets || [];
    releaseTaskImages();
    if (!assets.length) return;

    const request = ++taskImageRequest;
    const controller = new AbortController();
    taskImageAbort = controller;
    taskImagesLoading = true;
    const loaded: LoadedTaskAsset[] = [];
    try {
      for (const asset of assets) {
        const blob = await fetchLearningTaskAsset(
          view.session.id,
          nextTask.id,
          asset.assetRef,
          controller.signal
        );
        if (request !== taskImageRequest) {
          for (const image of loaded) URL.revokeObjectURL(image.objectUrl);
          return;
        }
        loaded.push({
          ...asset,
          objectUrl: URL.createObjectURL(blob)
        });
      }
      taskImages = loaded;
    } catch {
      for (const image of loaded) URL.revokeObjectURL(image.objectUrl);
      if (request !== taskImageRequest) return;
      taskImagesError =
        "这道题的题目图片暂时无法加载。图片没有显示完整前，请不要凭题目标题猜题。";
    } finally {
      if (request === taskImageRequest) {
        taskImagesLoading = false;
        taskImageAbort = null;
      }
    }
  }

  function applyView(
    next: LearningSessionView,
    selectionValue: Selection,
    { keepFeedback = false }: { keepFeedback?: boolean } = {}
  ) {
    if (audioId !== (next.task?.presentation.audioId || "")) releaseAudio();
    const previousTaskId = task?.id || "";
    view = next;
    answerInput = "";
    pendingEvent = null;
    if ((next.task?.id || "") !== previousTaskId) {
      void loadTaskImages(next.task || null);
    }
    if (!keepFeedback) {
      feedbackMessage = next.result?.feedback || "";
    }
    if (next.completed || !next.task) {
      clearLearningSessionId(storageKey(selectionValue));
    } else {
      saveLearningSessionId(storageKey(selectionValue), next.session.id);
    }
  }

  async function openSelection(selectionValue: Selection, resume = true) {
    const sequence = ++requestSequence;
    releaseAudio();
    releaseTaskImages();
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
    releaseAudio();
    releaseTaskImages();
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
        });
      }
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

  async function runEvent(input: LearningEventInput, selectionValue: Selection) {
    busy = true;
    errorMessage = "";
    try {
      const next = await sendLearningEvent(view!.session.id, input);
      applyView(next, selectionValue);
      if (next.result?.feedback) feedbackMessage = next.result.feedback;
    } catch (error) {
      const apiError = error as ApiError;
      errorMessage = apiError.message || "提交没有完成，请重试。";
      if (!apiError.status || apiError.status >= 500) pendingEvent = input;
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
    if (!canSubmitTyped || !can("submit_answer")) return;
    emit("submit_answer", {
      answerMode: "typed",
      answer: answerInput.trim()
    });
  }

  function submitPaperResult(result: "correct" | "incorrect") {
    if (!can("submit_answer") || !task?.answerRevealed) return;
    emit("submit_answer", {
      answerMode: "paper_self_check",
      result
    });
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
    releaseAudio();
    releaseTaskImages();
  });
</script>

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
    <div class="heading-actions">
      {#if selection?.subject === "math"}
        <a class="ghost-button" href="/math">← 数学中心</a>
      {/if}
      {#if selection && view}
        <button class="ghost-button" type="button" onclick={returnToChooser} disabled={busy}>
          换一项学习
        </button>
      {/if}
    </div>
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
      <p>
        已完成 {view.progress.completed} / {view.progress.total} 项。下一次复习会自动安排。
      </p>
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
      <p>进度已经保留。准备好后再接着完成当前这一项。</p>
      <div class="state-actions">
        <button class="primary-action" type="button" onclick={() => emit("resume")} disabled={busy}>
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
        <strong>{view.progress.completed + 1} / {Math.max(view.progress.total, 1)}</strong>
        <span>{taskLabel(task.phase || task.taskKind)}</span>
      </div>
      <div class="progress-track" aria-hidden="true">
        <i
          style={`width:${Math.min(100, Math.round((view.progress.completed / Math.max(view.progress.total, 1)) * 100))}%`}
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

    <article class="task-card">
      {#if isDictation}
        <div class="dictation-stage">
          <p class="task-kicker">
            {selection.subject === "english" ? "听音拼写" : "听音写词"}
          </p>
          <h2>
            {task.answerRevealed
              ? "核对刚才写的答案"
              : selection.subject === "english"
                ? "听一听，再把这个英语单词写出来"
                : "听一听，再把听到的词语写出来"}
          </h2>
          {#if !task.answerRevealed}
            <p class="task-note">
              可以先写在纸上，再核对；也可以选择键入练习。键入和纸笔的证据记录方式不同，系统不会混淆。
            </p>
          {/if}

          <button
            class="audio-button"
            type="button"
            onclick={playCurrentAudio}
            disabled={audioLoading || !presentation.audioId}
          >
            <span class="audio-icon" aria-hidden="true">{audioPlaying ? "◉" : "▶"}</span>
            {audioLoading ? "正在准备发音…" : audioPlaying ? "正在播放，可再点重听" : task.answerRevealed ? "再听一遍" : "播放发音 / 重听"}
          </button>

          {#if presentation.hint}
            <div class="hint-box">
              <strong>本次提示</strong>
              <p>{presentation.hint}</p>
            </div>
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

          {#if can("submit_answer")}
            <div class="paper-check-actions">
              <button class="primary-action" type="button" onclick={() => submitPaperResult("correct")} disabled={busy}>
                纸上写对了
              </button>
              <button class="secondary-action" type="button" onclick={() => submitPaperResult("incorrect")} disabled={busy}>
                需要再练一次
              </button>
            </div>
            <p class="evidence-note">纸笔结果是核对后的自评，会用于安排复习；它不会被当成高置信独立掌握。</p>
          {/if}
        {:else}
          <form class="typed-form" onsubmit={submitTypedAnswer}>
            <label>
              <span>{selection.subject === "english" ? "键入你听到的单词" : "键入你听到的词语"}</span>
              <input
                name="answer"
                autocomplete="off"
                autocapitalize="none"
                spellcheck={false}
                bind:value={answerInput}
                placeholder={selection.subject === "english" ? "在这里拼写…" : "在这里写出词语…"}
                disabled={busy}
              />
            </label>
            <button class="primary-action" type="submit" disabled={!canSubmitTyped || !can("submit_answer")}>
              {busy ? "正在核对…" : "提交这次听写"}
            </button>
          </form>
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
      {:else}
        <div class="math-stage">
          <p class="task-kicker">{presentation.knowledgePoint || "数学基础"}</p>
          <h2>{taskLabel(task.phase || task.taskKind)}</h2>
          <p class="question-copy">{presentation.question}</p>

          {#if presentation.parts?.length}
            <ol class="question-parts" aria-label="题目小问">
              {#each presentation.parts as part (part.partNo)}
                <li class="question-part">
                  <span class="question-part-meta">
                    <span class="question-part-label">
                      {part.label || `第 ${part.partNo} 小问`}
                    </span>
                    {#if part.calculationLayout}
                      <span class="question-layout-chip">
                        {calculationLayoutLabel(part.calculationLayout)}
                      </span>
                    {/if}
                  </span>
                  {#if part.prompt}
                    <span class="question-part-prompt">{part.prompt}</span>
                  {/if}
                </li>
              {/each}
            </ol>
          {/if}

          {#if taskAssets.length}
            <div
              class="question-images"
              aria-label="原题图片"
              aria-busy={taskImagesLoading}
            >
              <p class="question-image-caption">
                完整原题图片（点击可放大查看）
              </p>
              {#if taskImagesLoading}
                <div class="question-image-state" role="status">
                  <span class="image-loader" aria-hidden="true"></span>
                  <span>正在加载题目图片…</span>
                </div>
              {:else if taskImagesError}
                <div class="question-image-state error" role="alert">
                  <strong>题目图片还没有显示完整</strong>
                  <p>{taskImagesError}</p>
                  <button
                    class="secondary-action"
                    type="button"
                    onclick={() => void loadTaskImages()}
                  >
                    重新加载题目图片
                  </button>
                </div>
              {:else}
                {#each taskImages as image, index (image.assetRef)}
                  <figure>
                    <button
                      type="button"
                      class="question-image-button"
                      aria-label={`查看完整原题图片 ${index + 1}`}
                      onclick={() => openTaskImagePreview(image)}
                    >
                      <img
                        use:protectedImage={image.objectUrl}
                        alt={image.altText || `完整原题图片 ${index + 1}`}
                      />
                    </button>
                  </figure>
                {/each}
              {/if}
            </div>
          {/if}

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
                disabled={busy || !taskContentReady}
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
        <button class="ghost-button" type="button" onclick={() => emit("pause")} disabled={busy}>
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

{#if taskImagePreview}
  <div
    class="task-image-preview-backdrop"
    role="presentation"
    onclick={() => (taskImagePreview = null)}
  >
    <div
      class="task-image-preview"
      role="dialog"
      aria-modal="true"
      aria-label={taskImagePreview.altText || "完整原题图片"}
      tabindex="-1"
      onclick={(event) => event.stopPropagation()}
      onkeydown={(event) => {
        if (event.key === "Escape") taskImagePreview = null;
      }}
    >
      <button
        type="button"
        class="task-image-preview-close"
        aria-label="关闭完整原题图片"
        onclick={() => (taskImagePreview = null)}
      >×</button>
      <img
        use:protectedImage={taskImagePreview.objectUrl}
        alt={taskImagePreview.altText || "完整原题图片"}
      />
    </div>
  </div>
{/if}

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

  .heading-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 8px;
  }

  .heading-actions .ghost-button {
    display: inline-flex;
    min-height: 44px;
    align-items: center;
    justify-content: center;
    padding: 0 16px;
    border-radius: var(--radius-pill);
    font: inherit;
    font-weight: 700;
    text-decoration: none;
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
  .audio-button {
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
    cursor: wait;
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

  .question-images {
    display: grid;
    gap: 12px;
    margin: 2px 0 4px;
  }

  .question-parts {
    display: grid;
    gap: 9px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .question-part {
    display: grid;
    grid-template-columns: minmax(4.5rem, auto) minmax(0, 1fr);
    gap: 10px;
    align-items: start;
    padding: 12px 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--math-pale);
  }

  .question-part-label {
    color: var(--math-ink);
    font-weight: 750;
    white-space: nowrap;
  }

  .question-part-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }

  .question-layout-chip {
    padding: 2px 7px;
    border: 1px solid color-mix(in srgb, var(--math-ink) 30%, transparent);
    border-radius: 999px;
    color: var(--math-ink);
    font-size: 0.76rem;
    font-weight: 700;
  }

  .question-part-prompt {
    color: var(--ink);
    line-height: 1.65;
    overflow-wrap: anywhere;
  }

  .question-image-caption {
    margin: 0;
    color: var(--ink-soft);
    font-size: var(--text-sm);
  }

  .question-images figure {
    overflow: hidden;
    margin: 0;
    padding: 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: #fff;
  }

  .question-image-button {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: zoom-in;
  }

  .question-images img {
    display: block;
    width: auto;
    max-width: 100%;
    height: auto;
    margin: 0 auto;
    object-fit: contain;
  }

  .task-image-preview-backdrop {
    position: fixed;
    z-index: 120;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 18px;
    background: rgba(24, 31, 28, 0.78);
  }

  .task-image-preview {
    position: relative;
    display: grid;
    max-width: 96vw;
    max-height: 94dvh;
    padding: 14px;
    border-radius: var(--radius-lg);
    background: #fff;
    box-shadow: var(--shadow-lg);
  }

  .task-image-preview img {
    display: block;
    width: auto;
    max-width: 92vw;
    height: auto;
    max-height: 88dvh;
    object-fit: contain;
  }

  .task-image-preview-close {
    position: absolute;
    z-index: 1;
    top: 8px;
    right: 8px;
    display: grid;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 999px;
    place-items: center;
    background: var(--card);
    color: var(--ink);
    font-size: 1.5rem;
    cursor: pointer;
  }

  .question-image-state {
    display: grid;
    min-height: 110px;
    place-items: center;
    align-content: center;
    gap: 8px;
    padding: 18px;
    border: 1px dashed var(--line);
    border-radius: var(--radius-md);
    color: var(--ink-soft);
    background: var(--math-pale);
    text-align: center;
  }

  .question-image-state.error {
    border-color: #e4b8a9;
    color: #8a3e2e;
    background: var(--error-pale);
  }

  .question-image-state strong,
  .question-image-state p {
    margin: 0;
  }

  .image-loader {
    width: 24px;
    height: 24px;
    border: 3px solid rgba(63, 100, 82, 0.18);
    border-top-color: var(--math-ink);
    border-radius: 50%;
    animation: image-spin 0.9s linear infinite;
  }

  @keyframes image-spin {
    to {
      transform: rotate(360deg);
    }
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

    .heading-actions {
      justify-content: flex-start;
    }

    .heading-actions .ghost-button {
      min-height: 40px;
    }

    .task-card {
      padding: 20px 16px;
    }

    .question-part {
      grid-template-columns: 1fr;
      gap: 4px;
    }

    .progress-copy {
      align-items: flex-start;
      flex-direction: column;
      gap: 2px;
    }
  }
</style>
