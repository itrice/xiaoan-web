<script lang="ts">
  import { untrack } from "svelte";
  import type { ApiError } from "../api";
  import { protectedImage } from "../protected-image";
  import {
    fetchChildDailyLearningAsset,
    getChildDailyLearningRecord,
    type DailyLearningAsset,
    type DailyLearningRecord
  } from "../learning-api";
  import {
    answerModeLabel,
    assistanceLabel,
    errorCategoryLabel,
    formatDateTime,
    operatorRoleLabel,
    recordDisplayTitle,
    resultLabel,
    resultSymbol,
    sessionSourceLabel,
    stageLabel,
    subjectLabel,
    verificationLabel
  } from "../parent-learning-records";

  let {
    open = false,
    childId = null,
    recordId = null,
    sessionSource = null,
    onClose
  }: {
    open?: boolean;
    childId?: number | null;
    recordId?: string | null;
    sessionSource?: string | null;
    onClose?: () => void;
  } = $props();

  let dialog = $state<HTMLDialogElement>();
  let record = $state<DailyLearningRecord | null>(null);
  let loading = $state(false);
  let errorMessage = $state("");
  let activeAssetRef = $state<string | null>(null);
  let activeAssetUrl = $state<string | null>(null);
  let assetStatus = $state<"idle" | "loading" | "loaded" | "error">("idle");
  let assetError = $state("");

  let detailRequest = 0;
  let assetRequest = 0;
  let detailController: AbortController | null = null;
  let assetController: AbortController | null = null;

  let activeKey = $derived(
    open && childId && recordId ? `${childId}:${recordId}` : ""
  );
  let mathAssets = $derived(
    record?.snapshotStatus === "available" &&
      record.item?.type === "math"
      ? record.item.assets
      : []
  );
  let activeAsset = $derived(
    mathAssets.find((asset) => asset.assetRef === activeAssetRef) ?? null
  );
  let title = $derived(record ? recordDisplayTitle(record) : "学习记录详情");

  function isAbortError(error: unknown): boolean {
    return (
      error instanceof DOMException
        ? error.name === "AbortError"
        : error instanceof Error && error.name === "AbortError"
    );
  }

  function readableError(error: unknown, fallback: string): string {
    const status = (error as ApiError)?.status;
    if (status === 403) return "当前账号不能查看这条学习记录。";
    if (status === 404) {
      return "没有找到这条学习记录，可能已删除或不属于当前孩子。";
    }
    if (status === 503) return "学习记录服务暂不可用，请稍后重试。";
    return error instanceof Error && error.message
      ? error.message
      : fallback;
  }

  function abortDetail(): void {
    detailController?.abort();
    detailController = null;
    detailRequest += 1;
  }

  function abortAsset(): void {
    assetController?.abort();
    assetController = null;
    assetRequest += 1;
  }

  function revokeActiveAssetUrl(): void {
    if (activeAssetUrl) {
      URL.revokeObjectURL(activeAssetUrl);
      activeAssetUrl = null;
    }
  }

  function clearAsset(): void {
    abortAsset();
    revokeActiveAssetUrl();
    activeAssetRef = null;
    assetStatus = "idle";
    assetError = "";
  }

  function cancelRequests(): void {
    abortDetail();
    abortAsset();
    loading = false;
  }

  function resetAll(): void {
    cancelRequests();
    revokeActiveAssetUrl();
    activeAssetRef = null;
    assetStatus = "idle";
    assetError = "";
    record = null;
    errorMessage = "";
  }

  async function loadRecord(): Promise<void> {
    if (!childId || !recordId) {
      resetAll();
      return;
    }
    abortDetail();
    clearAsset();
    record = null;
    errorMessage = "";
    const key = `${childId}:${recordId}`;
    const request = detailRequest;
    const controller = new AbortController();
    detailController = controller;
    loading = true;
    try {
      const response = await getChildDailyLearningRecord(
        childId,
        recordId,
        controller.signal
      );
      if (request !== detailRequest || !open || activeKey !== key) return;
      record = response.record;
    } catch (error) {
      if (isAbortError(error) || request !== detailRequest || !open) return;
      errorMessage = readableError(error, "学习记录详情加载失败，请重试。");
    } finally {
      if (request === detailRequest) {
        loading = false;
        if (detailController === controller) detailController = null;
      }
    }
  }

  async function loadAsset(asset: DailyLearningAsset): Promise<void> {
    if (!childId || !recordId) return;
    abortAsset();
    revokeActiveAssetUrl();
    const key = `${childId}:${recordId}:${asset.assetRef}`;
    const request = assetRequest;
    const controller = new AbortController();
    assetController = controller;
    activeAssetRef = asset.assetRef;
    assetStatus = "loading";
    assetError = "";
    try {
      const blob = await fetchChildDailyLearningAsset(
        childId,
        asset.assetRef,
        controller.signal
      );
      if (request !== assetRequest || !open) return;
      const expectedKey =
        recordId && childId
          ? `${childId}:${recordId}:${asset.assetRef}`
          : "";
      if (expectedKey !== key) return;
      const objectUrl = URL.createObjectURL(blob);
      if (request !== assetRequest || !open) {
        URL.revokeObjectURL(objectUrl);
        return;
      }
      activeAssetUrl = objectUrl;
      assetStatus = "loaded";
    } catch (error) {
      if (isAbortError(error) || request !== assetRequest || !open) return;
      const status = (error as ApiError)?.status;
      assetError =
        status === 403 || status === 404
          ? "题图暂不可用，可能已被删除或当前账号无权查看。"
          : "题图加载失败，请检查网络后重试。";
      assetStatus = "error";
    } finally {
      if (request === assetRequest) {
        if (assetController === controller) assetController = null;
      }
    }
  }

  function toggleAsset(asset: DailyLearningAsset): void {
    if (
      activeAssetRef === asset.assetRef &&
      assetStatus === "loaded"
    ) {
      clearAsset();
      return;
    }
    void loadAsset(asset);
  }

  function retryAsset(): void {
    if (activeAsset && assetStatus !== "loading") {
      void loadAsset(activeAsset);
    }
  }

  function closeDialog(): void {
    if (dialog?.open) dialog.close();
  }

  function handleNativeClose(): void {
    const shouldNotify = open;
    untrack(() => resetAll());
    if (shouldNotify) onClose?.();
  }

  function alternativeText(asset: DailyLearningAsset): string {
    return asset.altText || "题目图片";
  }

  $effect(() => {
    const isOpen = open;
    const nextChildId = childId;
    const nextRecordId = recordId;
    const element = dialog;
    if (!element) return;

    untrack(() => {
      if (isOpen) {
        if (!element.open) element.showModal();
        if (nextChildId && nextRecordId) {
          void loadRecord();
        } else {
          resetAll();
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
  class="record-dialog"
  aria-labelledby="daily-record-dialog-title"
  onclose={handleNativeClose}
>
  <div class="dialog-shell">
    <header class="dialog-heading">
      <div>
        <span class="kicker">
          {record ? subjectLabel(record.subject) : "家长只读明细"}
        </span>
        <h2 id="daily-record-dialog-title">{title}</h2>
      </div>
      <button
        class="close-button"
        type="button"
        aria-label="关闭学习记录详情"
        onclick={closeDialog}
      >
        ×
      </button>
    </header>

    <div class="dialog-body">
      {#if loading}
        <div class="state-card" aria-live="polite">
          <span class="state-dot" aria-hidden="true"></span>
          <strong>正在读取记录详情…</strong>
          <p>完整题面与受权题图只会在展开详情后读取。</p>
        </div>
      {:else if errorMessage}
        <div class="state-card is-error" role="alert">
          <strong>记录详情暂不可用</strong>
          <p>{errorMessage}</p>
          <button class="secondary-button" type="button" onclick={loadRecord}>
            重试
          </button>
        </div>
      {:else if record}
        <div class="record-scroll">
          <section class="record-summary">
            <div>
              <span class="summary-label">{subjectLabel(record.subject)} · {stageLabel(record.taskStage)}</span>
              <strong>{recordDisplayTitle(record)}</strong>
              {#if record.knowledgePoint}
                <p>知识点：{record.knowledgePoint}</p>
              {/if}
            </div>
            <span class={`result-badge result-${record.result}`}>
              <b aria-hidden="true">{resultSymbol(record.result)}</b>
              {resultLabel(record.result)}
            </span>
          </section>

          <p class="timestamp-line">
            {formatDateTime(record.submittedAt, record.timeZone)} 提交
            · 归属日期 {record.learningDate}
            · {record.timeZone}
          </p>

          {#if record.snapshotStatus === "unavailable" || !record.item}
            <section class="snapshot-warning" role="note">
              <strong>当时展示内容未保存</strong>
              <p>
                这条记录没有可用的题面或词条快照。页面不会用当前题库、词书或复习队列回填，只展示仍然可验证的作答和结果信息。
              </p>
            </section>
          {:else if record.item.type === "dictation"}
            <section class="content-card dictation-card">
              <span class="section-label">听写词条快照</span>
              <div class="dictation-target">{record.item.display || record.item.term || "词条未记录"}</div>
              <dl class="fact-grid">
                {#if record.item.clue}
                  <div>
                    <dt>当时线索</dt>
                    <dd>{record.item.clue}</dd>
                  </div>
                {/if}
                {#if record.item.phonetic}
                  <div>
                    <dt>拼音</dt>
                    <dd>{record.item.phonetic}</dd>
                  </div>
                {/if}
                {#if record.item.meaning}
                  <div>
                    <dt>释义 / 固定提示</dt>
                    <dd>{record.item.meaning}</dd>
                  </div>
                {/if}
                {#if record.item.term && record.item.term !== record.item.display}
                  <div>
                    <dt>词条原形</dt>
                    <dd>{record.item.term}</dd>
                  </div>
                {/if}
                {#if record.item.sourceLabel}
                  <div>
                    <dt>词书 / 教材来源</dt>
                    <dd>{record.item.sourceLabel}</dd>
                  </div>
                {/if}
              </dl>
            </section>
          {:else}
            <section class="content-card math-card">
              <span class="section-label">孩子当时看到的题面快照</span>
              <div class="math-blocks">
                {#each record.item.blocks as block}
                  {#if block.type === "text"}
                    <p>{block.text}</p>
                  {:else if block.type === "formula"}
                    <div class="formula-block">{block.formula}</div>
                  {:else}
                    <div class="choice-block">
                      {#if block.label}<b>{block.label}</b>{/if}
                      <span>{block.text}</span>
                    </div>
                  {/if}
                {/each}
              </div>

              {#if mathAssets.length > 0}
                <div class="asset-actions">
                  {#each mathAssets as asset}
                    {@const isActive = activeAssetRef === asset.assetRef}
                    {@const isShowing =
                      isActive && assetStatus === "loaded"}
                    <button
                      type="button"
                      class="asset-button"
                      class:active={isActive}
                      aria-expanded={isShowing}
                      onclick={() => toggleAsset(asset)}
                    >
                      {isShowing ? "收起题图" : "查看题图"} · {alternativeText(asset)}
                    </button>
                  {/each}
                </div>

                {#if activeAsset}
                  <div class="asset-viewer" aria-live="polite">
                    {#if assetStatus === "loading"}
                      <div class="asset-state">
                        <span class="state-dot" aria-hidden="true"></span>
                        <p>正在通过受权接口加载题图…</p>
                      </div>
                    {:else if assetStatus === "error"}
                      <div class="asset-state is-error" role="alert">
                        <strong>{alternativeText(activeAsset)}</strong>
                        <p>{assetError}</p>
                        <button
                          class="secondary-button"
                          type="button"
                          onclick={retryAsset}
                        >
                          重试加载题图
                        </button>
                      </div>
                    {:else if activeAssetUrl}
                      <img
                        use:protectedImage={activeAssetUrl}
                        alt={alternativeText(activeAsset)}
                      />
                    {/if}
                  </div>
                {/if}
              {/if}
            </section>
          {/if}

          <section class="content-card evidence-card">
            <span class="section-label">提交事实与核对条件</span>
            <dl class="fact-grid">
              <div>
                <dt>结果</dt>
                <dd>{resultLabel(record.result)}</dd>
              </div>
              <div>
                <dt>核对方式</dt>
                <dd>{verificationLabel(record.verification)}</dd>
              </div>
              <div>
                <dt>作答方式</dt>
                <dd>{answerModeLabel(record.answerMode)}</dd>
              </div>
              <div>
                <dt>学习阶段</dt>
                <dd>{stageLabel(record.taskStage)}</dd>
              </div>
              <div class="wide-fact">
                <dt>提交内容</dt>
                <dd>
                  {#if record.answerMode === "typed"}
                    {#if record.capturedAnswer}
                      <code class="captured-answer">{record.capturedAnswer}</code>
                    {:else}
                      未记录提交答案
                    {/if}
                  {:else if record.answerMode === "manual_check"}
                    纸笔作答，未采集字迹
                  {:else if record.answerMode === "unchecked"}
                    未核对，没有生成作答结果
                  {:else}
                    {answerModeLabel(record.answerMode)}
                  {/if}
                </dd>
              </div>
              {#if record.errorCategory}
                <div>
                  <dt>可选错因</dt>
                  <dd>{errorCategoryLabel(record.errorCategory)}</dd>
                </div>
              {/if}
              <div>
                <dt>提示</dt>
                <dd>
                  {record.hintUsed
                    ? record.hintLevel > 0
                      ? `使用提示（等级 ${record.hintLevel}）`
                      : "使用过提示"
                    : "未记录提示"}
                </dd>
              </div>
              <div>
                <dt>答案揭示</dt>
                <dd>{record.answerRevealed ? "查看过答案" : "未揭示答案"}</dd>
              </div>
              <div>
                <dt>协助</dt>
                <dd>{assistanceLabel(record.assistance)}</dd>
              </div>
              <div>
                <dt>实际操作者</dt>
                <dd>{operatorRoleLabel(record.operatorRole) || "未记录"}</dd>
              </div>
              <div>
                <dt>会话来源</dt>
                <dd>{sessionSourceLabel(sessionSource || "unknown")}</dd>
              </div>
            </dl>
          </section>

          {#if record.corrections && record.corrections.length > 0}
            <section class="content-card correction-card">
              <span class="section-label">系统更正记录</span>
              <ul>
                {#each record.corrections as correction}
                  <li>
                    <strong>
                      更正为{correction.correctedResult === "correct" ? "正确" : "错误"}
                    </strong>
                    <p>{correction.reason}</p>
                    <small>
                      {formatDateTime(correction.createdAt, record.timeZone)}
                      · 操作者 {correction.actorType === "system" ? "系统" : correction.actorType}
                    </small>
                  </li>
                {/each}
              </ul>
              <p class="correction-note">
                原提交记录继续保留；更正只追加审计事实，不覆盖历史。
              </p>
            </section>
          {/if}

          <footer class="read-only-note">
            只读记录：家长端不能修改结果、重新判题、撤销掌握或调整复习日期。
          </footer>
        </div>
      {/if}
    </div>
  </div>
</dialog>

<style>
  .record-dialog {
    width: min(calc(100% - 28px), 760px);
    max-width: none;
    max-height: calc(100dvh - 28px);
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    color: var(--ink);
    background: var(--card);
    box-shadow: var(--shadow-lg);
  }

  .record-dialog::backdrop {
    background: color-mix(in srgb, var(--ink) 28%, transparent);
  }

  .dialog-shell {
    display: grid;
    max-height: calc(100dvh - 30px);
    grid-template-rows: auto minmax(0, 1fr);
  }

  .dialog-heading {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 16px;
    padding: 18px 20px 15px;
    border-bottom: 1px solid var(--line);
  }

  .kicker,
  .section-label,
  .summary-label {
    color: var(--math-ink);
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.07em;
  }

  .dialog-heading h2 {
    margin: 4px 0 0;
    overflow-wrap: anywhere;
    font-family: var(--display);
    font-size: clamp(1.18rem, 3vw, 1.45rem);
    line-height: 1.35;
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
    min-height: 0;
    overflow: hidden;
  }

  .record-scroll {
    display: grid;
    max-height: calc(100dvh - 108px);
    align-content: start;
    gap: 12px;
    overflow-y: auto;
    padding: 16px 20px 22px;
  }

  .state-card {
    display: grid;
    min-height: 280px;
    place-items: center;
    align-content: center;
    gap: 10px;
    padding: 28px;
    color: var(--ink-soft);
    text-align: center;
  }

  .state-card p {
    max-width: 440px;
    margin: 0;
    font-size: 0.84rem;
  }

  .state-card.is-error {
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

  .secondary-button {
    min-height: 36px;
    padding: 0 13px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    color: var(--ink);
    background: var(--card);
    cursor: pointer;
    font: inherit;
    font-size: 0.8rem;
    font-weight: 700;
  }

  .record-summary {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 15px;
    border: 1px solid var(--line);
    border-radius: 15px;
    background: linear-gradient(135deg, var(--paper-deep), #fff);
  }

  .record-summary strong {
    display: block;
    margin-top: 4px;
    overflow-wrap: anywhere;
    font-size: 1.08rem;
    line-height: 1.5;
  }

  .record-summary p {
    margin: 5px 0 0;
    color: var(--ink-soft);
    font-size: 0.78rem;
  }

  .result-badge {
    display: inline-flex;
    min-height: 30px;
    flex: none;
    align-items: center;
    gap: 5px;
    padding: 0 10px;
    border-radius: var(--radius-pill);
    font-size: 0.78rem;
    font-weight: 800;
  }

  .result-badge b {
    font-size: 0.9rem;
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

  .timestamp-line {
    margin: 0;
    padding: 0 2px;
    color: var(--ink-soft);
    font-size: 0.75rem;
  }

  .snapshot-warning,
  .content-card {
    padding: 14px 15px;
    border: 1px solid var(--line);
    border-radius: 14px;
    background: var(--card);
  }

  .snapshot-warning {
    border-color: #efcf98;
    background: #fff7e7;
    color: #704712;
  }

  .snapshot-warning strong {
    display: block;
    margin-bottom: 4px;
  }

  .snapshot-warning p,
  .correction-note {
    margin: 0;
    color: var(--ink-soft);
    font-size: 0.8rem;
    line-height: 1.6;
  }

  .dictation-target {
    margin: 10px 0 12px;
    padding: 13px 15px;
    border-radius: 12px;
    color: var(--english-ink);
    background: var(--english-pale);
    font-family: var(--display);
    font-size: clamp(1.5rem, 5vw, 2rem);
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .fact-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    margin: 10px 0 0;
  }

  .fact-grid > div {
    display: grid;
    align-content: start;
    gap: 3px;
    min-width: 0;
    padding: 9px 10px;
    border-radius: 10px;
    background: var(--paper-deep);
  }

  .fact-grid .wide-fact {
    grid-column: 1 / -1;
  }

  .fact-grid dt {
    color: var(--ink-soft);
    font-size: 0.68rem;
  }

  .fact-grid dd {
    margin: 0;
    font-size: 0.82rem;
    overflow-wrap: anywhere;
  }

  .captured-answer {
    display: inline-block;
    padding: 2px 7px;
    border-radius: 6px;
    color: var(--ink);
    background: var(--card);
    font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
    font-size: 0.92em;
  }

  .math-blocks {
    display: grid;
    gap: 8px;
    margin-top: 10px;
  }

  .math-blocks p {
    margin: 0;
    line-height: 1.65;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .formula-block {
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--paper-deep);
    font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .choice-block {
    display: flex;
    gap: 8px;
    padding: 8px 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
  }

  .choice-block b {
    flex: none;
    min-width: 20px;
    color: var(--math-ink);
  }

  .asset-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 13px;
  }

  .asset-button {
    min-height: 36px;
    padding: 0 12px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-pill);
    color: var(--ink);
    background: var(--card);
    cursor: pointer;
    font: inherit;
    font-size: 0.78rem;
    font-weight: 700;
    text-align: left;
  }

  .asset-button.active {
    border-color: color-mix(in srgb, var(--math) 72%, var(--line));
    color: var(--math-ink);
    background: var(--math-pale);
  }

  .asset-viewer {
    margin-top: 10px;
    padding: 10px;
    border: 1px dashed var(--line-strong);
    border-radius: 12px;
    background: var(--paper-deep);
  }

  .asset-viewer img {
    display: block;
    width: auto;
    max-width: 100%;
    max-height: min(52vh, 480px);
    margin: 0 auto;
    border-radius: 8px;
  }

  .asset-state {
    display: grid;
    place-items: center;
    gap: 8px;
    padding: 18px;
    color: var(--ink-soft);
    text-align: center;
  }

  .asset-state p {
    margin: 0;
    font-size: 0.78rem;
  }

  .asset-state.is-error {
    color: #8f2d2d;
  }

  .correction-card {
    border-color: #cad8e5;
    background: #f7fbff;
  }

  .correction-card ul {
    display: grid;
    gap: 8px;
    margin: 10px 0;
    padding: 0;
    list-style: none;
  }

  .correction-card li {
    display: grid;
    gap: 3px;
    padding: 9px 10px;
    border-radius: 10px;
    background: var(--card);
  }

  .correction-card p {
    margin: 0;
    font-size: 0.8rem;
  }

  .correction-card small {
    color: var(--ink-soft);
    font-size: 0.7rem;
  }

  .read-only-note {
    padding: 2px 2px 0;
    color: var(--ink-soft);
    font-size: 0.72rem;
    line-height: 1.55;
  }

  @media (max-width: 560px) {
    .record-dialog {
      width: calc(100vw - 12px);
      max-height: calc(100dvh - 12px);
      border-radius: 18px;
    }

    .dialog-shell {
      max-height: calc(100dvh - 14px);
    }

    .dialog-heading {
      padding: 14px 15px 12px;
    }

    .record-scroll {
      max-height: calc(100dvh - 92px);
      padding: 12px 13px 20px;
    }

    .record-summary {
      flex-direction: column;
    }

    .fact-grid {
      grid-template-columns: 1fr;
    }

    .fact-grid .wide-fact {
      grid-column: auto;
    }
  }
</style>
