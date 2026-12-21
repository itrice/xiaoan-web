<script lang="ts">
  import { api, type ApiError } from "../../../lib/api";
  import { authState } from "../../../lib/auth.svelte";
  import {
    MEMORY_CATEGORIES,
    MEMORY_STATUS_LABELS,
    memoryCategoryLabel,
    validateMemoryContent,
    type CompanionMemory,
    type CompanionMemoryCategory,
    type CompanionMemoryStatus
  } from "../../../lib/companion-memory";

  let memories = $state<CompanionMemory[]>([]);
  let loading = $state(true);
  let busy = $state(false);
  let errorMessage = $state("");
  let successMessage = $state("");
  let filter = $state<"all" | CompanionMemoryStatus>("all");
  let category = $state<CompanionMemoryCategory>("interest");
  let draft = $state("");
  let editingId = $state("");
  let editingContent = $state("");
  let confirmAs = $state<"student" | "guardian">("student");
  let requestSerial = 0;
  const filterOptions: Array<{
    value: "all" | CompanionMemoryStatus;
    label: string;
  }> = [
    { value: "all", label: "全部" },
    { value: "proposed", label: "待确认" },
    { value: "confirmed", label: "已确认" },
    { value: "archived", label: "已归档" }
  ];

  let visibleMemories = $derived(
    filter === "all"
      ? memories
      : memories.filter((memory) => memory.status === filter)
  );

  async function loadMemories() {
    const serial = ++requestSerial;
    loading = true;
    errorMessage = "";
    try {
      const result = await api<CompanionMemory[]>("/companion/memories");
      if (serial === requestSerial) memories = result;
    } catch (error) {
      if (serial === requestSerial) {
        errorMessage = (error as ApiError).message || "伙伴记忆暂时无法加载。";
      }
    } finally {
      if (serial === requestSerial) loading = false;
    }
  }

  async function runAction(action: () => Promise<void>) {
    if (busy) return;
    busy = true;
    errorMessage = "";
    successMessage = "";
    try {
      await action();
      await loadMemories();
    } catch (error) {
      errorMessage = (error as ApiError).message || "操作没有完成，请重试。";
    } finally {
      busy = false;
    }
  }

  function createMemory(event: SubmitEvent) {
    event.preventDefault();
    const invalid = validateMemoryContent(draft);
    if (invalid) {
      errorMessage = invalid;
      return;
    }
    void runAction(async () => {
      await api<CompanionMemory>("/companion/memories", {
        method: "POST",
        body: JSON.stringify({
          category,
          content: draft
        })
      });
      draft = "";
      successMessage = "已保存为待确认记忆，孩子确认前伙伴不会主动使用。";
    });
  }

  function confirmMemory(memory: CompanionMemory) {
    void runAction(async () => {
      await api<CompanionMemory>(
        `/companion/memories/${encodeURIComponent(memory.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            status: "confirmed",
            confirmedBy: confirmAs
          })
        }
      );
      successMessage =
        confirmAs === "student"
          ? "已记录孩子确认。"
          : "已记录家长代为确认，请确保孩子知情。";
    });
  }

  function startEdit(memory: CompanionMemory) {
    editingId = memory.id;
    editingContent = memory.content;
    errorMessage = "";
    successMessage = "";
  }

  function saveEdit(memory: CompanionMemory) {
    const invalid = validateMemoryContent(editingContent);
    if (invalid) {
      errorMessage = invalid;
      return;
    }
    void runAction(async () => {
      await api<CompanionMemory>(
        `/companion/memories/${encodeURIComponent(memory.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ content: editingContent })
        }
      );
      editingId = "";
      editingContent = "";
      successMessage = "内容已修改，需要重新确认后伙伴才会使用。";
    });
  }

  function archiveMemory(memory: CompanionMemory) {
    void runAction(async () => {
      await api<CompanionMemory>(
        `/companion/memories/${encodeURIComponent(memory.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: "archived" })
        }
      );
      successMessage = "记忆已归档，伙伴不会继续主动使用。";
    });
  }

  function deleteMemory(memory: CompanionMemory) {
    if (
      typeof window !== "undefined" &&
      !window.confirm("确定永久删除这条伙伴记忆吗？删除后无法恢复。")
    ) {
      return;
    }
    void runAction(async () => {
      await api(`/companion/memories/${encodeURIComponent(memory.id)}`, {
        method: "DELETE"
      });
      successMessage = "记忆已永久删除。";
    });
  }

  $effect(() => {
    if (
      typeof window !== "undefined" &&
      authState.status === "authenticated" &&
      authState.currentStudent?.id
    ) {
      void loadMemories();
    }
  });
</script>

<svelte:head>
  <title>伙伴记忆 · 小步学习</title>
  <meta
    name="description"
    content="查看、确认、修改或删除孩子允许伙伴记住的信息。"
  />
</svelte:head>

<section class="memory-page">
  <header class="memory-head">
    <p class="memory-kicker">孩子掌控的成长记忆</p>
    <h1>伙伴记忆</h1>
    <p>
      这里只保存兴趣、偏好、目标和重要经历。新内容先待确认，孩子或家长确认后伙伴才会使用，任何一条都可以修改或永久删除。
    </p>
    <p class="memory-child">
      当前孩子：{authState.currentStudent?.name || "正在读取"}
    </p>
  </header>

  {#if errorMessage}
    <p class="memory-alert error" role="alert">{errorMessage}</p>
  {/if}
  {#if successMessage}
    <p class="memory-alert success" role="status">{successMessage}</p>
  {/if}

  <div class="memory-grid">
    <form class="memory-card memory-form" onsubmit={createMemory}>
      <h2>新增一条记忆</h2>
      <p>不要填写健康、家庭矛盾、联系方式或其他敏感信息。</p>
      <label>
        <span>类别</span>
        <select bind:value={category} disabled={busy}>
          {#each MEMORY_CATEGORIES as option}
            <option value={option.value}>{option.label}</option>
          {/each}
        </select>
      </label>
      <label>
        <span>希望伙伴记住的内容</span>
        <textarea
          bind:value={draft}
          maxlength="200"
          rows="4"
          placeholder="例如：喜欢火箭发射和太空探索"
          disabled={busy}
        ></textarea>
      </label>
      <small>{draft.length}/200</small>
      <button class="primary" type="submit" disabled={busy}>
        {busy ? "保存中…" : "保存为待确认"}
      </button>
      <fieldset>
        <legend>确认人</legend>
        <label class="radio">
          <input type="radio" bind:group={confirmAs} value="student" />
          孩子已确认
        </label>
        <label class="radio">
          <input type="radio" bind:group={confirmAs} value="guardian" />
          家长协助确认
        </label>
      </fieldset>
    </form>

    <div class="memory-card memory-list">
      <div class="list-head">
        <h2>已记录的记忆</h2>
        <div class="filters" role="group" aria-label="按状态筛选">
          {#each filterOptions as option}
            <button
              type="button"
              class:active={filter === option.value}
              aria-pressed={filter === option.value}
              onclick={() => (filter = option.value)}
            >
              {option.label}
            </button>
          {/each}
        </div>
      </div>

      {#if loading}
        <p class="empty" role="status">正在读取伙伴记忆…</p>
      {:else if !visibleMemories.length}
        <p class="empty">暂时没有这一类记忆。</p>
      {:else}
        <div class="memory-items">
          {#each visibleMemories as memory (memory.id)}
            <article class="memory-item" class:pending={memory.status === "proposed"}>
              <header>
                <span class="category">{memoryCategoryLabel(memory.category)}</span>
                <span class="status status-{memory.status}">
                  {MEMORY_STATUS_LABELS[memory.status]}
                </span>
              </header>
              {#if editingId === memory.id}
                <textarea
                  bind:value={editingContent}
                  maxlength="200"
                  rows="3"
                  aria-label="修改记忆内容"
                ></textarea>
                <div class="actions">
                  <button type="button" class="primary" disabled={busy} onclick={() => saveEdit(memory)}>保存修改</button>
                  <button type="button" disabled={busy} onclick={() => (editingId = "")}>取消</button>
                </div>
              {:else}
                <p class="content">{memory.content}</p>
                <div class="actions">
                  {#if memory.status === "proposed"}
                    <button type="button" class="primary" disabled={busy} onclick={() => confirmMemory(memory)}>
                      确认使用
                    </button>
                  {/if}
                  {#if memory.status !== "archived"}
                    <button type="button" disabled={busy} onclick={() => startEdit(memory)}>修改</button>
                    <button type="button" disabled={busy} onclick={() => archiveMemory(memory)}>归档</button>
                  {/if}
                  <button type="button" class="danger" disabled={busy} onclick={() => deleteMemory(memory)}>永久删除</button>
                </div>
              {/if}
            </article>
          {/each}
        </div>
      {/if}
    </div>
  </div>
</section>

<style>
  .memory-page { max-width: 1120px; margin: 0 auto; padding: 28px 20px 60px; }
  .memory-head { margin-bottom: 24px; }
  .memory-kicker { color: #8b5c2d; font-weight: 700; margin: 0 0 6px; }
  .memory-head h1 { margin: 0 0 8px; color: #2f3b36; font-size: clamp(1.9rem, 5vw, 2.8rem); }
  .memory-head p { color: #53615b; line-height: 1.65; max-width: 760px; }
  .memory-child { font-weight: 700; color: #315d4e !important; }
  .memory-alert { padding: 12px 14px; border-radius: 12px; margin: 0 0 16px; }
  .memory-alert.error { color: #8a3e2e; background: #fff1ec; }
  .memory-alert.success { color: #225845; background: #eaf7f1; }
  .memory-grid { display: grid; grid-template-columns: minmax(260px, 0.85fr) minmax(0, 1.4fr); gap: 20px; align-items: start; }
  .memory-card { border: 1px solid #dfe5df; border-radius: 18px; background: #fff; padding: 20px; box-shadow: 0 8px 28px rgba(47, 59, 54, 0.06); }
  .memory-card h2 { margin: 0 0 8px; font-size: 1.2rem; color: #2f3b36; }
  .memory-card > p { color: #62706a; line-height: 1.55; margin-top: 0; }
  .memory-form { display: grid; gap: 14px; }
  .memory-form label, .filters, .actions { display: grid; gap: 6px; }
  .memory-form span { font-weight: 700; color: #405048; }
  select, textarea { width: 100%; border: 1px solid #cbd6cf; border-radius: 10px; padding: 10px 12px; font: inherit; color: #29342f; background: #fff; box-sizing: border-box; }
  textarea { resize: vertical; min-height: 92px; }
  small { color: #6f7c76; }
  button { min-height: 40px; border: 1px solid #cbd6cf; border-radius: 10px; padding: 8px 12px; background: #fff; color: #35443e; font: inherit; font-weight: 650; cursor: pointer; }
  button.primary { color: #fff; border-color: #39715e; background: #39715e; }
  button.danger { color: #9a3f2f; border-color: #e2b8ad; }
  button:disabled { opacity: 0.6; cursor: wait; }
  fieldset { border: 1px dashed #d8dfda; border-radius: 12px; padding: 10px 12px; display: grid; gap: 8px; }
  legend { padding: 0 4px; color: #405048; font-weight: 700; }
  .radio { display: flex !important; align-items: center; gap: 8px; font-weight: 500 !important; }
  .list-head { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
  .filters { display: flex; flex-wrap: wrap; gap: 8px; }
  .filters button { min-height: 36px; padding: 6px 10px; }
  .filters button.active { border-color: #39715e; color: #2c5f50; background: #edf7f3; }
  .memory-items { display: grid; gap: 12px; margin-top: 16px; }
  .memory-item { border: 1px solid #dfe5df; border-radius: 14px; padding: 14px; background: #fbfcfb; display: grid; gap: 10px; }
  .memory-item.pending { border-color: #e4c28c; background: #fffaf0; }
  .memory-item header { display: flex; justify-content: space-between; gap: 12px; }
  .category { font-weight: 700; color: #405048; }
  .status { border-radius: 999px; padding: 4px 9px; font-size: 0.84rem; font-weight: 700; background: #edf0ee; }
  .status-confirmed { color: #225845; background: #e6f5ed; }
  .status-proposed { color: #825116; background: #fbeccd; }
  .content { margin: 0; line-height: 1.65; color: #303c37; font-size: 1.04rem; }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .empty { padding: 24px 0; color: #6b7771; }
  @media (max-width: 760px) {
    .memory-grid { grid-template-columns: 1fr; }
    .memory-page { padding-inline: 14px; }
  }
  @media (max-width: 420px) {
    .list-head { display: grid; }
    .actions button { flex: 1 1 calc(50% - 8px); }
  }
</style>
