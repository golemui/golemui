import { describe, expect, it, vi } from 'vitest';
import { type AppRootParts, connectAppRoot } from './connect-app-root';
import {
  handWrittenRuntime,
  type HandWrittenRuntime,
  handWrittenSurface,
} from './hand-written-view.spec.utils';

// The specs run in Node. The function reads nothing of the element here.
const root = {} as HTMLElement;
const parts: AppRootParts = { showMessage: vi.fn() };

describe('connectAppRoot', () => {
  it('subscribes to the view before it starts the runtime', () => {
    const runtime = handWrittenRuntime();

    connectAppRoot(root, runtime, parts);

    expect(runtime.calls).toEqual(['subscribe', 'start']);
    expect(runtime.listenerCount()).toBe(1);
  });

  it('listens already when the start changes the view', () => {
    const listenerCounts: number[] = [];
    const runtime: HandWrittenRuntime = handWrittenRuntime({}, () => {
      listenerCounts.push(runtime.listenerCount());
      runtime.change({ surfaces: [handWrittenSurface()] });
    });

    connectAppRoot(root, runtime, parts);

    expect(listenerCounts).toEqual([1]);
    expect(runtime.calls).toEqual(['subscribe', 'start']);
  });

  it('ends the subscription and stops the runtime with the result', () => {
    const runtime = handWrittenRuntime();
    const end = connectAppRoot(root, runtime, parts);
    runtime.calls.length = 0;

    end();

    expect(runtime.calls).toEqual(['unsubscribe', 'stop']);
    expect(runtime.listenerCount()).toBe(0);
  });

  it('does nothing for a second call of the result', () => {
    const runtime = handWrittenRuntime();
    const end = connectAppRoot(root, runtime, parts);
    end();
    runtime.calls.length = 0;

    end();

    expect(runtime.calls).toEqual([]);
  });

  it('does not stop a later start with the result of an earlier one', () => {
    const runtime = handWrittenRuntime();
    const endFirst = connectAppRoot(root, runtime, parts);
    endFirst();
    connectAppRoot(root, runtime, parts);
    runtime.calls.length = 0;

    endFirst();

    expect(runtime.calls).toEqual([]);
    expect(runtime.listenerCount()).toBe(1);
  });

  it('stops the runtime when the last of two components ends', () => {
    const runtime = handWrittenRuntime();
    const endFirst = connectAppRoot(root, runtime, parts);
    const endSecond = connectAppRoot({} as HTMLElement, runtime, parts);

    endFirst();
    endFirst();
    expect(runtime.calls).not.toContain('stop');
    expect(runtime.listenerCount()).toBe(1);

    endSecond();
    expect(runtime.calls.filter((call) => call === 'stop')).toHaveLength(1);
    expect(runtime.listenerCount()).toBe(0);
  });

  it('gives an error of the start to the caller and leaves no listener', () => {
    const error = new Error('The runtime is disposed.');
    const runtime = handWrittenRuntime({}, () => {
      throw error;
    });

    let thrown: unknown;
    try {
      connectAppRoot(root, runtime, parts);
    } catch (caught) {
      thrown = caught;
    }

    expect(thrown).toBe(error);
    expect(runtime.calls).toEqual(['subscribe', 'start', 'unsubscribe']);
    expect(runtime.listenerCount()).toBe(0);
  });

  it('does not count a start that threw as a component', () => {
    let fails = true;
    const runtime = handWrittenRuntime({}, () => {
      if (fails) {
        throw new Error('The runtime is disposed.');
      }
    });
    expect(() => connectAppRoot(root, runtime, parts)).toThrow();
    fails = false;

    connectAppRoot(root, runtime, parts)();

    expect(runtime.calls.at(-1)).toBe('stop');
  });
});
