<script lang="ts">
  import { onDestroy, onMount, tick } from "svelte";
  import { api } from "../../../lib/api";
  import {
    DICTATION_AUTO_WAIT_DEFAULT_SECONDS,
    DICTATION_AUTO_WAIT_MAX_SECONDS,
    DICTATION_AUTO_WAIT_MIN_SECONDS,
    normalizeDictationAutoWaitSeconds,
    parseDictationAutoWaitSeconds
  } from "../../../lib/dictation-playback";
  import {
    canManageWordbook,
    estimateTrainingPlan,
    importStatusLabel,
    importSummary,
    parseTrainingDailyCount,
    parseTrainingDuration,
    vocabularyBookMeta,
    type EnglishTrainingPlan,
    type ImportResult,
    type Semester,
    type TrainingPlanMode,
    type VocabularyBook,
    type VocabularyBooksResponse,
    type VocabularySettings,
    type VocabularyWordbookDeleted
  } from "../../../lib/english-settings";
  import {
    getBookAudioSummary,
    startBookAudioJob,
    type VocabAudioJob,
    type VocabAudioJobMode,
    type VocabAudioSummary
  } from "../../../lib/vocab-audio-generation";

  const SEMESTERS: Array<{ value: Semester; label: string }> = [
    { value: "upper", label: "上册" },
    { value: "lower", label: "下册" },
    { value: "full", label: "全册" }
  ];
  const IMPORT_PAGE_SIZE = 8;

  let activeTab = $state<"vocab" | "plan">("vocab");

  let loading = $state(true);
  let loadError = $state("");
  let books = $state<VocabularyBook[]>([]);
  let settings = $state<VocabularySettings | null>(null);
  let currentTextbookId = $state<number | null>(null);
  let isDefaultBook = $state(false);
  let selectedBookId = $state<number | null>(null);
  let planBookId = $state<number | null>(null);
  let pageRequest = 0;
  let openMenuBookId = $state<number | null>(null);
  let menuPosition = $state({ top: 0, left: 0 });
  let menuTrigger = $state<HTMLButtonElement | null>(null);
  let menuFirstItem = $state<HTMLButtonElement>();

  let wordbookDialog = $state<HTMLDialogElement>();
  let wordbookNameInput = $state<HTMLInputElement>();
  let createButton = $state<HTMLButtonElement>();
  let deleteDialog = $state<HTMLDialogElement>();
  let deleteHeading = $state<HTMLHeadingElement>();
  let dialogFocusTarget = $state<HTMLElement>();
  let deleteFocusTarget = $state<HTMLElement>();
  let fileInput = $state<HTMLInputElement>();
  let wordbookDialogMode = $state<"create" | "edit">("create");
  let editingWordbookId = $state<number | null>(null);
  let createName = $state("");
  let createGrade = $state<string | number>("");
  let createSemester = $state("");
  let savingBook = $state(false);
  let createError = $state("");
  let deleteTarget = $state<VocabularyBook | null>(null);
  let deletingBook = $state(false);
  let deleteError = $state("");

  let importText = $state("");
  let importFileName = $state("");
  let importing = $state(false);
  let importFeedback = $state<{
    kind: "success" | "error" | "working";
    text: string;
  } | null>(null);
  let importResult = $state<ImportResult | null>(null);
  let importResultPage = $state(1);

  let audioSummary = $state<VocabAudioSummary | null>(null);
  let audioLoading = $state(false);
  let audioError = $state("");
  let audioFeedback = $state("");
  let audioStartingMode = $state<VocabAudioJobMode | null>(null);
  let audioRequest = 0;
  let audioPollTimer: number | null = null;
  let audioConfirmDialog = $state<HTMLDialogElement>();
  let audioConfirmHeading = $state<HTMLHeadingElement>();
  let audioConfirmCancelButton = $state<HTMLButtonElement>();
  let audioRegenerateButton = $state<HTMLButtonElement>();

  let plan = $state<EnglishTrainingPlan | null>(null);
  let planLoading = $state(false);
  let planError = $state("");
  let planInputMode = $state<TrainingPlanMode>("duration");
  let planDays = $state<string | number>("");
  let planDailyCount = $state<string | number>("");
  let savingPlan = $state(false);
  let planFeedback = $state<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  let planRequest = 0;
  let autoWaitSeconds = $state<string | number>(
    DICTATION_AUTO_WAIT_DEFAULT_SECONDS
  );
  let savingAutoWait = $state(false);
  let autoWaitFeedback = $state<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  let selectedBook = $derived(
    books.find((book) => book.id === selectedBookId) ?? null
  );
  let menuBook = $derived(
    books.find((book) => book.id === openMenuBookId) ?? null
  );
  let planBook = $derived(
    books.find((book) => book.id === planBookId) ?? null
  );
  let wordbooks = $derived(books.filter((book) => book.kind === "wordbook"));
  let textbooks = $derived(books.filter((book) => book.kind === "textbook"));
  let importPageCount = $derived(
    Math.max(1, Math.ceil((importResult?.rows.length ?? 0) / IMPORT_PAGE_SIZE))
  );
  let visibleImportRows = $derived(
    (importResult?.rows ?? []).slice(
      (importResultPage - 1) * IMPORT_PAGE_SIZE,
      importResultPage * IMPORT_PAGE_SIZE
    )
  );
  let savedDays = $derived(plan?.durationDays ?? null);
  let planNeedsConfiguration = $derived(
    Boolean(plan) && !planLoading && !planError && !savedDays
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
    settings?.englishAutoWaitSeconds ?? DICTATION_AUTO_WAIT_DEFAULT_SECONDS
  );
  let parsedAutoWaitSeconds = $derived(
    parseDictationAutoWaitSeconds(autoWaitSeconds)
  );
  let audioJob = $derived(audioSummary?.job ?? null);
  let audioJobActive = $derived(
    audioJob?.status === "queued" || audioJob?.status === "running"
  );
  let audioBusy = $derived(
    audioJobActive || audioStartingMode !== null
  );
  let canGenerateMissingAudio = $derived(
    Boolean(
      selectedBook?.kind === "wordbook" &&
        audioSummary?.generationAvailable &&
        !audioBusy &&
        audioSummary.total > 0 &&
        audioSummary.missing > 0
    )
  );
  let canRegenerateAudio = $derived(
    Boolean(
      selectedBook?.kind === "wordbook" &&
        audioSummary?.generationAvailable &&
        !audioBusy &&
        audioSummary.total > 0
    )
  );

  function choosePlanBook(
    catalog: VocabularyBooksResponse,
    nextSettings: VocabularySettings,
    preferredId: number | null
  ): number | null {
    const ids = new Set(catalog.textbooks.map((book) => book.id));
    if (preferredId && ids.has(preferredId)) return preferredId;
    if (
      nextSettings.textbooks.english &&
      ids.has(nextSettings.textbooks.english)
    ) {
      return nextSettings.textbooks.english;
    }
    if (catalog.currentTextbookId && ids.has(catalog.currentTextbookId)) {
      return catalog.currentTextbookId;
    }
    return catalog.textbooks[0]?.id ?? null;
  }

  async function loadBooks(
    preferredBookId: number | null = selectedBookId,
    preferredPlanBookId: number | null = planBookId,
    syncAutoWait = true
  ): Promise<void> {
    const request = ++pageRequest;
    const [catalog, nextSettings] = await Promise.all([
      api<VocabularyBooksResponse>("/vocab/textbooks?subject=english"),
      api<VocabularySettings>("/vocab/settings")
    ]);
    if (request !== pageRequest) return;

    books = catalog.textbooks;
    settings = nextSettings;
    if (syncAutoWait) {
      autoWaitSeconds = normalizeDictationAutoWaitSeconds(
        nextSettings.englishAutoWaitSeconds
      );
    }
    currentTextbookId = catalog.currentTextbookId;
    isDefaultBook = catalog.isDefault;
    selectedBookId = choosePlanBook(catalog, nextSettings, preferredBookId);
    planBookId = choosePlanBook(catalog, nextSettings, preferredPlanBookId);
  }

  async function loadPage(): Promise<void> {
    loading = true;
    loadError = "";
    autoWaitFeedback = null;
    try {
      await loadBooks(null, null);
      await loadPlan(planBookId);
      await loadAudioSummary(selectedBookId);
    } catch (error) {
      loadError =
        error instanceof Error ? error.message : "英语设置加载失败，请重试。";
    } finally {
      loading = false;
    }
  }

  async function loadPlan(textbookId: number | null): Promise<void> {
    const request = ++planRequest;
    planError = "";
    planFeedback = null;
    plan = null;
    planInputMode = "duration";
    planDays = "";
    planDailyCount = "";
    if (!textbookId) {
      planLoading = false;
      return;
    }

    planLoading = true;
    try {
      const nextPlan = await api<EnglishTrainingPlan>(
        `/vocab/training-plan?subject=english&textbookId=${textbookId}`
      );
      if (request !== planRequest) return;
      plan = nextPlan;
      planInputMode = nextPlan.planMode ?? "duration";
      planDays = nextPlan.durationDays
        ? String(nextPlan.durationDays)
        : "";
      planDailyCount =
        nextPlan.dailyNewCount === null
          ? ""
          : String(nextPlan.dailyNewCount);
    } catch (error) {
      if (request !== planRequest) return;
      planError =
        error instanceof Error ? error.message : "听写计划读取失败，请重试。";
    } finally {
      if (request === planRequest) planLoading = false;
    }
  }

  function stopAudioPolling(): void {
    if (audioPollTimer !== null) {
      window.clearTimeout(audioPollTimer);
      audioPollTimer = null;
    }
  }

  function clearAudioState(): void {
    stopAudioPolling();
    audioRequest += 1;
    audioSummary = null;
    audioError = "";
    audioFeedback = "";
    audioStartingMode = null;
    audioLoading = false;
  }

  function scheduleAudioPolling(
    bookId: number,
    request: number
  ): void {
    stopAudioPolling();
    audioPollTimer = window.setTimeout(() => {
      audioPollTimer = null;
      void refreshAudioSummary(bookId, request);
    }, 2_000);
  }

  async function refreshAudioSummary(
    bookId: number,
    request: number
  ): Promise<void> {
    try {
      const nextSummary = await getBookAudioSummary(bookId);
      if (request !== audioRequest || selectedBookId !== bookId) return;
      audioSummary = nextSummary;
      audioError = "";
      const job = nextSummary.job;
      if (job?.status === "queued" || job?.status === "running") {
        scheduleAudioPolling(bookId, request);
      } else {
        stopAudioPolling();
      }
    } catch (error) {
      if (request !== audioRequest || selectedBookId !== bookId) return;
      stopAudioPolling();
      audioError =
        error instanceof Error ? error.message : "音频状态读取失败。";
    }
  }

  async function loadAudioSummary(
    bookId: number | null,
    { silent = false }: { silent?: boolean } = {}
  ): Promise<void> {
    stopAudioPolling();
    const request = ++audioRequest;
    const book = books.find((entry) => entry.id === bookId) ?? null;
    audioError = "";
    audioFeedback = "";
    if (!bookId || book?.kind !== "wordbook") {
      audioSummary = null;
      audioLoading = false;
      return;
    }

    audioLoading = !silent;
    try {
      const nextSummary = await getBookAudioSummary(bookId);
      if (request !== audioRequest || selectedBookId !== bookId) return;
      audioSummary = nextSummary;
      const job = nextSummary.job;
      if (job?.status === "queued" || job?.status === "running") {
        scheduleAudioPolling(bookId, request);
      }
    } catch (error) {
      if (request !== audioRequest || selectedBookId !== bookId) return;
      audioSummary = null;
      audioError =
        error instanceof Error ? error.message : "音频状态读取失败。";
    } finally {
      if (request === audioRequest) audioLoading = false;
    }
  }

  function audioJobResult(job: VocabAudioJob): string {
    if (job.status === "completed") {
      return `${job.succeeded} 个词已完成，新的音频已生效。`;
    }
    if (job.status === "partial_failed") {
      return `${job.succeeded} 个成功，${job.failed} 个未更新；原有音频已保留，可再次尝试。`;
    }
    if (job.status === "failed") {
      return "本次音频生成没有完成，原有音频未受影响。";
    }
    return "";
  }

  async function startAudioJob(mode: VocabAudioJobMode): Promise<void> {
    const book = selectedBook;
    if (!book || book.kind !== "wordbook" || audioBusy) return;
    audioStartingMode = mode;
    audioError = "";
    audioFeedback = "";
    try {
      const job = await startBookAudioJob(book.id, mode);
      if (selectedBookId !== book.id) return;
      if (audioSummary) {
        audioSummary = { ...audioSummary, job };
      }
      audioFeedback =
        mode === "missing"
          ? "已开始补齐缺失音频，任务会在后台继续。"
          : "已开始重新生成整本音频，任务会在后台继续。";
      closeAudioConfirmDialog();
      scheduleAudioPolling(book.id, audioRequest);
    } catch (error) {
      const status = (error as Error & { status?: number }).status;
      audioError =
        error instanceof Error ? error.message : "音频生成任务启动失败。";
      if (status === 409) {
        await loadAudioSummary(book.id, { silent: true });
      }
    } finally {
      if (selectedBookId === book.id) audioStartingMode = null;
    }
  }

  function openAudioConfirmDialog(): void {
    if (!canRegenerateAudio) return;
    if (!audioConfirmDialog?.open) audioConfirmDialog?.showModal();
    void tick().then(() => audioConfirmCancelButton?.focus());
  }

  function closeAudioConfirmDialog(): void {
    if (audioConfirmDialog?.open) audioConfirmDialog.close();
  }

  function handleAudioConfirmClose(): void {
    audioRegenerateButton?.focus({ preventScroll: true });
  }

  function handleAudioConfirmCancel(event: Event): void {
    event.preventDefault();
    if (!audioStartingMode) closeAudioConfirmDialog();
  }

  function selectBook(bookId: number): void {
    selectedBookId = bookId;
    importFeedback = null;
    importResult = null;
    importResultPage = 1;
    void loadAudioSummary(bookId);
    closeBookMenu();
  }

  function closeBookMenu(): void {
    openMenuBookId = null;
    menuTrigger = null;
  }

  function toggleBookMenu(
    book: VocabularyBook,
    trigger: HTMLButtonElement
  ): void {
    if (openMenuBookId === book.id) {
      closeBookMenu();
      return;
    }
    const rect = trigger.getBoundingClientRect();
    const width = 132;
    menuPosition = {
      top: Math.min(rect.bottom + 6, window.innerHeight - 104),
      left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))
    };
    openMenuBookId = book.id;
    menuTrigger = trigger;
    void tick().then(() => menuFirstItem?.focus({ preventScroll: true }));
  }

  function handleWindowPointerDown(event: PointerEvent): void {
    if (!openMenuBookId) return;
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(".book-menu-popover") ||
      target?.closest(".book-menu-trigger")
    ) {
      return;
    }
    closeBookMenu();
  }

  function handleWindowKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape" && openMenuBookId) {
      event.preventDefault();
      const trigger = menuTrigger;
      closeBookMenu();
      trigger?.focus({ preventScroll: true });
    }
  }

  function editBookFromMenu(book: VocabularyBook): void {
    const trigger = menuTrigger;
    closeBookMenu();
    openEditWordbookDialog(book, trigger ?? undefined);
  }

  function deleteBookFromMenu(book: VocabularyBook): void {
    const trigger = menuTrigger;
    closeBookMenu();
    openDeleteDialog(book, trigger ?? undefined);
  }

  function openCreateWordbookDialog(): void {
    wordbookDialogMode = "create";
    editingWordbookId = null;
    dialogFocusTarget = createButton;
    createName = "";
    createGrade = "";
    createSemester = "";
    createError = "";
    if (!wordbookDialog?.open) wordbookDialog?.showModal();
    void tick().then(() => wordbookNameInput?.focus());
  }

  function openEditWordbookDialog(
    book: VocabularyBook,
    trigger?: HTMLElement
  ): void {
    if (!canManageWordbook(book)) return;
    wordbookDialogMode = "edit";
    editingWordbookId = book.id;
    dialogFocusTarget = trigger;
    createName = book.name;
    createGrade = book.grade ?? "";
    createSemester = book.semester ?? "";
    createError = "";
    if (!wordbookDialog?.open) wordbookDialog?.showModal();
    void tick().then(() => wordbookNameInput?.focus());
  }

  function closeWordbookDialog(): void {
    if (wordbookDialog?.open) wordbookDialog.close();
  }

  function handleWordbookDialogClose(): void {
    if (dialogFocusTarget?.isConnected) {
      dialogFocusTarget.focus({ preventScroll: true });
    } else {
      createButton?.focus({ preventScroll: true });
    }
  }

  function handleWordbookDialogCancel(event: Event): void {
    event.preventDefault();
    closeWordbookDialog();
  }

  async function submitWordbook(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const name = createName.trim();
    if (!name) {
      createError = "请填写词书名称。";
      wordbookNameInput?.focus();
      return;
    }

    let grade: number | null = null;
    if (String(createGrade).trim()) {
      grade = Number(createGrade);
      if (!Number.isInteger(grade) || grade < 1 || grade > 12) {
        createError = "年级需为 1–12 的整数。";
        return;
      }
    }

    const isEditing =
      wordbookDialogMode === "edit" && editingWordbookId !== null;
    const targetId = isEditing ? editingWordbookId : null;
    if (isEditing && !targetId) {
      createError = "没有找到要修改的词书。";
      return;
    }

    savingBook = true;
    createError = "";
    try {
      const saved = await api<{ id: number; name: string }>(
        isEditing ? `/vocab/textbooks/${targetId}` : "/vocab/textbooks",
        {
          method: isEditing ? "PATCH" : "POST",
          body: JSON.stringify({
            name,
            grade,
            semester: createSemester || null
          })
        }
      );
      try {
        await loadBooks(saved.id, planBookId);
        selectedBookId = saved.id;
        await loadAudioSummary(saved.id);
        if (isEditing && planBookId === saved.id) {
          await loadPlan(saved.id);
        }
        importFeedback = {
          kind: "success",
          text: isEditing
            ? `已保存《${saved.name}》的修改。`
            : `已创建《${saved.name}》，可继续导入词表。`
        };
      } catch (error) {
        importFeedback = {
          kind: "error",
          text: `《${saved.name}》已保存，但列表刷新失败：${
            error instanceof Error ? error.message : "请刷新页面重试。"
          }`
        };
      }
      closeWordbookDialog();
    } catch (error) {
      createError =
        error instanceof Error
          ? error.message
          : isEditing
            ? "词书修改失败，请重试。"
            : "词书创建失败，请重试。";
    } finally {
      savingBook = false;
    }
  }

  function openDeleteDialog(
    book: VocabularyBook,
    trigger?: HTMLElement
  ): void {
    if (!canManageWordbook(book)) return;
    deleteTarget = book;
    deleteFocusTarget = trigger;
    deleteError = "";
    if (!deleteDialog?.open) deleteDialog?.showModal();
    void tick().then(() => deleteHeading?.focus());
  }

  function closeDeleteDialog(): void {
    if (deleteDialog?.open) deleteDialog.close();
  }

  function handleDeleteDialogClose(): void {
    if (deleteFocusTarget?.isConnected) {
      deleteFocusTarget.focus({ preventScroll: true });
    } else {
      createButton?.focus({ preventScroll: true });
    }
  }

  function handleDeleteDialogCancel(event: Event): void {
    event.preventDefault();
    if (!deletingBook) closeDeleteDialog();
  }

  async function deleteWordbook(): Promise<void> {
    const target = deleteTarget;
    if (!target || !canManageWordbook(target)) return;
    deletingBook = true;
    deleteError = "";
    try {
      await api<VocabularyWordbookDeleted>(
        `/vocab/textbooks/${target.id}`,
        {
          method: "DELETE",
          headers: { "X-Confirm-Delete": "DELETE_VOCAB_WORDBOOK" }
        }
      );
    } catch (error) {
      deleteError =
        error instanceof Error ? error.message : "词书删除失败，请重试。";
      deletingBook = false;
      return;
    }

    try {
      await loadBooks(null, planBookId === target.id ? null : planBookId);
      await loadPlan(planBookId);
      await loadAudioSummary(selectedBookId);
      importResult = null;
      importResultPage = 1;
      importFeedback = {
        kind: "success",
        text: `已删除《${target.name}》。`
      };
      closeDeleteDialog();
    } catch (error) {
      importFeedback = {
        kind: "error",
        text: `《${target.name}》已删除，但列表刷新失败：${
          error instanceof Error ? error.message : "请刷新页面重试。"
        }`
      };
      closeDeleteDialog();
    } finally {
      deletingBook = false;
    }
  }

  function chooseImportFile(): void {
    fileInput?.click();
  }

  async function handleImportFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (file.size > 10_000_000) {
      importFeedback = {
        kind: "error",
        text: "文件超过 10 MB，请拆分后再导入。"
      };
      return;
    }
    try {
      importText = await file.text();
      importFileName = file.name;
      importFeedback = null;
      importResult = null;
      importResultPage = 1;
    } catch {
      importFeedback = {
        kind: "error",
        text: "文件读取失败，请重新选择。"
      };
    }
  }

  async function importWordbook(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const book = selectedBook;
    if (!book) {
      importFeedback = {
        kind: "error",
        text: "请先选择一本独立词书。"
      };
      return;
    }
    if (book.kind !== "wordbook") {
      importFeedback = {
        kind: "error",
        text: "请从左侧选择独立词书，或新建一本。"
      };
      return;
    }
    if (!importText.trim()) {
      importFeedback = {
        kind: "error",
        text: "请粘贴表格或选择文件。"
      };
      return;
    }

    importing = true;
    importFeedback = { kind: "working", text: "正在导入…" };
    let result: ImportResult;
    try {
      result = await api<ImportResult>(
        `/vocab/textbooks/${book.id}/import`,
        {
          method: "POST",
          body: JSON.stringify({ text: importText })
        }
      );
    } catch (error) {
      importFeedback = {
        kind: "error",
        text:
          error instanceof Error ? error.message : "词书导入失败，请重试。"
      };
      importing = false;
      return;
    }

    importResult = result;
    importResultPage = 1;
    importFeedback = {
      kind: result.failed > 0 ? "error" : "success",
      text: importSummary(result)
    };
    importText = "";
    importFileName = "";
    try {
      await loadBooks(book.id, planBookId);
      if (planBookId === book.id) await loadPlan(book.id);
      await loadAudioSummary(book.id);
    } catch (error) {
      importFeedback = {
        kind: "error",
        text: `导入结果已返回，但列表刷新失败：${
          error instanceof Error ? error.message : "请刷新页面重试。"
        }`
      };
    } finally {
      importing = false;
    }
  }

  function changePlanBook(event: Event): void {
    const textbookId = Number(
      (event.currentTarget as HTMLSelectElement).value
    );
    planBookId = textbookId || null;
    void loadPlan(planBookId);
  }

  async function savePlan(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const textbookId = planBookId;
    const durationDays = parseTrainingDuration(planDays);
    const maxDailyCount = plan?.dailyLimit ?? 100;
    const dailyNewCount = parseTrainingDailyCount(
      planDailyCount,
      maxDailyCount
    );
    if (!textbookId) {
      planFeedback = {
        kind: "error",
        text: "请先选择听写词书。"
      };
      return;
    }
    if (planInputMode === "duration" && !durationDays) {
      planFeedback = {
        kind: "error",
        text: "完成天数需为 1–3650 的整数。"
      };
      return;
    }
    if (planInputMode === "daily" && !dailyNewCount) {
      planFeedback = {
        kind: "error",
        text: `每日新词数需为 1–${maxDailyCount} 的整数。`
      };
      return;
    }
    if (planInputMode === "daily" && plan?.remainingNewWords === 0) {
      planFeedback = {
        kind: "error",
        text: "当前没有剩余新词，无法按每日词数计算计划天数。"
      };
      return;
    }

    savingPlan = true;
    planFeedback = null;
    let selectionSaved = false;
    try {
      if (settings?.textbooks.english !== textbookId) {
        settings = await api<VocabularySettings>("/vocab/settings", {
          method: "PUT",
          body: JSON.stringify({ englishTextbookId: textbookId })
        });
        selectionSaved = true;
      }
    } catch (error) {
      planFeedback = {
        kind: "error",
        text:
          error instanceof Error ? error.message : "听写词书选择保存失败。"
      };
      savingPlan = false;
      return;
    }

    let planSaved = false;
    try {
      await api<EnglishTrainingPlan>("/vocab/training-plan", {
        method: "PUT",
        body: JSON.stringify({
          subject: "english",
          textbookId,
          ...(planInputMode === "duration"
            ? { durationDays }
            : { dailyNewCount })
        })
      });
      planSaved = true;
    } catch (error) {
      planFeedback = {
        kind: "error",
        text: selectionSaved
          ? `词书已切换，计划未保存：${
              error instanceof Error ? error.message : "请重试。"
            }`
          : error instanceof Error
            ? error.message
            : "听写计划保存失败。"
      };
      savingPlan = false;
      return;
    }

    try {
      await loadBooks(selectedBookId, textbookId, false);
      await loadPlan(textbookId);
      if (planSaved && plan && !planError) {
        planFeedback = {
          kind: "success",
          text: "听写计划已保存并重新读取。"
        };
      } else if (planSaved) {
        planFeedback = {
          kind: "error",
          text: "计划已保存，但重新读取失败，请刷新页面确认。"
        };
      }
    } catch (error) {
      planFeedback = {
        kind: "error",
        text: `计划已保存，但页面刷新失败：${
          error instanceof Error ? error.message : "请刷新页面确认。"
        }`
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
      const nextSettings = await api<VocabularySettings>(
        "/vocab/settings",
        {
          method: "PUT",
          body: JSON.stringify({ englishAutoWaitSeconds: seconds })
        }
      );
      settings = nextSettings;
      autoWaitSeconds = normalizeDictationAutoWaitSeconds(
        nextSettings.englishAutoWaitSeconds
      );
      autoWaitFeedback = {
        kind: "success",
        text: "英语自动等待时间已保存，将从下一场英语听写开始生效。"
      };
    } catch (error) {
      autoWaitFeedback = {
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "英语自动等待时间保存失败，请重试。"
      };
    } finally {
      savingAutoWait = false;
    }
  }

  onMount(() => {
    void loadPage();
  });

  onDestroy(() => {
    stopAudioPolling();
    audioRequest += 1;
  });
</script>

<svelte:window
  onpointerdown={handleWindowPointerDown}
  onkeydown={handleWindowKeydown}
/>

<svelte:head>
  <title>英语设置 · 家长中心</title>
  <meta
    name="description"
    content="管理英语词书、导入单词表并设置听写计划。"
  />
</svelte:head>

<section class="parent-page" aria-labelledby="parent-title">
  <header class="parent-heading">
    <div>
      <a class="back-link" href="/parent">返回家长中心</a>
      <h1 id="parent-title">英语设置</h1>
      <p>管理词书，安排每天要听写的单词。</p>
    </div>
    <div class="book-tally" aria-label="英语词书概览">
      <strong>{books.length}</strong>
      <span>本词书</span>
    </div>
  </header>

  <div class="settings-tabs" role="tablist" aria-label="英语设置分类">
    <button
      type="button"
      role="tab"
      aria-selected={activeTab === "vocab"}
      class:active={activeTab === "vocab"}
      onclick={() => (activeTab = "vocab")}
    >词汇管理</button>
    <button
      type="button"
      role="tab"
      aria-selected={activeTab === "plan"}
      class:active={activeTab === "plan"}
      onclick={() => (activeTab = "plan")}
    >听写设置</button>
  </div>

  {#if loading}
    <section class="page-state" aria-live="polite">
      <span class="state-mark" aria-hidden="true"></span>
      <p>正在读取英语设置…</p>
    </section>
  {:else if loadError}
    <section class="page-state is-error" role="alert">
      <span class="state-mark" aria-hidden="true">!</span>
      <h2>英语设置暂时无法读取</h2>
      <p>{loadError}</p>
      <button
        class="primary-button"
        type="button"
        onclick={() => void loadPage()}
      >
        重试
      </button>
    </section>
  {:else}
    <div class="parent-layout is-single">
      {#if activeTab === "vocab"}
        <aside class="paper-panel book-panel" aria-labelledby="book-panel-title">
        <header class="panel-heading">
          <div>
            <span class="panel-kicker">词书管理</span>
            <h2 id="book-panel-title">英语词书</h2>
          </div>
          <button
            class="secondary-button compact-button"
            type="button"
            bind:this={createButton}
            onclick={openCreateWordbookDialog}
          >
            新建
          </button>
        </header>

        {#if books.length === 0}
          <div class="book-empty">
            <p>还没有可用的英语词书。</p>
            <button
              class="text-action"
              type="button"
              onclick={openCreateWordbookDialog}
            >
              新建第一本词书
            </button>
          </div>
        {:else}
          <div class="book-list" aria-label="英语词书列表">
            {#if wordbooks.length}
              <p class="book-group-label">独立词书</p>
              {#each wordbooks as book (book.id)}
                <div
                  class="book-row"
                  class:is-selected={selectedBookId === book.id}
                  class:is-plan-book={planBookId === book.id}
                >
                  <button
                    class="book-row-select"
                    type="button"
                    aria-pressed={selectedBookId === book.id}
                    onclick={() => selectBook(book.id)}
                  >
                    <span class="book-row-copy">
                      <strong>{book.name}</strong>
                      <small>{vocabularyBookMeta(book)}</small>
                    </span>
                    {#if planBookId === book.id}
                      <span class="book-badge">听写中</span>
                    {/if}
                  </button>
                  {#if canManageWordbook(book)}
                    <button
                      class="book-menu-trigger"
                      type="button"
                      aria-label={`打开《${book.name}》操作菜单`}
                      aria-haspopup="menu"
                      aria-expanded={openMenuBookId === book.id}
                      onclick={(event) =>
                        toggleBookMenu(book, event.currentTarget)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="5" cy="12" r="1.7"></circle>
                        <circle cx="12" cy="12" r="1.7"></circle>
                        <circle cx="19" cy="12" r="1.7"></circle>
                      </svg>
                    </button>
                  {/if}
                </div>
              {/each}
            {/if}

            {#if textbooks.length}
              <p class="book-group-label">教材</p>
              {#each textbooks as book (book.id)}
                <div
                  class="book-row"
                  class:is-selected={selectedBookId === book.id}
                  class:is-plan-book={planBookId === book.id}
                >
                  <button
                    class="book-row-select"
                    type="button"
                    aria-pressed={selectedBookId === book.id}
                    onclick={() => selectBook(book.id)}
                  >
                    <span class="book-row-copy">
                      <strong>{book.name}</strong>
                      <small>{vocabularyBookMeta(book)}</small>
                    </span>
                    {#if planBookId === book.id}
                      <span class="book-badge">听写中</span>
                    {/if}
                  </button>
                </div>
              {/each}
            {/if}
          </div>
        {/if}

        {#if menuBook && openMenuBookId !== null}
          <div
            class="book-menu-popover"
            id={`book-menu-${menuBook.id}`}
            style={`top: ${menuPosition.top}px; left: ${menuPosition.left}px;`}
            role="menu"
            aria-label={`${menuBook.name}管理操作`}
          >
            <button
              class="book-menu-item"
              type="button"
              role="menuitem"
              bind:this={menuFirstItem}
              onclick={() => editBookFromMenu(menuBook)}
            >
              修改
            </button>
            <button
              class="book-menu-item is-danger"
              type="button"
              role="menuitem"
              onclick={() => deleteBookFromMenu(menuBook)}
            >
              删除
            </button>
          </div>
        {/if}

        {#if currentTextbookId}
          <p class="book-note">
            学生端当前使用：
            <strong>
              {books.find((book) => book.id === currentTextbookId)?.name ??
                "未知词书"}
            </strong>
            {#if isDefaultBook}<span>（自动）</span>{/if}
          </p>
        {/if}
      </aside>
      {/if}

      <div class="parent-workspace">
        {#if activeTab === "vocab"}
        <section
          class="paper-panel import-panel"
          aria-labelledby="import-title"
        >
          <header class="panel-heading">
            <div>
              <span class="panel-kicker">词书内容</span>
              <h2 id="import-title">导入单词</h2>
            </div>
            {#if selectedBook}
              <span class="target-book">{selectedBook.name}</span>
            {/if}
          </header>

          {#if !selectedBook}
            <div class="inline-state">
              <p>先新建一本独立词书，再导入单词表。</p>
              <button
                class="primary-button compact-button"
                type="button"
                onclick={openCreateWordbookDialog}
              >
                新建词书
              </button>
            </div>
          {:else if selectedBook.kind !== "wordbook"}
            <div class="inline-state">
              <p>教材内容由内置词库管理。请选择独立词书进行导入。</p>
            </div>
          {:else}
            <form class="import-form" onsubmit={importWordbook}>
              <label class="field">
                <span>单词表</span>
                <textarea
                  bind:value={importText}
                  rows="7"
                  spellcheck="false"
                  placeholder={"单词\t音标\t中文含义\t英文例句\t例句中文\t词性\napple\tˈæpəl\t苹果\tI eat an apple.\t我吃一个苹果。\tn."}
                ></textarea>
              </label>
              <p class="field-help">
                表头：单词、音标、中文含义、英文例句、例句中文、词性。支持
                Markdown、TSV、CSV。
              </p>
              <div class="import-actions">
                <button
                  class="file-button"
                  type="button"
                  aria-controls="vocab-import-file"
                  onclick={chooseImportFile}
                >
                  选择文件
                </button>
                <input
                  id="vocab-import-file"
                  class="visually-hidden-input"
                  bind:this={fileInput}
                  type="file"
                  aria-hidden="true"
                  tabindex="-1"
                  accept=".md,.markdown,.tsv,.csv,text/plain,text/csv"
                  onchange={handleImportFile}
                />
                {#if importFileName}
                  <span class="file-name">{importFileName}</span>
                {/if}
                <button
                  class="primary-button compact-button"
                  type="submit"
                  disabled={importing}
                >
                  {importing ? "导入中…" : "导入词书"}
                </button>
              </div>
            </form>
          {/if}

          {#if selectedBook?.kind === "wordbook"}
            <section
              class="audio-panel"
              aria-labelledby="book-audio-title"
            >
              <header class="audio-heading">
                <div>
                  <span class="panel-kicker">听写音频</span>
                  <h3 id="book-audio-title">整本音频</h3>
                </div>
                {#if audioSummary}
                  <strong class="audio-count">
                    {audioSummary.ready} / {audioSummary.total}
                  </strong>
                {/if}
              </header>

              {#if audioLoading}
                <p class="audio-note" role="status">正在读取音频状态…</p>
              {:else if audioError}
                <div class="audio-error" role="alert">
                  <span>{audioError}</span>
                  <button
                    class="text-action"
                    type="button"
                    onclick={() =>
                      void loadAudioSummary(selectedBookId, { silent: true })}
                  >
                    重试
                  </button>
                </div>
              {:else if audioSummary}
                <p class="audio-note">
                  {#if !audioSummary.generationAvailable}
                    当前环境未开启音频生成。
                  {:else if audioSummary.total === 0}
                    词书还没有单词，暂不能生成音频。
                  {:else if audioSummary.missing > 0}
                    已有 {audioSummary.ready} 个词可听，
                    {audioSummary.missing} 个词缺少音频。
                  {:else}
                    整本 {audioSummary.total} 个词都已准备音频。
                  {/if}
                </p>

                {#if audioJobActive && audioJob}
                  <div class="audio-progress" aria-live="polite">
                    <div class="audio-progress-copy">
                      <span>正在生成整本音频</span>
                      <span>{audioJob.processed} / {audioJob.total}</span>
                    </div>
                    <div
                      class="audio-progress-track"
                      role="progressbar"
                      aria-label="整本音频生成进度"
                      aria-valuemin="0"
                      aria-valuemax={audioJob.total}
                      aria-valuenow={audioJob.processed}
                    >
                      <span
                        style={`width: ${Math.round(
                          (audioJob.processed / Math.max(1, audioJob.total)) *
                            100
                        )}%`}
                      ></span>
                    </div>
                    <p>任务会在后台继续，可以先离开此页面。</p>
                  </div>
                {:else if audioJob}
                  <p
                    class="audio-result"
                    class:is-error={audioJob.status === "failed"}
                    role="status"
                  >
                    {audioJobResult(audioJob)}
                  </p>
                {/if}

                {#if audioFeedback}
                  <p class="audio-result" role="status">{audioFeedback}</p>
                {/if}

                <div class="audio-actions">
                  <button
                    class="primary-button compact-button"
                    type="button"
                    disabled={!canGenerateMissingAudio}
                    onclick={() => void startAudioJob("missing")}
                  >
                    {audioStartingMode === "missing"
                      ? "正在启动…"
                      : "生成整本缺失音频"}
                  </button>
                  <button
                    class="secondary-button compact-button"
                    type="button"
                    bind:this={audioRegenerateButton}
                    disabled={!canRegenerateAudio}
                    onclick={openAudioConfirmDialog}
                  >
                    {audioStartingMode === "all"
                      ? "正在启动…"
                      : "重新生成整本音频"}
                  </button>
                </div>
              {/if}
            </section>
          {:else if selectedBook}
            <div class="audio-panel is-readonly">
              <p class="audio-note">
                教材音频由平台统一维护，无需在家庭词书中生成。
              </p>
            </div>
          {/if}

          {#if importFeedback}
            <p
              class="feedback"
              class:is-error={importFeedback.kind === "error"}
              class:is-success={importFeedback.kind === "success"}
              role={importFeedback.kind === "error" ? "alert" : "status"}
            >
              {importFeedback.text}
            </p>
          {/if}

          {#if importResult}
            <section
              class="import-result"
              aria-labelledby="import-result-title"
            >
              <header>
                <h3 id="import-result-title">逐行结果</h3>
                <span>共 {importResult.total} 行</span>
              </header>
              <div class="result-table-wrap">
                <table class="result-table">
                  <thead>
                    <tr>
                      <th scope="col">行</th>
                      <th scope="col">单词</th>
                      <th scope="col">结果</th>
                      <th scope="col">说明</th>
                    </tr>
                  </thead>
                  <tbody>
                    {#each visibleImportRows as row (`${row.line}-${row.word}-${row.status}`)}
                      <tr>
                        <td data-label="行">{row.line}</td>
                        <td data-label="单词">{row.word || "（空）"}</td>
                        <td data-label="结果">
                          <span class={`result-status is-${row.status}`}>
                            {importStatusLabel(row.status)}
                          </span>
                        </td>
                        <td data-label="说明">{row.reason || "—"}</td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
              {#if importPageCount > 1}
                <div class="result-pager">
                  <button
                    class="secondary-button compact-button"
                    type="button"
                    disabled={importResultPage <= 1}
                    onclick={() => (importResultPage -= 1)}
                  >
                    上一页
                  </button>
                  <span>第 {importResultPage} / {importPageCount} 页</span>
                  <button
                    class="secondary-button compact-button"
                    type="button"
                    disabled={importResultPage >= importPageCount}
                    onclick={() => (importResultPage += 1)}
                  >
                    下一页
                  </button>
                </div>
              {/if}
            </section>
          {/if}
        </section>
        {/if}

        {#if activeTab === "plan"}
        <section class="paper-panel plan-panel" aria-labelledby="plan-title">
          <header class="panel-heading">
            <div>
              <span class="panel-kicker">听写管理</span>
              <h2 id="plan-title">听写计划</h2>
            </div>
          </header>

          <section
            class="auto-wait-setting"
            aria-labelledby="english-auto-wait-title"
          >
            <div class="auto-wait-heading">
              <div>
                <span class="panel-kicker">自动播放节奏</span>
                <h3 id="english-auto-wait-title">英语自动等待时间</h3>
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
                <label class="field auto-wait-field">
                  <span>每词结束后等待</span>
                  <div class="auto-wait-input">
                    <input
                      type="number"
                      min={DICTATION_AUTO_WAIT_MIN_SECONDS}
                      max={DICTATION_AUTO_WAIT_MAX_SECONDS}
                      step="1"
                      inputmode="numeric"
                      bind:value={autoWaitSeconds}
                      aria-describedby="english-auto-wait-help"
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
              <p class="field-help" id="english-auto-wait-help">
                当前单词最后一轮朗读结束后，等待
                {parsedAutoWaitSeconds ?? savedAutoWaitSeconds}
                秒再自动播放下一词（最后一个词后进入核对）。范围
                {DICTATION_AUTO_WAIT_MIN_SECONDS}–{DICTATION_AUTO_WAIT_MAX_SECONDS}
                秒的整数，仅对当前孩子生效，不影响语文和其他孩子。
              </p>
              <div class="plan-actions">
                <button
                  class="primary-button compact-button"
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
                class:is-success={autoWaitFeedback.kind === "success"}
                role={autoWaitFeedback.kind === "error" ? "alert" : "status"}
              >
                {autoWaitFeedback.text}
              </p>
            {/if}
          </section>

          {#if books.length === 0}
            <div class="inline-state">
              <p>新建词书后才能设置听写计划。</p>
              <button
                class="primary-button compact-button"
                type="button"
                onclick={openCreateWordbookDialog}
              >
                新建词书
              </button>
            </div>
          {:else}
            <form class="plan-form" onsubmit={savePlan}>
              <fieldset class="plan-mode">
                <legend>计划方式</legend>
                <label
                  class="plan-mode-option"
                  class:is-selected={planInputMode === "duration"}
                >
                  <input
                    type="radio"
                    name="english-plan-mode"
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
                    name="english-plan-mode"
                    value="daily"
                    bind:group={planInputMode}
                  />
                  <span>按每日词数</span>
                </label>
              </fieldset>

              <div class="plan-fields">
                <label class="field">
                  <span>听写词书</span>
                  <select value={planBookId ?? ""} onchange={changePlanBook}>
                    {#each books as book (book.id)}
                      <option value={book.id}>
                        {book.name}
                        {book.kind === "wordbook" ? " · 词书" : " · 教材"}
                      </option>
                    {/each}
                  </select>
                </label>
                {#if planInputMode === "duration"}
                  <label class="field">
                    <span>完成天数</span>
                    <input
                      type="number"
                      min="1"
                      max="3650"
                      step="1"
                      inputmode="numeric"
                      bind:value={planDays}
                      aria-describedby="plan-input-help"
                    />
                  </label>
                {:else}
                  <label class="field">
                    <span>每天新词数</span>
                    <input
                      type="number"
                      min="1"
                      max={plan?.dailyLimit ?? 100}
                      step="1"
                      inputmode="numeric"
                      bind:value={planDailyCount}
                      aria-describedby="plan-input-help"
                    />
                  </label>
                {/if}
              </div>
              <p class="field-help" id="plan-input-help">
                {#if planInputMode === "duration"}
                  1–3650 天。
                  {#if planEstimate}
                    保存后预计每天约 {planEstimate.dailyNewCount} 个新词。
                  {/if}
                {:else}
                  每天 1–{plan?.dailyLimit ?? 100} 个新词（不超过每日上限）。
                  {#if planEstimate}
                    保存后预计共 {planEstimate.durationDays} 天完成。
                  {:else if plan?.remainingNewWords === 0}
                    当前没有剩余新词。
                  {/if}
                {/if}
              </p>

              {#if planLoading}
                <p class="inline-note" aria-live="polite">正在读取计划…</p>
              {:else if planError}
                <div class="inline-state is-error" role="alert">
                  <p>{planError}</p>
                  <button
                    class="secondary-button compact-button"
                    type="button"
                    onclick={() => void loadPlan(planBookId)}
                  >
                    重试
                  </button>
                </div>
              {:else if plan}
                <div class="plan-readout">
                  <strong>{plan.textbookName}</strong>
                  <span>共 {plan.totalWords} 个单词</span>
                  <span>剩余新词 {plan.remainingNewWords}</span>
                  {#if plan.planMode}
                    <span>
                      {plan.planMode === "daily" ? "按每日词数" : "按完成天数"}
                    </span>
                  {/if}
                  {#if plan.dailyNewCount !== null}
                    <span>每日新词 {plan.dailyNewCount} 个</span>
                  {/if}
                  {#if plan.daysRemaining}
                    <span>计划剩余 {plan.daysRemaining} 天</span>
                  {/if}
                </div>
                {#if plan.todayNewCount || plan.dueReviewCount}
                  <p class="today-readout">
                    今日新词 {plan.todayNewCount} 个 · 今日到期复习
                    {plan.dueReviewCount} 个
                  </p>
                {/if}
                {#if planNeedsConfiguration}
                  <p class="configuration-hint">
                    计划尚未设置，请填写完成天数或每日新词数后保存。
                  </p>
                {/if}
              {:else if !planBook}
                <p class="configuration-hint">
                  选择词书后即可设置听写计划。
                </p>
              {/if}

              <div class="plan-actions">
                <button
                  class="primary-button compact-button"
                  type="submit"
                  disabled={savingPlan || planLoading || !planBookId}
                >
                  {savingPlan ? "保存中…" : "保存听写计划"}
                </button>
                {#if plan?.recommendedDays}
                  <span>按每日上限参考 {plan.recommendedDays} 天</span>
                {/if}
              </div>
            </form>
          {/if}

          {#if planFeedback}
            <p
              class="feedback"
              class:is-error={planFeedback.kind === "error"}
              class:is-success={planFeedback.kind === "success"}
              role={planFeedback.kind === "error" ? "alert" : "status"}
            >
              {planFeedback.text}
            </p>
          {/if}
        </section>
        {/if}
      </div>
    </div>
  {/if}
</section>

<dialog
  class="wordbook-dialog"
  bind:this={wordbookDialog}
  aria-labelledby="wordbook-dialog-title"
  onclose={handleWordbookDialogClose}
  oncancel={handleWordbookDialogCancel}
>
  <form onsubmit={submitWordbook}>
    <header class="dialog-heading">
      <div>
        <span class="panel-kicker">
          {wordbookDialogMode === "edit" ? "修改词书" : "新建词书"}
        </span>
        <h2 id="wordbook-dialog-title">
          {wordbookDialogMode === "edit"
            ? "修改英语词书"
            : "添加英语词书"}
        </h2>
      </div>
      <button
        class="close-button"
        type="button"
        aria-label={wordbookDialogMode === "edit"
          ? "关闭修改词书"
          : "关闭新建词书"}
        onclick={closeWordbookDialog}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      </button>
    </header>
    <div class="dialog-body">
      <label class="field">
        <span>词书名称</span>
        <input
          bind:this={wordbookNameInput}
          bind:value={createName}
          maxlength="80"
          autocomplete="off"
        />
      </label>
      <div class="dialog-row">
        <label class="field">
          <span>年级 <small>可选</small></span>
          <input
            type="number"
            min="1"
            max="12"
            step="1"
            inputmode="numeric"
            bind:value={createGrade}
          />
        </label>
        <label class="field">
          <span>学期 <small>可选</small></span>
          <select bind:value={createSemester}>
            <option value="">不限</option>
            {#each SEMESTERS as semester}
              <option value={semester.value}>{semester.label}</option>
            {/each}
          </select>
        </label>
      </div>
      {#if createError}
        <p class="feedback is-error" role="alert">{createError}</p>
      {/if}
    </div>
    <footer class="dialog-actions">
      <button
        class="secondary-button"
        type="button"
        onclick={closeWordbookDialog}
      >
        取消
      </button>
      <button class="primary-button" type="submit" disabled={savingBook}>
        {savingBook
          ? wordbookDialogMode === "edit"
            ? "保存中…"
            : "创建中…"
          : wordbookDialogMode === "edit"
            ? "保存修改"
            : "创建词书"}
      </button>
    </footer>
  </form>
</dialog>

<dialog
  class="delete-dialog"
  bind:this={deleteDialog}
  aria-labelledby="delete-wordbook-title"
  onclose={handleDeleteDialogClose}
  oncancel={handleDeleteDialogCancel}
>
  {#if deleteTarget}
    <div class="dialog-heading">
      <div>
        <span class="panel-kicker">删除词书</span>
        <h2 id="delete-wordbook-title" tabindex="-1" bind:this={deleteHeading}>
          删除《{deleteTarget.name}》？
        </h2>
      </div>
    </div>
    <div class="dialog-body">
      <p class="delete-warning">
        这本词书及仅属于它的学习记录会被删除；共享单词仍保留在其他词书中。
      </p>
      {#if deleteTarget.id === planBookId || deleteTarget.id === currentTextbookId}
        <p class="delete-warning">
          它正在用于听写或学生端学习，删除后会自动切换到其他可用词书。
        </p>
      {/if}
      {#if deleteError}
        <p class="feedback is-error" role="alert">{deleteError}</p>
      {/if}
    </div>
    <footer class="dialog-actions">
      <button
        class="secondary-button"
        type="button"
        disabled={deletingBook}
        onclick={closeDeleteDialog}
      >
        取消
      </button>
      <button
        class="danger-button"
        type="button"
        disabled={deletingBook}
        onclick={() => void deleteWordbook()}
      >
        {deletingBook ? "删除中…" : "删除词书"}
      </button>
    </footer>
  {/if}
</dialog>

<dialog
  class="audio-dialog"
  bind:this={audioConfirmDialog}
  aria-labelledby="audio-confirm-title"
  onclose={handleAudioConfirmClose}
  oncancel={handleAudioConfirmCancel}
>
  <div class="dialog-heading">
    <div>
      <span class="panel-kicker">整本重新生成</span>
      <h2
        id="audio-confirm-title"
        tabindex="-1"
        bind:this={audioConfirmHeading}
      >
        重新生成整本音频？
      </h2>
    </div>
  </div>
  <div class="dialog-body">
    <p class="delete-warning">
      将为《{selectedBook?.name ?? "当前词书"}》的
      {audioSummary?.total ?? 0} 个词重新合成听写音频。
    </p>
    <p class="audio-dialog-note">
      生成在后台进行，不会改动单词和学习记录；完成后新的播放请求会使用新音频。
    </p>
  </div>
  <footer class="dialog-actions">
    <button
      class="secondary-button"
      type="button"
      bind:this={audioConfirmCancelButton}
      disabled={audioStartingMode === "all"}
      onclick={closeAudioConfirmDialog}
    >
      取消
    </button>
    <button
      class="primary-button"
      type="button"
      disabled={audioStartingMode === "all"}
      onclick={() => void startAudioJob("all")}
    >
      {audioStartingMode === "all" ? "正在启动…" : "确认重新生成"}
    </button>
  </footer>
</dialog>

<style>
  .parent-page {
    display: flex;
    width: min(100%, 1120px);
    flex-direction: column;
    gap: 24px;
    margin: 0 auto;
  }

  .parent-heading {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 24px;
  }

  .back-link {
    display: inline-flex;
    min-height: 34px;
    align-items: center;
    margin-bottom: 10px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    color: var(--ink-soft);
    background: var(--card);
    font-size: 0.76rem;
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
    font-size: 0.8rem;
    cursor: pointer;
  }

  .settings-tabs button.active {
    color: var(--english-ink);
    background: var(--card);
    box-shadow: var(--shadow-sm);
    font-weight: 700;
  }

  .parent-heading h1 {
    margin: 0;
    font-family: var(--display);
    font-size: clamp(2rem, 4vw, 3rem);
    font-weight: 600;
    letter-spacing: -0.04em;
    line-height: 1.1;
  }

  .parent-heading > div > p:last-child {
    margin: 8px 0 0;
    color: var(--ink-soft);
  }

  .book-tally {
    display: flex;
    min-width: 104px;
    flex-direction: column;
    align-items: end;
    padding: 12px 16px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--english-pale);
  }

  .book-tally strong {
    color: var(--english-ink);
    font-family: var(--latin);
    font-size: 1.5rem;
    line-height: 1;
  }

  .book-tally span {
    color: var(--english-ink);
    font-size: 0.76rem;
    font-weight: 700;
  }

  .parent-layout {
    display: grid;
    grid-template-columns: minmax(270px, 0.78fr) minmax(0, 1.55fr);
    align-items: start;
    gap: 18px;
  }

  .parent-layout.is-single {
    grid-template-columns: minmax(0, 1fr);
  }

  .parent-workspace {
    display: grid;
    gap: 18px;
    min-width: 0;
  }

  .paper-panel,
  .page-state {
    min-width: 0;
    padding: 22px;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    background: var(--card);
    box-shadow: var(--shadow-sm);
  }

  .book-panel {
    position: sticky;
    top: 16px;
    display: flex;
    max-height: calc(100dvh - 106px);
    flex-direction: column;
  }

  .panel-heading {
    display: flex;
    flex: none;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 16px;
  }

  .panel-heading h2 {
    margin: 2px 0 0;
    font-size: 1.18rem;
    font-weight: 700;
    letter-spacing: -0.02em;
  }

  .panel-kicker {
    color: var(--english-ink);
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.08em;
  }

  .compact-button {
    min-height: 38px;
    padding: 0 14px;
    font-size: 0.84rem;
    box-shadow: none;
  }

  .book-list {
    display: flex;
    min-height: 0;
    flex: 1;
    flex-direction: column;
    gap: 6px;
    overflow-y: auto;
    padding-right: 3px;
  }

  .book-group-label {
    margin: 8px 4px 2px;
    color: var(--ink-soft);
    font-size: 0.72rem;
    font-weight: 750;
  }

  .book-row {
    display: flex;
    width: 100%;
    min-width: 0;
    min-height: 58px;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 9px 9px 9px 11px;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    color: var(--ink);
    background: transparent;
    cursor: default;
    text-align: left;
  }

  .book-row-select {
    display: flex;
    min-width: 0;
    flex: 1;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 0;
    border: 0;
    color: inherit;
    background: transparent;
    cursor: pointer;
    font: inherit;
    text-align: left;
  }

  .book-row-select:focus-visible {
    border-radius: 6px;
    outline: 2px solid color-mix(in srgb, var(--english) 65%, var(--line));
    outline-offset: 2px;
  }

  .book-row:hover {
    border-color: var(--line);
    background: var(--paper-deep);
  }

  .book-row.is-selected {
    border-color: color-mix(in srgb, var(--english) 60%, var(--line));
    background: var(--english-pale);
  }

  .book-row-copy {
    display: grid;
    min-width: 0;
    gap: 2px;
  }

  .book-row-copy strong,
  .book-row-copy small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .book-row-copy strong {
    font-size: 0.9rem;
  }

  .book-row-copy small {
    color: var(--ink-soft);
    font-size: 0.72rem;
  }

  .book-badge,
  .target-book {
    flex: none;
    padding: 3px 8px;
    border-radius: var(--radius-pill);
    color: var(--english-ink);
    background: var(--english-pale);
    font-size: 0.68rem;
    font-weight: 800;
  }

  .book-row.is-selected .book-badge {
    background: var(--card);
  }

  .book-menu-trigger {
    display: grid;
    width: 30px;
    height: 30px;
    flex: none;
    place-items: center;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-pill);
    color: var(--ink-soft);
    background: transparent;
    cursor: pointer;
  }

  .book-menu-trigger:hover,
  .book-menu-trigger[aria-expanded="true"] {
    border-color: var(--line);
    color: var(--ink);
    background: var(--card);
  }

  .book-menu-trigger:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--english) 65%, var(--line));
    outline-offset: 2px;
  }

  .book-menu-trigger svg {
    width: 18px;
    height: 18px;
    fill: currentColor;
  }

  .book-menu-popover {
    position: fixed;
    z-index: 40;
    display: grid;
    width: 132px;
    padding: 6px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--card);
    box-shadow: var(--shadow-md);
  }

  .book-menu-item {
    min-height: 38px;
    padding: 0 12px;
    border: 0;
    border-radius: 10px;
    color: var(--ink);
    background: transparent;
    cursor: pointer;
    font: inherit;
    font-size: 0.84rem;
    font-weight: 700;
    text-align: left;
  }

  .book-menu-item:hover {
    background: var(--paper-deep);
  }

  .book-menu-item.is-danger {
    color: color-mix(in srgb, var(--error) 45%, var(--ink));
  }

  .book-menu-item.is-danger:hover {
    background: var(--error-pale);
  }

  .book-menu-item:focus-visible {
    outline: 2px solid color-mix(in srgb, var(--english) 65%, var(--line));
    outline-offset: -2px;
  }

  .target-book {
    max-width: 48%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .book-empty,
  .inline-state {
    display: grid;
    justify-items: start;
    gap: 10px;
    padding: 16px;
    border: 1px dashed var(--line-strong);
    border-radius: var(--radius-md);
    background: var(--paper-deep);
  }

  .book-empty {
    flex: 1;
    place-content: center;
  }

  .book-empty p,
  .inline-state p,
  .book-note,
  .field-help,
  .inline-note,
  .today-readout,
  .configuration-hint {
    margin: 0;
    color: var(--ink-soft);
    font-size: 0.8rem;
  }

  .book-note {
    flex: none;
    margin-top: 14px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
    overflow-wrap: anywhere;
  }

  .book-note strong {
    color: var(--ink);
  }

  .danger-button {
    display: inline-flex;
    min-height: 44px;
    align-items: center;
    justify-content: center;
    padding: 0 20px;
    border: 1px solid color-mix(in srgb, var(--error) 40%, var(--line));
    border-radius: var(--radius-pill);
    color: var(--ink);
    background: var(--error-pale);
    cursor: pointer;
    font-size: 0.92rem;
    font-weight: 750;
  }

  .danger-button:hover {
    border-color: var(--error);
  }

  .danger-button:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .danger-button.compact-button {
    min-height: 38px;
    padding: 0 14px;
    font-size: 0.84rem;
  }

  .text-action {
    min-height: 34px;
    padding: 0;
    border: 0;
    color: var(--english-ink);
    background: transparent;
    cursor: pointer;
    font-weight: 750;
  }

  .import-form {
    display: grid;
    gap: 8px;
  }

  .field {
    display: grid;
    min-width: 0;
    gap: 6px;
    color: var(--ink);
    font-size: 0.82rem;
    font-weight: 700;
  }

  .field small {
    color: var(--ink-soft);
    font-size: 0.7rem;
    font-weight: 500;
  }

  .field input,
  .field select,
  .field textarea {
    width: 100%;
    min-width: 0;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-sm);
    color: var(--ink);
    background: var(--paper);
    font-size: 0.9rem;
    font-weight: 400;
  }

  .field input,
  .field select {
    min-height: 42px;
    padding: 0 12px;
  }

  .field textarea {
    min-height: 154px;
    padding: 11px 12px;
    resize: vertical;
    font-family: ui-monospace, "Cascadia Code", Consolas, monospace;
    line-height: 1.55;
  }

  .field input:focus-visible,
  .field select:focus-visible,
  .field textarea:focus-visible,
  .file-button:focus-visible {
    outline: 3px solid color-mix(in srgb, var(--english) 34%, transparent);
    outline-offset: 2px;
  }

  .import-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 2px;
  }

  .file-button {
    display: inline-flex;
    min-height: 38px;
    align-items: center;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    background: var(--card);
    cursor: pointer;
    font-size: 0.84rem;
    font-weight: 700;
  }

  .visually-hidden-input {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .file-name {
    min-width: 0;
    max-width: 220px;
    overflow: hidden;
    color: var(--ink-soft);
    font-size: 0.76rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .import-actions .primary-button {
    margin-left: auto;
  }

  .audio-panel {
    display: grid;
    gap: 10px;
    margin-top: 16px;
    padding: 14px;
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--paper-deep);
  }

  .audio-panel.is-readonly {
    margin-top: 12px;
  }

  .audio-heading {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: 12px;
  }

  .audio-heading h3 {
    margin: 2px 0 0;
    font-size: 0.98rem;
  }

  .audio-count {
    flex: none;
    padding: 4px 9px;
    border-radius: var(--radius-pill);
    color: var(--english-ink);
    background: var(--english-pale);
    font-size: 0.74rem;
  }

  .audio-note {
    margin: 0;
    color: var(--ink-soft);
    font-size: 0.8rem;
    line-height: 1.55;
  }

  .audio-error {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 9px 10px;
    border-radius: var(--radius-sm);
    color: var(--english-ink);
    background: var(--error-pale);
    font-size: 0.78rem;
  }

  .audio-progress {
    display: grid;
    gap: 8px;
    padding: 11px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--card);
  }

  .audio-progress-copy {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    font-size: 0.78rem;
    font-weight: 750;
  }

  .audio-progress-track {
    height: 8px;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--paper-deep);
  }

  .audio-progress-track > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--english);
    transition: width 180ms ease;
  }

  .audio-progress p {
    margin: 0;
    color: var(--ink-soft);
    font-size: 0.74rem;
  }

  .audio-result {
    margin: 0;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    color: var(--success-ink);
    background: var(--success-pale);
    font-size: 0.78rem;
  }

  .audio-result.is-error {
    color: var(--english-ink);
    background: var(--error-pale);
  }

  .audio-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .feedback {
    margin: 12px 0 0;
    padding: 9px 11px;
    border-radius: var(--radius-sm);
    color: var(--ink-soft);
    background: var(--paper-deep);
    font-size: 0.8rem;
  }

  .feedback.is-success {
    color: var(--success-ink);
    background: var(--success-pale);
  }

  .feedback.is-error {
    color: var(--english-ink);
    background: var(--error-pale);
  }

  .import-result {
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid var(--line);
  }

  .import-result > header {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 8px;
  }

  .import-result h3 {
    margin: 0;
    font-size: 0.9rem;
  }

  .import-result > header span {
    color: var(--ink-soft);
    font-size: 0.74rem;
  }

  .result-table-wrap {
    max-height: 290px;
    overflow-y: auto;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
  }

  .result-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.78rem;
    table-layout: fixed;
  }

  .result-table th,
  .result-table td {
    padding: 8px 9px;
    border-bottom: 1px solid var(--line);
    overflow-wrap: anywhere;
    text-align: left;
    vertical-align: top;
  }

  .result-table th {
    position: sticky;
    top: 0;
    z-index: 1;
    color: var(--ink-soft);
    background: var(--paper-deep);
    font-size: 0.7rem;
    font-weight: 750;
  }

  .result-table th:first-child,
  .result-table td:first-child {
    width: 50px;
  }

  .result-table th:nth-child(2),
  .result-table td:nth-child(2) {
    width: 22%;
  }

  .result-table th:nth-child(3),
  .result-table td:nth-child(3) {
    width: 86px;
  }

  .result-table tr:last-child td {
    border-bottom: 0;
  }

  .result-status {
    display: inline-flex;
    min-height: 22px;
    align-items: center;
    padding: 0 7px;
    border-radius: var(--radius-pill);
    color: var(--ink-soft);
    background: var(--paper-deep);
    font-size: 0.68rem;
    font-weight: 800;
    white-space: nowrap;
  }

  .result-status.is-imported {
    color: var(--success-ink);
    background: var(--success-pale);
  }

  .result-status.is-skipped {
    color: var(--english-ink);
    background: var(--english-pale);
  }

  .result-status.is-failed {
    color: var(--english-ink);
    background: var(--error-pale);
  }

  .result-pager {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 10px;
    margin-top: 8px;
  }

  .result-pager span {
    color: var(--ink-soft);
    font-size: 0.74rem;
    text-align: center;
  }

  .plan-form {
    display: grid;
    gap: 10px;
  }

  .auto-wait-setting {
    display: grid;
    gap: 10px;
    margin-bottom: 18px;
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
    margin: 2px 0 0;
    font-size: 1rem;
  }

  .auto-wait-current {
    flex: none;
    padding: 4px 9px;
    border-radius: var(--radius-pill);
    color: var(--english-ink);
    background: var(--english-pale);
    font-size: 0.72rem;
    font-weight: 800;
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
    width: min(180px, 100%);
  }

  .auto-wait-input {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .auto-wait-input input {
    width: 112px;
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
    border-color: var(--english);
    color: var(--english-ink);
    background: var(--english-pale);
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
    border-color: var(--english);
    background: var(--english-pale);
    color: var(--english-ink);
  }

  .plan-mode-option input {
    margin: 0;
    accent-color: var(--english);
  }

  .plan-fields,
  .dialog-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(130px, 0.4fr);
    gap: 12px;
  }

  .plan-readout {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    background: var(--english-pale);
    color: var(--english-ink);
    font-size: 0.76rem;
  }

  .plan-readout strong {
    margin-right: 4px;
  }

  .plan-readout span {
    padding-left: 9px;
    border-left: 1px solid color-mix(in srgb, var(--english) 55%, var(--line));
  }

  .configuration-hint {
    padding: 9px 11px;
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    background: var(--notice-pale);
  }

  .inline-state.is-error {
    border-color: color-mix(in srgb, var(--error) 45%, var(--line));
    background: var(--error-pale);
  }

  .plan-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-top: 2px;
  }

  .plan-actions > span {
    color: var(--ink-soft);
    font-size: 0.74rem;
  }

  .page-state {
    display: grid;
    min-height: 320px;
    place-items: center;
    align-content: center;
    gap: 10px;
    text-align: center;
  }

  .page-state h2,
  .page-state p {
    margin: 0;
  }

  .page-state p {
    max-width: 520px;
    color: var(--ink-soft);
  }

  .state-mark {
    display: grid;
    width: 42px;
    height: 42px;
    place-items: center;
    border-radius: var(--radius-pill);
    color: var(--english-ink);
    background: var(--english-pale);
    font-weight: 800;
  }

  .state-mark::before {
    content: "…";
  }

  .page-state.is-error .state-mark::before {
    content: "!";
  }

  .wordbook-dialog,
  .delete-dialog,
  .audio-dialog {
    width: min(calc(100% - 28px), 560px);
    max-height: calc(100dvh - 32px);
    overflow-y: auto;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    color: var(--ink);
    background: var(--card);
    box-shadow: var(--shadow-lg);
  }

  .wordbook-dialog::backdrop,
  .delete-dialog::backdrop,
  .audio-dialog::backdrop {
    background: color-mix(in srgb, var(--ink) 26%, transparent);
  }

  .wordbook-dialog form {
    display: grid;
  }

  .dialog-heading {
    display: flex;
    align-items: start;
    justify-content: space-between;
    gap: 16px;
    padding: 22px 22px 0;
  }

  .dialog-heading h2 {
    margin: 4px 0 0;
    font-size: 1.3rem;
  }

  .close-button {
    display: grid;
    width: 36px;
    height: 36px;
    flex: none;
    place-items: center;
    border: 1px solid var(--line);
    border-radius: var(--radius-pill);
    color: var(--ink-soft);
    background: var(--card);
    cursor: pointer;
  }

  .close-button svg {
    width: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }

  .dialog-body {
    display: grid;
    gap: 14px;
    padding: 20px 22px;
  }

  .dialog-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 0 22px 22px;
  }

  .delete-warning {
    margin: 0;
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    color: var(--ink-soft);
    background: var(--paper-deep);
    font-size: 0.82rem;
  }

  .audio-dialog-note {
    margin: 0;
    color: var(--ink-soft);
    font-size: 0.8rem;
    line-height: 1.55;
  }

  @media (max-width: 900px) {
    .parent-layout {
      grid-template-columns: 1fr;
    }

    .book-panel {
      position: static;
      max-height: none;
    }

    .book-list {
      max-height: 340px;
    }
  }

  @media (max-width: 620px) {
    .parent-page {
      gap: 18px;
    }

    .parent-heading {
      align-items: center;
    }

    .parent-heading h1 {
      font-size: 2.05rem;
    }

    .parent-heading > div > p:last-child {
      max-width: 250px;
      font-size: 0.86rem;
    }

    .book-tally {
      min-width: 78px;
      padding: 9px 12px;
    }

    .book-tally strong {
      font-size: 1.3rem;
    }

    .paper-panel {
      padding: 16px;
    }

    .book-list {
      max-height: min(38vh, 310px);
    }

    .panel-heading {
      align-items: start;
    }

    .target-book {
      max-width: 42%;
    }

    .import-actions .primary-button {
      width: 100%;
      margin-left: 0;
    }

    .audio-actions {
      flex-direction: column;
    }

    .audio-actions button {
      width: 100%;
    }

    .file-name {
      max-width: calc(100% - 108px);
    }

    .plan-fields {
      grid-template-columns: 1fr;
    }

    .result-table-wrap {
      max-height: none;
      overflow: visible;
      border: 0;
    }

    .result-table,
    .result-table tbody,
    .result-table tr,
    .result-table td {
      display: block;
      width: 100%;
    }

    .result-table thead {
      display: none;
    }

    .result-table tr {
      margin-bottom: 8px;
      padding: 8px 10px;
      border: 1px solid var(--line);
      border-radius: var(--radius-sm);
    }

    .result-table td,
    .result-table td:first-child,
    .result-table td:nth-child(2),
    .result-table td:nth-child(3) {
      display: grid;
      width: 100%;
      grid-template-columns: 54px minmax(0, 1fr);
      gap: 8px;
      padding: 4px 0;
      border: 0;
    }

    .result-table td::before {
      content: attr(data-label);
      color: var(--ink-soft);
      font-size: 0.7rem;
      font-weight: 700;
    }

    .result-table tr:last-child {
      margin-bottom: 0;
    }

    .dialog-row {
      grid-template-columns: 1fr;
    }

    .dialog-heading {
      padding: 18px 18px 0;
    }

    .dialog-body {
      padding: 18px;
    }

    .dialog-actions {
      padding: 0 18px 18px;
    }
  }
</style>
