import { MOST_ROUNDS } from '../runtime-limits.js';

/** What the queue does beside its tasks. */
export type WorkQueueSetup = {
  /** Does the work that follows each task and each change, and calls the host. */
  afterTask(): void;
  /**
   * The work did not end. The queue dropped the tasks that were left. It does each task that comes
   * during this call, and then it drops each later one.
   */
  onTooMuchWork(): void;
};

/**
 * Does all the work of one runtime in one order. A callback of the host can call the runtime again
 * during the work. Such a call waits, so no code sees a state that is only half done. The text that
 * a user types goes into the form store with no task, and `changed()` is the call for it.
 */
export type WorkQueue = {
  /** Does the task now, or after the open work when a call comes during it. */
  run(task: () => void): void;
  /** Something changed outside a task. The work that follows a task is necessary again. */
  changed(): void;
  /** Drops each task and each later one. */
  close(): void;
};

/**
 * Creates the queue of a runtime.
 *
 * @param setup - The work after each task, and the call at the limit.
 * @returns The queue. It does nothing before the first task.
 * @example
 * const queue = createWorkQueue({ afterTask: tellHost, onTooMuchWork: reportLimit });
 * queue.run(() => form.setData({ city: 'Girona' }));
 */
export function createWorkQueue({ afterTask, onTooMuchWork }: WorkQueueSetup): WorkQueue {
  let tasks: (() => void)[] = [];
  let isWorking = false;
  let isChanged = false;
  let isClosed = false;

  /** Does one task and the work that follows. It gives `true` when this work caused more work. */
  function doRound(): boolean {
    const task = tasks.shift();
    const waiting = tasks.length;
    task?.();
    // `afterTask` does the work after each change of the task.
    isChanged = false;
    afterTask();
    return tasks.length > waiting || (isChanged && tasks.length === 0);
  }

  function work(): void {
    // A task that waited already is no new work, because a callback can call the runtime many times.
    let rounds = 0;
    while (tasks.length > 0 || isChanged) {
      if (doRound()) {
        rounds += 1;
      }
      if (rounds >= MOST_ROUNDS) {
        stopWork();
        return;
      }
    }
  }

  function stopWork(): void {
    tasks = [];
    onTooMuchWork();
    // The host can answer the issue, for example with an error view. This is the last work.
    const answers = tasks;
    tasks = [];
    if (answers.length > 0) {
      answers.forEach((answer) => answer());
      afterTask();
    }
    tasks = [];
    isChanged = false;
  }

  function workUntilDone(): void {
    if (isWorking || isClosed) {
      return;
    }
    isWorking = true;
    try {
      work();
    } finally {
      isWorking = false;
    }
  }

  return {
    run(task) {
      if (!isClosed) {
        tasks.push(task);
        workUntilDone();
      }
    },
    changed() {
      isChanged = !isClosed;
      workUntilDone();
    },
    close() {
      isClosed = true;
      isChanged = false;
      tasks = [];
    },
  };
}
