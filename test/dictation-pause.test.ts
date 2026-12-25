import assert from "node:assert/strict";
import test from "node:test";
import {
  createPausableAudio,
  createPausableWait,
  type PausableAudioTarget
} from "../src/lib/dictation-pause.ts";

function createFakeTimers() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<
    number,
    { at: number; every?: number; handler: () => void }
  >();

  const add = (handler: () => void, timeout: number, every?: number) => {
    const id = nextId++;
    timers.set(id, { at: now + timeout, every, handler });
    return id;
  };
  const clear = (id: number) => {
    timers.delete(id);
  };
  const advance = (milliseconds: number) => {
    const target = now + milliseconds;
    while (true) {
      let nextIdToRun: number | null = null;
      let nextAt = Infinity;
      for (const [id, timer] of timers) {
        if (timer.at <= target && timer.at < nextAt) {
          nextAt = timer.at;
          nextIdToRun = id;
        }
      }
      if (nextIdToRun === null) break;
      const timer = timers.get(nextIdToRun);
      if (!timer) break;
      now = timer.at;
      if (timer.every !== undefined) {
        timer.at += timer.every;
      } else {
        timers.delete(nextIdToRun);
      }
      timer.handler();
    }
    now = target;
  };

  return {
    now: () => now,
    setTimeout: (handler: () => void, timeout: number) =>
      add(handler, timeout),
    clearTimeout: clear,
    setInterval: (handler: () => void, timeout: number) =>
      add(handler, timeout, timeout),
    clearInterval: clear,
    advance
  };
}

function createFakeAudio(
  playImpl?: (call: number) => Promise<void>
): {
  audio: PausableAudioTarget;
  calls: { play: number; pause: number };
  emit: (type: "playing" | "ended" | "error") => void;
} {
  const calls = { play: 0, pause: 0 };
  const listeners = new Map<string, Set<() => void>>();
  const audio: PausableAudioTarget = {
    currentTime: 0,
    addEventListener(type, listener) {
      let entries = listeners.get(type);
      if (!entries) {
        entries = new Set();
        listeners.set(type, entries);
      }
      entries.add(listener);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    pause() {
      calls.pause += 1;
    },
    play() {
      calls.play += 1;
      return playImpl ? playImpl(calls.play) : Promise.resolve();
    }
  };
  return {
    audio,
    calls,
    emit(type) {
      for (const listener of [...(listeners.get(type) ?? [])]) {
        listener();
      }
    }
  };
}

test("暂停音频后继续播放保留进度，不回到词首", async () => {
  const timers = createFakeTimers();
  const { audio, calls, emit } = createFakeAudio();
  const playback = createPausableAudio(audio, {
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout
  });
  assert.equal(calls.play, 1);

  audio.currentTime = 1.35;
  emit("playing");
  playback.pause();
  assert.equal(playback.paused, true);
  assert.equal(audio.currentTime, 1.35);
  assert.equal(calls.pause, 1);

  playback.resume();
  assert.equal(playback.paused, false);
  assert.equal(audio.currentTime, 1.35);
  assert.equal(calls.play, 2);
  emit("ended");
  assert.deepEqual(await playback.promise, { ok: true, cancelled: false });
});

test("暂停中的音频被取消时停止并重置到开头", async () => {
  const timers = createFakeTimers();
  const { audio, calls } = createFakeAudio();
  const playback = createPausableAudio(audio, {
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout
  });

  audio.currentTime = 2.1;
  playback.pause();
  playback.cancel();
  assert.deepEqual(await playback.promise, { ok: false, cancelled: true });
  assert.equal(audio.currentTime, 0);
  assert.equal(calls.pause, 2);

  playback.resume();
  assert.equal(calls.play, 1);
});

test("播放尚未启动时暂停不会超时失败，恢复后继续启动", async () => {
  const timers = createFakeTimers();
  const { audio, calls, emit } = createFakeAudio((call) =>
    call === 1
      ? Promise.reject(new Error("AbortError"))
      : Promise.resolve()
  );
  let settled = false;
  const playback = createPausableAudio(audio, {
    setTimeout: timers.setTimeout,
    clearTimeout: timers.clearTimeout
  });
  playback.promise.then(() => {
    settled = true;
  });

  playback.pause();
  await Promise.resolve();
  assert.equal(settled, false);
  timers.advance(5000);
  await Promise.resolve();
  assert.equal(settled, false);

  playback.resume();
  assert.equal(calls.play, 2);
  emit("playing");
  emit("ended");
  assert.deepEqual(await playback.promise, { ok: true, cancelled: false });
});

test("暂停倒计时冻结剩余时间，继续后从剩余时间恢复", async () => {
  const timers = createFakeTimers();
  const ticks: number[] = [];
  const wait = createPausableWait(5000, {
    now: timers.now,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
    onTick: (remainingMs) => ticks.push(remainingMs)
  });
  assert.equal(ticks[0], 5000);

  timers.advance(1500);
  assert.equal(ticks.at(-1), 3500);
  wait.pause();
  const ticksWhilePaused = ticks.length;
  timers.advance(10000);
  assert.equal(ticks.length, ticksWhilePaused);
  assert.equal(wait.paused, true);

  let resolved = false;
  wait.promise.then(() => {
    resolved = true;
  });
  wait.resume();
  assert.equal(ticks.at(-1), 3500);
  timers.advance(3499);
  await Promise.resolve();
  assert.equal(resolved, false);
  assert.equal(ticks.at(-1), 250);
  timers.advance(1);
  assert.equal(await wait.promise, true);
  assert.equal(ticks.at(-1), 0);
});

test("取消倒计时立即结束且不再触发计时", async () => {
  const timers = createFakeTimers();
  const ticks: number[] = [];
  const wait = createPausableWait(3000, {
    now: timers.now,
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
    onTick: (remainingMs) => ticks.push(remainingMs)
  });
  timers.advance(750);
  wait.cancel();
  assert.equal(await wait.promise, false);
  const ticksAfterCancel = ticks.length;
  timers.advance(5000);
  assert.equal(ticks.length, ticksAfterCancel);
});
