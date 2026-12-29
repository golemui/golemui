import type { AppRuntimeIssue, AppWidgetError } from '../app-runtime-issue.js';
import type { AppHealth } from '../app-runtime-view.js';
import type { CheckedSharedOptions } from '../checked-runtime-options.js';
import { isPromise } from '../is-promise.js';
import { MOST_ROUNDS, MOST_WAITING_ISSUES } from '../runtime-limits.js';
import type { OpenForm } from '../surface/surface.js';
import { createWorkQueue } from './work-queue.js';

/** What makes a running app different from a running page body. */
export type RuntimeBaseSetup = {
  readonly options: CheckedSharedOptions;
  /** The warnings of the document. The host gets all of them after the first `start()`. */
  readonly warnings: readonly AppRuntimeIssue[];
  /** The form of the page, and the one of the dialog when a dialog is open. */
  forms(): readonly OpenForm[];
  /** What a component draws. The listeners get a call when one of these values is another one. */
  snapshot(): readonly unknown[];
  /** Does the work that follows a change, before the forms and the host. */
  followChange?(): void;
  /** Starts the listeners outside the runtime, and gives the function that ends them. */
  connect?(): () => void;
  /** Ends what waits for a person, because `dispose()` ends the runtime for ever. */
  endForever?(): void;
  /** Calls the callbacks that only this runtime has. The host started the runtime already. */
  tellHost?(): void;
};

/** What a running app and a running page body have in common. */
export type RuntimeBase = {
  /** Does work in the queue of the runtime. */
  run(task: () => void): void;
  /** Says that something changed outside a task of the queue. */
  changed(): void;
  report(issue: AppRuntimeIssue): void;
  callHost(callback: () => void): void;
  /**
   * Calls the host for an event of a widget. Before the first `start()` the call waits, because a
   * component draws the form before it starts the runtime.
   */
  tellEvent(callback: () => void): void;
  /** Reports code of the host that threw. The issue has no text of the cause. */
  reportCallback(name: string, cause: unknown): void;
  /** Counts open work for `idle()`, which leaves out work that waits for a person. */
  busy(isWaitingForPerson?: () => boolean): () => void;
  isStarted(): boolean;
  /** `false` before the first `start()` and after `dispose()`. Then the host gets no call. */
  canCallHost(): boolean;
  /** Calls the listener after a change of the snapshot or of the language. */
  subscribe(listener: () => void): () => void;
  readonly disposed: AbortSignal;
  /** The methods that both runtimes give to the host. */
  readonly life: {
    start(): void;
    stop(): void;
    dispose(): void;
    idle(): Promise<void>;
  };
};

const HEALTHY: AppHealth = { status: 'ok' };

/**
 * Creates the part that both runtimes share: the queue, the calls of the host and the life from
 * `start()` to `dispose()`.
 *
 * @param setup - What makes the two runtimes different.
 * @returns The common part. It calls nothing of the setup before the first work.
 */
export function createRuntimeBase(setup: RuntimeBaseSetup): RuntimeBase {
  const { options, forms } = setup;
  const { callbacks, localization } = options;
  const aborter = new AbortController();
  const listeners = new Set<{ readonly call: () => void }>();
  let waitingIssues: AppRuntimeIssue[] = [...setup.warnings];
  // A document with many warnings takes no place from an error.
  const mostWaitingIssues = MOST_WAITING_ISSUES + setup.warnings.length;
  let hasStarted = false;
  let disconnect: (() => void) | undefined;
  let waitingEvents: (() => void)[] = [];
  let language = localization?.lang;
  /** Another number after each notification of the translator, also for the same language. */
  let languageNumber = 0;
  let sentHealth: AppHealth | undefined;
  let sentErrors: string | undefined;
  let sentLists: readonly (readonly AppWidgetError[])[] = [];
  let drawn: readonly unknown[] = [];
  const openWork = new Set<{ readonly isWaitingForPerson?: () => boolean }>();
  let idleWaiters: (() => void)[] = [];

  const isDisposed = () => aborter.signal.aborted;
  const canCallHost = () => hasStarted && !isDisposed();

  const queue = createWorkQueue({
    afterTask() {
      setup.followChange?.();
      for (const form of forms()) {
        form.settle();
      }
      if (canCallHost()) {
        sendIssues();
        sendHealth();
        sendWidgetErrors();
        setup.tellHost?.();
      }
      callListeners();
      endIdleWaits();
    },
    onTooMuchWork() {
      report({
        code: 'TOO_MUCH_WORK',
        severity: 'error',
        message:
          `One change caused more than ${MOST_ROUNDS} rounds of work, so the runtime stopped. ` +
          'A callback or a listener changes the runtime in each call.',
      });
      if (canCallHost()) {
        sendIssues();
      }
    },
  });

  function report(issue: AppRuntimeIssue): void {
    if (isDisposed() || (!hasStarted && waitingIssues.length >= mostWaitingIssues)) {
      return;
    }
    waitingIssues.push(issue);
    queue.changed();
  }

  /** `true` when no work is open, or when all open work waits for a person. */
  function isIdle(): boolean {
    return [...openWork].every(({ isWaitingForPerson }) => {
      try {
        return isWaitingForPerson?.() === true;
      } catch (cause) {
        console.error(cause);
        return false;
      }
    });
  }

  /** Ends each wait in `idle()`. A caller of `idle()` looks again before it goes on. */
  function endIdleWaits(): void {
    if (idleWaiters.length > 0 && (isDisposed() || isIdle())) {
      const waiters = idleWaiters;
      idleWaiters = [];
      waiters.forEach((resolve) => resolve());
    }
  }

  function callHost(callback: () => void): void {
    if (!canCallHost()) {
      return;
    }
    tryHost('A callback', callback);
  }

  /** Runs code of the host. It can also fail later, when it is an `async` function. */
  function tryHost(name: string, call: () => unknown, onFault = reportCallback): void {
    const fail = (cause: unknown) => onFault(name, cause);
    try {
      const result = call();
      if (isPromise(result)) {
        result.then(undefined, fail);
      }
    } catch (cause) {
      fail(cause);
    }
  }

  function reportCallback(name: string, cause: unknown): void {
    // The issue has no text of the cause, because the text can have a value of the user.
    console.error(cause);
    report({
      code: 'CALLBACK_FAILED',
      severity: 'error',
      message: `${name} of the host threw. The runtime went on. The cause is in the console.`,
    });
  }

  function sendIssues(): void {
    const issues = waitingIssues;
    waitingIssues = [];
    for (const issue of issues) {
      if (isDisposed()) {
        return;
      }
      // An issue about a fault of `onIssue` would start the same callback again.
      tryHost(
        'onIssue',
        () => callbacks.onIssue?.(issue),
        (_name, cause) => console.error(cause),
      );
    }
  }

  function sendHealth(): void {
    const health =
      forms()
        .map((form) => form.health())
        .find(({ status }) => status !== 'ok') ?? HEALTHY;
    if (health !== sentHealth) {
      sentHealth = health;
      callHost(() => callbacks.onHealth?.({ ...health }));
    }
  }

  function sendWidgetErrors(): void {
    const lists = forms().map((form) => form.widgetErrors());
    if (sentErrors !== undefined && isSameList(lists, sentLists)) {
      return;
    }
    sentLists = lists;
    const text = JSON.stringify(lists.flat());
    if (text !== sentErrors) {
      sentErrors = text;
      callHost(() => callbacks.onWidgetErrors?.(JSON.parse(text)));
    }
  }

  function callListeners(): void {
    const next = [...setup.snapshot(), languageNumber];
    const isSame = isSameList(next, drawn);
    drawn = next;
    if (isSame) {
      return;
    }
    for (const listener of [...listeners]) {
      if (listeners.has(listener)) {
        tryHost('A listener', () => listener.call());
      }
    }
  }

  function changeLanguage(lang: string): void {
    language = lang;
    languageNumber += 1;
    forms().forEach((form) => form.languageChanged(lang));
  }

  /** Starts the listeners. Each one that starts also ends, when the code of another one throws. */
  function connect(): void {
    const ends: { readonly name: string; readonly call: () => void }[] = [];
    // The listeners outside can call back at once, so the runtime counts as started now.
    disconnect = () => ends.forEach(({ name, call }) => tryHost(name, call));
    if (localization !== undefined) {
      const name = 'The translator';
      tryHost(name, () => {
        // A translator can give the same language again, after it loaded its texts.
        const end = localization.subscribe((lang) => queue.run(() => changeLanguage(lang)));
        ends.push({ name, call: end });
      });
      // The language can change while nobody listens.
      if (localization.lang !== language) {
        changeLanguage(localization.lang);
      }
    }
    tryHost('The router', () => {
      const end = setup.connect?.();
      if (end !== undefined) {
        ends.push({ name: 'The router', call: end });
      }
    });
  }

  function endListeners(): void {
    const end = disconnect;
    disconnect = undefined;
    end?.();
  }

  return {
    run: queue.run,
    changed: queue.changed,
    report,
    callHost,
    tellEvent(callback) {
      if (hasStarted) {
        callHost(callback);
      } else if (!isDisposed()) {
        waitingEvents.push(callback);
      }
    },
    reportCallback,
    canCallHost,
    isStarted: () => disconnect !== undefined,
    busy(isWaitingForPerson) {
      const work = { isWaitingForPerson };
      openWork.add(work);
      return () => {
        if (openWork.delete(work)) {
          endIdleWaits();
        }
      };
    },
    subscribe(listener) {
      // An own object, because a host can give the same function two times.
      const entry = { call: listener };
      listeners.add(entry);
      return () => listeners.delete(entry);
    },
    disposed: aborter.signal,
    life: {
      start() {
        if (isDisposed()) {
          throw new Error(
            'This runtime was disposed, and start() cannot follow dispose(). The usual cause is a ' +
              'cleanup of a component that calls dispose(): React in strict mode runs each cleanup ' +
              'one time and then starts the component again. Call stop() in the cleanup.',
          );
        }
        // The check is a part of the task, because a `stop()` before it can still wait.
        queue.run(() => {
          if (disconnect !== undefined) {
            return;
          }
          hasStarted = true;
          connect();
          const events = waitingEvents;
          waitingEvents = [];
          events.forEach(callHost);
        });
      },
      stop: () => queue.run(endListeners),
      dispose() {
        if (isDisposed()) {
          return;
        }
        // First, so that no code of the host that runs below starts new work.
        aborter.abort();
        queue.close();
        setup.endForever?.();
        endListeners();
        forms().forEach((form) => form.close());
        listeners.clear();
        waitingIssues = [];
        waitingEvents = [];
        endIdleWaits();
      },
      async idle() {
        while (!isDisposed() && !isIdle()) {
          await new Promise<void>((resolve) => idleWaiters.push(resolve));
        }
      },
    },
  };
}

function isSameList(first: readonly unknown[], second: readonly unknown[]): boolean {
  return first.length === second.length && first.every((item, index) => item === second[index]);
}
