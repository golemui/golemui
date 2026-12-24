/** A function that waits for a call. */
export type Listener<Call extends (...values: never[]) => unknown> = {
  readonly call: Call;
  /** `false` after its end. A function can end another one while both get a call. */
  isActive(): boolean;
};

/** Functions that wait for a call. Each one can end its own wait. */
export type Listeners<Call extends (...values: never[]) => unknown> = {
  /** Adds a function. The same function two times gives two calls. The result ends one of them. */
  add(call: Call): () => void;
  /** Gives the functions that wait now. The first one waits for the longest time. */
  all(): readonly Listener<Call>[];
  isEmpty(): boolean;
};

/**
 * Creates a list of functions that wait for a call.
 *
 * @param onChange - Runs after each added and each ended function.
 * @returns The list. It has no function.
 */
export function createListeners<Call extends (...values: never[]) => unknown>(
  onChange: () => void = () => undefined,
): Listeners<Call> {
  const listeners = new Set<Listener<Call>>();
  return {
    add(call) {
      // An own object for each one, because a caller can add the same function two times.
      const listener: Listener<Call> = { call, isActive: () => listeners.has(listener) };
      listeners.add(listener);
      onChange();
      return () => {
        if (listeners.delete(listener)) {
          onChange();
        }
      };
    },
    all: () => [...listeners],
    isEmpty: () => listeners.size === 0,
  };
}

/**
 * Calls each function that waits, also after one that throws. The host and the app listen to one
 * router, and a fault of the host must not stop the app from following the address.
 *
 * @param listeners - The functions. The cause of a fault goes to the console.
 */
export function callEach(listeners: Listeners<() => void>): void {
  for (const listener of listeners.all()) {
    if (listener.isActive()) {
      try {
        listener.call();
      } catch (cause) {
        console.error(cause);
      }
    }
  }
}
