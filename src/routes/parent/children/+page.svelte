<script lang="ts">
  import { onMount } from "svelte";
  import { authState, refreshFamilyContext } from "../../../lib/auth.svelte";
  import {
    archiveFamilyStudent,
    createFamilyStudent,
    listFamilyStudents,
    updateFamilyStudent,
    type FamilyStudentDetail
  } from "../../../lib/family-api";

  let students = $state<FamilyStudentDetail[]>([]);
  let loading = $state(true);
  let busyId = $state<number | "new" | null>(null);
  let errorMessage = $state("");
  let successMessage = $state("");
  let newName = $state("");
  let newGrade = $state(1);
  let editingId = $state<number | null>(null);
  let editName = $state("");
  let editGrade = $state(1);

  async function loadStudents() {
    loading = true;
    errorMessage = "";
    try {
      students = await listFamilyStudents();
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "孩子列表加载失败";
    } finally {
      loading = false;
    }
  }

  async function syncAuth() {
    await refreshFamilyContext().catch(() => undefined);
  }

  async function addStudent(event: SubmitEvent) {
    event.preventDefault();
    if (!newName.trim()) {
      errorMessage = "请填写孩子姓名";
      return;
    }
    busyId = "new";
    errorMessage = "";
    successMessage = "";
    try {
      await createFamilyStudent({
        name: newName.trim(),
        grade: Number(newGrade)
      });
      newName = "";
      await loadStudents();
      await syncAuth();
      successMessage = "孩子档案已新增";
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "新增孩子失败";
    } finally {
      busyId = null;
    }
  }

  function beginEdit(student: FamilyStudentDetail) {
    editingId = student.id;
    editName = student.name;
    editGrade = student.grade;
    errorMessage = "";
  }

  async function saveEdit(studentId: number) {
    if (!editName.trim()) {
      errorMessage = "姓名不能为空";
      return;
    }
    busyId = studentId;
    errorMessage = "";
    try {
      await updateFamilyStudent(studentId, {
        name: editName.trim(),
        grade: Number(editGrade)
      });
      editingId = null;
      await loadStudents();
      await syncAuth();
      successMessage = "孩子档案已更新";
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "更新孩子失败";
    } finally {
      busyId = null;
    }
  }

  async function archiveStudent(student: FamilyStudentDetail) {
    if (
      !window.confirm(
        `确认归档“${student.name}”？历史学习记录会保留，设备需要重新绑定到其他孩子。`
      )
    ) {
      return;
    }
    busyId = student.id;
    errorMessage = "";
    try {
      await archiveFamilyStudent(student.id);
      await loadStudents();
      await syncAuth();
      successMessage = `“${student.name}”已归档`;
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "归档孩子失败";
    } finally {
      busyId = null;
    }
  }

  onMount(() => {
    void loadStudents();
  });
</script>

<svelte:head>
  <title>孩子管理 · 小安</title>
</svelte:head>

<section class="parent-page" aria-labelledby="children-title">
  <header class="page-heading">
    <div>
      <a href="/parent">← 家长中心</a>
      <h1 id="children-title">孩子管理</h1>
      <p>每个孩子的进度、题目和掌握证据相互独立。</p>
    </div>
  </header>

  {#if errorMessage}<p class="notice error" role="alert">{errorMessage}</p>{/if}
  {#if successMessage}<p class="notice success" role="status">{successMessage}</p>{/if}

  <form class="add-card" onsubmit={addStudent}>
    <div>
      <span class="kicker">新增档案</span>
      <h2>添加另一个孩子</h2>
    </div>
    <label>
      <span>姓名</span>
      <input bind:value={newName} maxlength="30" placeholder="孩子姓名" />
    </label>
    <label>
      <span>年级</span>
      <select bind:value={newGrade}>
        {#each Array.from({ length: 9 }, (_, index) => index + 1) as grade}
          <option value={grade}>{grade} 年级</option>
        {/each}
      </select>
    </label>
    <button class="primary-button" type="submit" disabled={busyId === "new"}>
      {busyId === "new" ? "正在新增…" : "新增孩子"}
    </button>
  </form>

  <div class="list-heading">
    <h2>家庭孩子</h2>
    <span>共 {students.filter((student) => student.status === "active").length} 位在读</span>
  </div>

  {#if loading}
    <p class="empty">正在读取孩子档案…</p>
  {:else if students.length === 0}
    <p class="empty">还没有孩子档案。</p>
  {:else}
    <div class="student-list">
      {#each students as student (student.id)}
        <article class:archived={student.status === "archived"} class="student-card">
          {#if editingId === student.id}
            <div class="edit-grid">
              <label>
                <span>姓名</span>
                <input bind:value={editName} maxlength="30" />
              </label>
              <label>
                <span>年级</span>
                <select bind:value={editGrade}>
                  {#each Array.from({ length: 9 }, (_, index) => index + 1) as grade}
                    <option value={grade}>{grade} 年级</option>
                  {/each}
                </select>
              </label>
              <div class="actions">
                <button class="primary-button" type="button" onclick={() => saveEdit(student.id)} disabled={busyId === student.id}>
                  保存
                </button>
                <button class="ghost-button" type="button" onclick={() => (editingId = null)}>
                  取消
                </button>
              </div>
            </div>
          {:else}
            <div class="student-main">
              <span class="avatar" aria-hidden="true">{student.name.slice(0, 1)}</span>
              <div>
                <h3>{student.name}</h3>
                <p>
                  {student.grade} 年级 · {student.status === "active" ? "在读" : "已归档"}
                  {#if authState.currentStudent?.id === student.id} · 当前孩子{/if}
                </p>
              </div>
            </div>
            {#if student.status === "active"}
              <div class="actions">
                <button class="ghost-button" type="button" onclick={() => beginEdit(student)}>
                  编辑
                </button>
                <button class="danger-button" type="button" onclick={() => archiveStudent(student)} disabled={busyId === student.id}>
                  归档
                </button>
              </div>
            {/if}
          {/if}
        </article>
      {/each}
    </div>
  {/if}
</section>

<style>
  .parent-page { display: grid; gap: 18px; }
  .page-heading a { color: var(--ink-soft); font-size: 0.82rem; text-decoration: none; }
  .page-heading h1 { margin: 8px 0 4px; font-family: var(--display); font-size: clamp(1.8rem, 4vw, 2.5rem); }
  .page-heading p, .empty, .student-main p { margin: 0; color: var(--ink-soft); }
  .notice { margin: 0; padding: 11px 14px; border-radius: 12px; }
  .notice.error { color: #8f2d2d; background: #fff0ee; }
  .notice.success { color: #1f6d48; background: #edf9f2; }
  .add-card {
    display: grid;
    grid-template-columns: minmax(180px, 1fr) minmax(140px, 220px) 130px auto;
    gap: 12px;
    align-items: end;
    padding: 18px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--card);
  }
  .kicker { color: var(--math-ink); font-size: 0.74rem; font-weight: 700; letter-spacing: 0.08em; }
  .add-card h2, .list-heading h2 { margin: 3px 0 0; font-size: 1.1rem; }
  label { display: grid; gap: 6px; color: var(--ink-soft); font-size: 0.78rem; }
  input, select {
    min-height: 42px;
    padding: 0 11px;
    border: 1px solid var(--line);
    border-radius: 11px;
    color: var(--ink);
    background: #fff;
    font: inherit;
  }
  button { min-height: 42px; padding: 0 16px; border-radius: 11px; font: inherit; cursor: pointer; }
  .primary-button { border: 0; color: #fff; background: var(--math); font-weight: 700; }
  .ghost-button { border: 1px solid var(--line); color: var(--ink); background: #fff; }
  .danger-button { border: 1px solid #f1c4c0; color: #9b342d; background: #fff8f7; }
  button:disabled { opacity: 0.55; cursor: wait; }
  .list-heading { display: flex; align-items: baseline; justify-content: space-between; }
  .list-heading span { color: var(--ink-soft); font-size: 0.82rem; }
  .student-list { display: grid; gap: 10px; }
  .student-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 15px 17px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--card);
  }
  .student-card.archived { opacity: 0.65; }
  .student-main { display: flex; align-items: center; gap: 12px; }
  .avatar {
    display: grid;
    width: 44px;
    height: 44px;
    place-items: center;
    border-radius: 14px;
    color: var(--math-ink);
    background: var(--math-pale);
    font-weight: 800;
  }
  .student-main h3 { margin: 0 0 3px; font-size: 1rem; }
  .actions { display: flex; gap: 8px; }
  .edit-grid { display: grid; width: 100%; grid-template-columns: 1fr 130px auto; gap: 10px; align-items: end; }
  @media (max-width: 760px) {
    .add-card, .edit-grid { grid-template-columns: 1fr; }
    .student-card { align-items: flex-start; flex-direction: column; }
  }
</style>
