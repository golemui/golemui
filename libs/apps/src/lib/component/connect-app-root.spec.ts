// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppMessage, AppSurfaceView } from '../runtime/app-runtime-view';
import { type AppRootParts, connectAppRoot } from './connect-app-root';
import { drawnApp, startRulesOfBrowser } from './drawn-app.spec.utils';
import {
  handWrittenRuntime,
  type HandWrittenRuntime,
  handWrittenSurface,
} from './hand-written-view.spec.utils';

const showMessage = vi.fn<AppRootParts['showMessage']>((_root, _message, take) => {
  take();
});
const parts: AppRootParts = { showMessage };
let root: HTMLElement;

beforeEach(() => {
  showMessage.mockClear();
  root = document.createElement('div');
  document.body.append(root);
});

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
    const endSecond = connectAppRoot(document.createElement('div'), runtime, parts);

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

describe('the parts of connectAppRoot', () => {
  beforeEach(startRulesOfBrowser);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    document.title = 'Shop';
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const input = { kind: 'input', type: 'textinput', uid: 'name', path: 'name' };
  const message: AppMessage = { id: '1', level: 'success', text: 'Saved' };
  const pageOf = (id: string, values: Partial<AppSurfaceView> = {}) =>
    handWrittenSurface([input], { id, key: id, ...values });

  const ends: (() => void)[] = [];
  /** Ends at the latest after the spec, because the apps of one document share its title. */
  const connect = (runtime: HandWrittenRuntime) => {
    const end = connectAppRoot(root, runtime, parts);
    ends.push(end);
    return end;
  };
  afterEach(() => ends.splice(0).forEach((end) => end()));

  const regions = () => root.querySelectorAll('[role="status"]');
  const focused = () => document.activeElement;
  /** The body has the texts of all elements, so it counts as no element. */
  const focusedText = () => (focused() === document.body ? undefined : focused()?.textContent);
  const click = (element: Element | null) => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    element?.dispatchEvent(event);
    return event;
  };

  async function connectedApp(onStart?: (runtime: HandWrittenRuntime) => void) {
    const runtime: HandWrittenRuntime = handWrittenRuntime(
      { surfaces: [pageOf('orders')], addresses: ['/invoices'] },
      () => onStart?.(runtime),
    );
    const app = drawnApp(
      runtime,
      ({ id }) => `<h1>${id}</h1><a href="/invoices">Invoices</a><button>Edit</button>`,
    );
    root = app.root;
    await app.draw();
    const end = connect(runtime);
    const draw = async () => {
      await app.draw();
      // The focus part looks at the page in the next task.
      vi.advanceTimersByTime(0);
    };
    return { ...app, draw, runtime, end };
  }

  it('follows the title, the messages, the links and the changes of an agent', async () => {
    const { runtime, end } = await connectedApp();

    runtime.change({ documentTitle: 'Orders', messages: [message] });
    expect(document.title).toBe('Orders');
    expect(showMessage.mock.calls).toEqual([[root, message, expect.any(Function)]]);
    expect(runtime.view.messages()).toEqual([]);
    expect(click(root.querySelector('a')).defaultPrevented).toBe(true);
    runtime.view.surfaces()[0].store.dispatch({
      type: 'REPLACE_DEFINITION',
      payload: { formDef: { form: [{ ...input, label: 'Name' }] } },
    });
    vi.advanceTimersByTime(1_000);
    expect(regions()[0].textContent).toBe('The page has changed.');

    end();
    expect(document.title).toBe('Shop');
    expect(regions()).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    runtime.change({ documentTitle: 'Invoices', messages: [{ ...message, id: '2' }] });
    expect(document.title).toBe('Shop');
    expect(showMessage).toHaveBeenCalledOnce();
    expect(click(root.querySelector('a')).defaultPrevented).toBe(false);
  });

  it('shows what the start changed: the title and the messages', async () => {
    await connectedApp((runtime) =>
      runtime.change({ documentTitle: 'Orders', messages: [message] }),
    );

    expect(document.title).toBe('Orders');
    expect(showMessage).toHaveBeenCalledOnce();
  });

  it('gives the focus to the heading after a navigation and not after the start', async () => {
    const { runtime, draw } = await connectedApp((starting) =>
      starting.change({ surfaces: [pageOf('customers', { focusHeading: true })] }),
    );
    await draw();
    expect(focused()).toBe(document.body);

    runtime.change({ surfaces: [pageOf('invoices', { focusHeading: true })] });
    await draw();

    expect(focusedText()).toBe('invoices');
  });

  it('gives the focus to the heading when the opener of a dialog is gone', async () => {
    const { runtime, draw } = await connectedApp();
    const [page] = runtime.view.surfaces();
    root.querySelector('button')?.focus();
    runtime.change({ surfaces: [page, pageOf('confirm', { kind: 'dialog' })] });
    await draw();
    root.querySelector('button')?.remove();

    runtime.change({ surfaces: [page] });

    expect(focusedText()).toBe('orders');
  });

  it('gives the focus to the new page when a dialog opens it', async () => {
    const { runtime, draw } = await connectedApp();
    const [page] = runtime.view.surfaces();
    root.querySelector('button')?.focus();
    runtime.change({ surfaces: [page, pageOf('confirm', { kind: 'dialog' })] });
    await draw();
    expect(root.querySelector('dialog')?.contains(focused())).toBe(true);

    runtime.change({ surfaces: [pageOf('invoices', { focusHeading: true })] });
    await draw();

    expect(focusedText()).toBe('invoices');
  });

  it('puts the live region into the open dialog, and back before the dialog leaves', async () => {
    const { runtime, draw } = await connectedApp();
    const [page] = runtime.view.surfaces();
    const dialog = pageOf('confirm', { kind: 'dialog' });
    runtime.change({ surfaces: [page, dialog] });
    await draw();

    runtime.change({ documentTitle: 'Orders' });
    expect(regions()[0].parentElement).toBe(root.querySelector('dialog'));

    runtime.change({ surfaces: [page] });
    expect(regions()[0].parentElement).toBe(root);
  });

  it('has one live region and the title of before after a second start', async () => {
    const { runtime, end } = await connectedApp();
    runtime.change({ documentTitle: 'Orders' });

    end();
    const endSecond = connect(runtime);

    expect(regions()).toHaveLength(1);
    expect(document.title).toBe('Orders');
    endSecond();
    expect(regions()).toHaveLength(0);
    expect(document.title).toBe('Shop');
  });

  it('leaves nothing when the start throws', () => {
    const runtime: HandWrittenRuntime = handWrittenRuntime({ surfaces: [pageOf('orders')] }, () => {
      runtime.change({ documentTitle: 'Orders' });
      throw new Error('The runtime is disposed.');
    });

    expect(() => connectAppRoot(root, runtime, parts)).toThrow('The runtime is disposed.');

    expect(document.title).toBe('Shop');
    expect(root.childElementCount).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('updates no part after a listener of the host removed the component during an update', async () => {
    const { runtime, draw, end } = await connectedApp();
    const [page] = runtime.view.surfaces();
    root.querySelector('button')?.focus();
    runtime.change({ surfaces: [page, pageOf('confirm', { kind: 'dialog' })] });
    await draw();
    // The close of the dialog gives the focus back, and the host listens to it.
    root.addEventListener('focusin', () => {
      root.remove();
      end();
    });

    runtime.change({ surfaces: [page], documentTitle: 'Orders', messages: [message] });

    expect(document.title).toBe('Shop');
    expect(showMessage).not.toHaveBeenCalled();
    expect(root.querySelectorAll('[role="status"]')).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('gives a message to the next component when this one ends before it can show', async () => {
    showMessage.mockImplementationOnce(() => undefined);
    const { runtime, end } = await connectedApp();
    runtime.change({ messages: [message] });
    const [, , takeOfOld] = showMessage.mock.calls[0];

    end();
    expect(takeOfOld()).toBe(false);
    connect(runtime);

    expect(showMessage).toHaveBeenCalledTimes(2);
    expect(runtime.view.messages()).toEqual([]);
  });

  it('takes no message for a component that a callback removed during the start', async () => {
    const { runtime, end } = await connectedApp((starting) => {
      root.remove();
      starting.change({ documentTitle: 'Orders', messages: [message] });
    });

    expect(showMessage).not.toHaveBeenCalled();
    expect(runtime.view.messages()).toEqual([message]);
    expect(document.title).toBe('Shop');
    end();
    expect(runtime.calls.at(-1)).toBe('stop');
  });
});
