export interface AudioPlaybackOutcome {
  ok: boolean;
  cancelled?: boolean;
}

export interface PausablePlayback<T> {
  readonly kind: "audio" | "wait";
  readonly promise: Promise<T>;
  readonly paused: boolean;
  pause(): void;
  resume(): void;
  cancel(): void;
}

export interface PausableAudioTarget {
  currentTime: number;
  pause(): void;
  play(): Promise<void>;
  addEventListener(
    type: "playing" | "ended" | "error",
    listener: () => void
  ): void;
  removeEventListener(
    type: "playing" | "ended" | "error",
    listener: () => void
  ): void;
}

export interface PausableAudioOptions {
  startTimeoutMs?: number;
  setTimeout?: (handler: () => void, timeout: number) => number;
  clearTimeout?: (id: number) => void;
}

/**
 * 将一次 HTMLAudioElement 播放包装为可暂停、恢复和取消的操作。
 * 暂停只调用 audio.pause()，保留 currentTime；恢复时从原位置继续。
 * 只有失败、取消或结束时才清理事件；取消会重置到开头。
 */
export function createPausableAudio(
  audio: PausableAudioTarget,
  options: PausableAudioOptions = {}
): PausablePlayback<AudioPlaybackOutcome> {
  const startTimeoutMs = options.startTimeoutMs ?? 4000;
  const setTimeoutFn =
    options.setTimeout ??
    ((handler: () => void, timeout: number) =>
      window.setTimeout(handler, timeout));
  const clearTimeoutFn =
    options.clearTimeout ??
    ((id: number) => window.clearTimeout(id));

  let settled = false;
  let paused = false;
  let started = false;
  let startTimer: number | null = null;
  let playAttempt = 0;
  let resolvePromise!: (value: AudioPlaybackOutcome) => void;
  const promise = new Promise<AudioPlaybackOutcome>((resolve) => {
    resolvePromise = resolve;
  });

  const clearStartTimer = () => {
    if (startTimer !== null) {
      clearTimeoutFn(startTimer);
      startTimer = null;
    }
  };

  const stopAndReset = () => {
    audio.pause();
    try {
      audio.currentTime = 0;
    } catch {
      // Ignore reset failures for media that failed before metadata loaded.
    }
  };

  const handlePlaying = () => {
    started = true;
    clearStartTimer();
  };
  const handleEnded = () => finish(true);
  const handleError = () => finish(false);
  const removeListeners = () => {
    audio.removeEventListener("playing", handlePlaying);
    audio.removeEventListener("ended", handleEnded);
    audio.removeEventListener("error", handleError);
  };

  const finish = (ok: boolean, cancelled = false) => {
    if (settled) return;
    settled = true;
    clearStartTimer();
    if (!ok) stopAndReset();
    removeListeners();
    resolvePromise({ ok, cancelled });
  };

  const scheduleStartTimer = () => {
    clearStartTimer();
    startTimer = setTimeoutFn(() => {
      startTimer = null;
      if (!paused) finish(false);
    }, startTimeoutMs);
  };

  const startAudio = () => {
    const attempt = ++playAttempt;
    try {
      const request = audio.play();
      request?.catch(() => {
        if (attempt !== playAttempt || paused || settled) return;
        finish(false);
      });
    } catch {
      if (attempt === playAttempt && !paused && !settled) finish(false);
    }
  };

  const playback: PausablePlayback<AudioPlaybackOutcome> = {
    kind: "audio",
    promise,
    get paused() {
      return paused;
    },
    pause() {
      if (settled || paused) return;
      paused = true;
      if (!started) clearStartTimer();
      audio.pause();
    },
    resume() {
      if (settled || !paused) return;
      paused = false;
      if (!started) scheduleStartTimer();
      startAudio();
    },
    cancel() {
      finish(false, true);
    }
  };

  audio.addEventListener("playing", handlePlaying);
  audio.addEventListener("ended", handleEnded);
  audio.addEventListener("error", handleError);

  scheduleStartTimer();
  startAudio();
  return playback;
}

export interface PausableWaitOptions {
  tickMs?: number;
  now?: () => number;
  setInterval?: (handler: () => void, timeout: number) => number;
  clearInterval?: (id: number) => void;
  onTick?: (remainingMs: number) => void;
}

/**
 * 可暂停的倒计时等待。暂停时冻结剩余时间，恢复后从剩余时间继续，
 * 取消则立即以 false 结束。
 */
export function createPausableWait(
  milliseconds: number,
  options: PausableWaitOptions = {}
): PausablePlayback<boolean> {
  const tickMs = options.tickMs ?? 250;
  const now = options.now ?? (() => Date.now());
  const setIntervalFn =
    options.setInterval ??
    ((handler: () => void, timeout: number) =>
      window.setInterval(handler, timeout));
  const clearIntervalFn =
    options.clearInterval ??
    ((id: number) => window.clearInterval(id));

  let remainingMs = Math.max(0, milliseconds);
  let deadline = 0;
  let timer: number | null = null;
  let paused = false;
  let settled = false;
  let resolvePromise!: (value: boolean) => void;
  const promise = new Promise<boolean>((resolve) => {
    resolvePromise = resolve;
  });

  const clearTimer = () => {
    if (timer !== null) {
      clearIntervalFn(timer);
      timer = null;
    }
  };

  const finish = (completed: boolean) => {
    if (settled) return;
    settled = true;
    clearTimer();
    options.onTick?.(0);
    resolvePromise(completed);
  };

  const update = () => {
    remainingMs = Math.max(0, deadline - now());
    options.onTick?.(remainingMs);
    if (remainingMs <= 0) finish(true);
  };

  const startTimer = () => {
    clearTimer();
    deadline = now() + remainingMs;
    options.onTick?.(remainingMs);
    timer = setIntervalFn(update, tickMs);
  };

  const playback: PausablePlayback<boolean> = {
    kind: "wait",
    promise,
    get paused() {
      return paused;
    },
    pause() {
      if (settled || paused) return;
      paused = true;
      remainingMs = Math.max(0, deadline - now());
      clearTimer();
      if (remainingMs <= 0) finish(true);
    },
    resume() {
      if (settled || !paused) return;
      paused = false;
      if (remainingMs <= 0) {
        finish(true);
        return;
      }
      startTimer();
    },
    cancel() {
      finish(false);
    }
  };

  if (remainingMs <= 0) {
    finish(true);
  } else {
    startTimer();
  }
  return playback;
}
