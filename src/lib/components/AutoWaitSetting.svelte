<script lang="ts">
  import type { ApiError } from "../api";
  import {
    autoWaitDescription,
    DICTATION_AUTO_WAIT_MAX_SECONDS,
    DICTATION_AUTO_WAIT_MIN_SECONDS,
    parseAutoWaitSeconds
  } from "../dictation-flow";
  import {
    getDictationSettings,
    updateDictationSettings,
    type DictationSettings
  } from "../learning-api";

  let {
    subject,
    studentId
  }: {
    subject: "chinese" | "english";
    studentId: number | null;
  } = $props();

  let subjectName = $derived(subject === "english" ? "英语" : "语文");
  let waitValue = $state<string | number>(10);
  let settings = $state<DictationSettings | null>(null);
  let loading = $state(false);
  let saving = $state(false);
  let errorMessage = $state("");
  let feedback = $state("");
  let requestSequence = 0;

  let validSeconds = $derived(parseAutoWaitSeconds(waitValue));
  let isDirty = $derived(
    validSeconds !== null &&
      settings !== null &&
      validSeconds !== settings.autoWaitSeconds
  );

  async function loadSettings(
    childId: number | null,
    targetSubject: "chinese" | "english"
  ): Promise<void> {
    const sequence = ++requestSequence;
    errorMessage = "";
    feedback = "";
    settings = null;
    if (!childId) {
      loading = false;
      waitValue = 10;
      return;
    }
    loading = true;
    try {
      const next = await getDictationSettings(childId, targetSubject);
      if (sequence !== requestSequence) return;
      settings = next;
      waitValue = next.autoWaitSeconds;
    } catch (error) {
      if (sequence !== requestSequence) return;
      const apiError = error as ApiError;
      errorMessage = apiError.message || "自动听写等待时间读取失败。";
    } finally {
      if (sequence === requestSequence) loading = false;
    }
  }

  function choosePreset(seconds: number): void {
    if (saving) return;
    waitValue = seconds;
    feedback = "";
    errorMessage = "";
  }

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (saving || !studentId) return;
    const seconds = parseAutoWaitSeconds(waitValue);
    feedback = "";
    if (seconds === null) {
      errorMessage =
        `等待时间需为 ${DICTATION_AUTO_WAIT_MIN_SECONDS}–${DICTATION_AUTO_WAIT_MAX_SECONDS} 的整数秒。`;
      return;
    }
    saving = true;
    errorMessage = "";
    try {
      const saved = await updateDictationSettings(
        studentId,
        subject,
        seconds
      );
      settings = saved;
      waitValue = saved.autoWaitSeconds;
      feedback = "已保存，将从下一场听写开始生效。";
    } catch (error) {
      const apiError = error as ApiError;
      errorMessage = apiError.message || "等待时间保存失败，请重试。";
    } finally {
      saving = false;
    }
  }

  $effect(() => {
    const childId = studentId;
    const targetSubject = subject;
    void loadSettings(childId, targetSubject);
  });
</script>

<section
  class={`wait-setting subject-${subject}`}
  aria-labelledby={`dictation-wait-${subject}`}
>
  <header class="wait-heading">
    <div>
      <span class="wait-kicker">自动听写节奏</span>
      <h2 id={`dictation-wait-${subject}`}>{subjectName}听写等待时间</h2>
    </div>
    {#if settings}
      <span class="current-value">
        当前 {settings.autoWaitSeconds} 秒
        {settings.defaultUsed ? "（默认）" : ""}
      </span>
    {/if}
  </header>

  {#if loading}
    <p class="wait-state" role="status">正在读取等待时间…</p>
  {:else if errorMessage && !settings}
    <div class="wait-state is-error" role="alert">
      <p>{errorMessage}</p>
      <button
        class="secondary-button compact-button"
        type="button"
        onclick={() => void loadSettings(studentId, subject)}
      >
        重新读取
      </button>
    </div>
  {:else}
    <p class="wait-summary">
      {autoWaitDescription(validSeconds ?? settings?.autoWaitSeconds ?? 10)}。
      暂停时倒计时冻结；手动切换词条会取消本轮倒计时。
    </p>
    <form class="wait-form" onsubmit={save}>
      <label for={`dictation-wait-input-${subject}`}>每词结束后等待</label>
      <div class="wait-input-row">
        <input
          id={`dictation-wait-input-${subject}`}
          type="number"
          min={DICTATION_AUTO_WAIT_MIN_SECONDS}
          max={DICTATION_AUTO_WAIT_MAX_SECONDS}
          step="1"
          inputmode="numeric"
          bind:value={waitValue}
          disabled={saving || !studentId}
        />
        <span>秒</span>
      </div>
      <div class="preset-group" aria-label="常用等待时间">
        {#each [5, 10, 15] as seconds}
          <button
            type="button"
            class:active={validSeconds === seconds}
            onclick={() => choosePreset(seconds)}
            disabled={saving || !studentId}
          >
            {seconds} 秒
          </button>
        {/each}
      </div>
      <button
        class="primary-button compact-button"
        type="submit"
        disabled={saving || !studentId || !validSeconds || !isDirty}
      >
        {saving ? "保存中…" : "保存等待时间"}
      </button>
    </form>
    <p class="wait-help">
      范围 {DICTATION_AUTO_WAIT_MIN_SECONDS}–
      {DICTATION_AUTO_WAIT_MAX_SECONDS} 秒的整数。修改从下一场新会话生效，
      不会改变已经开始的听写节奏。
    </p>
    {#if feedback}
      <p class="wait-feedback is-success" role="status">{feedback}</p>
    {/if}
    {#if errorMessage}
      <p class="wait-feedback is-error" role="alert">{errorMessage}</p>
    {/if}
  {/if}
</section>

<style>
  .wait-setting {
    --wait-ink: var(--chinese-ink);
    --wait-pale: var(--chinese-pale);
    --wait-accent: var(--chinese);
    display: grid;
    gap: 12px;
    padding: 18px 20px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--card);
    box-shadow: var(--shadow-sm);
  }

  .wait-setting.subject-english {
    --wait-ink: var(--english-ink);
    --wait-pale: var(--english-pale);
    --wait-accent: var(--english);
  }

  .wait-heading {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 12px;
  }

  .wait-kicker {
    color: var(--wait-ink);
    font-size: 0.72rem;
    font-weight: 750;
    letter-spacing: 0.06em;
  }

  h2 {
    margin: 3px 0 0;
    font-size: 1.1rem;
  }

  .current-value {
    flex: none;
    padding: 5px 10px;
    border-radius: var(--radius-pill);
    color: var(--wait-ink);
    background: var(--wait-pale);
    font-size: 0.74rem;
    font-weight: 700;
  }

  .wait-summary,
  .wait-help,
  .wait-state {
    margin: 0;
    color: var(--ink-soft);
    font-size: 0.8rem;
    line-height: 1.55;
  }

  .wait-form {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 10px;
  }

  .wait-form label {
    width: 100%;
    color: var(--ink-soft);
    font-size: 0.76rem;
    font-weight: 700;
  }

  .wait-input-row {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .wait-input-row input {
    width: 92px;
    min-height: 42px;
    padding: 0 10px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    color: var(--ink);
    background: var(--paper);
    font: inherit;
    font-weight: 700;
  }

  .wait-input-row input:focus-visible,
  .preset-group button:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--wait-accent) 32%, transparent);
    outline-offset: 2px;
  }

  .preset-group {
    display: inline-flex;
    gap: 5px;
  }

  .preset-group button {
    min-height: 42px;
    padding: 0 11px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    color: var(--ink-soft);
    background: var(--paper);
    cursor: pointer;
    font-size: 0.78rem;
    font-weight: 700;
  }

  .preset-group button.active {
    border-color: var(--wait-accent);
    color: var(--wait-ink);
    background: var(--wait-pale);
  }

  .wait-feedback {
    margin: 0;
    padding: 9px 11px;
    border-radius: var(--radius-sm);
    font-size: 0.78rem;
  }

  .wait-feedback.is-success {
    color: var(--success-ink);
    background: var(--success-pale);
  }

  .wait-feedback.is-error,
  .wait-state.is-error {
    color: #8a3e2e;
    background: var(--error-pale);
  }

  .wait-state.is-error {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
  }

  button:disabled,
  input:disabled {
    cursor: not-allowed;
    opacity: 0.58;
  }

  @media (max-width: 620px) {
    .wait-setting {
      padding: 15px;
    }

    .wait-heading {
      flex-direction: column;
    }

    .wait-form .primary-button {
      width: 100%;
    }
  }
</style>
