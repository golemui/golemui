// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSurfaceView } from '../runtime/app-runtime-view';
import { followDialogs } from './dialogs';
import { drawnApp, observersOfPage, startRulesOfBrowser } from './drawn-app.spec.utils';
import { handWrittenRuntime, handWrittenSurface } from './hand-written-view.spec.utils';

const page = handWrittenSurface([], { id: 'orders', key: 'orders:1' });
const giveBack = vi.fn((opener: HTMLElement) => opener.focus());
const dialogOf = (id: string, key = `${id}:1`): AppSurfaceView =>
  handWrittenSurface([], { id, key, kind: 'dialog' });

const PAGE = '<h1>Orders</h1><button id="edit">Edit</button><button id="delete">Delete</button>';

const button = (id: string) => document.querySelector(`#${id}`) as HTMLButtonElement;
const dialogs = () => [...document.querySelectorAll('dialog')];
const focused = () => document.activeElement;

async function followedApp(...open: AppSurfaceView[]) {
  const runtime = handWrittenRuntime({ surfaces: [page, ...open] });
  const app = drawnApp(runtime, ({ kind }) =>
    kind === 'page' ? PAGE : '<input class="in-dialog">',
  );
  await app.draw();
  const focusPage = vi.fn();
  const part = followDialogs(app.root, runtime.view, { focusPage, giveBack });
  runtime.view.subscribe(() => part.update());
  return {
    ...app,
    part,
    focusPage,
    /** Changes the view with no draw. */
    change: (...dialogsNow: AppSurfaceView[]) =>
      runtime.change({ surfaces: [page, ...dialogsNow] }),
    changePage: (next: AppSurfaceView) => runtime.change({ surfaces: [next], leaveQuestion: null }),
    ask: (question: { page: string } | null) => runtime.change({ leaveQuestion: question }),
  };
}

describe('followDialogs', () => {
  beforeEach(startRulesOfBrowser);
  beforeEach(() => {
    giveBack.mockClear();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('closes the native dialog while it is in the document, so the opener gets the focus', async () => {
    const app = await followedApp();
    button('edit').focus();
    app.change(dialogOf('rename'));
    await app.draw();
    const [dialog] = dialogs();
    expect(dialog.contains(focused())).toBe(true);

    app.change();

    expect(dialog.isConnected).toBe(true);
    expect(dialog.open).toBe(false);
    expect(focused()).toBe(button('edit'));
    expect(app.focusPage).not.toHaveBeenCalled();
  });

  it('does not close a dialog that is drawn again', async () => {
    const app = await followedApp();
    const dialog = dialogOf('rename');
    app.change(dialog);
    await app.draw();
    const [native] = dialogs();

    app.change({ ...dialog, key: 'rename:1:again' });

    expect(native.open).toBe(true);
  });

  it('gives the focus back to the first opener after the dialog was drawn again', async () => {
    const app = await followedApp();
    const dialog = dialogOf('rename');
    button('delete').focus();
    app.change(dialog);
    await app.draw();
    const again = { ...dialog, key: 'rename:1:again' };
    app.change(again);
    await app.draw();

    app.change();

    expect(focused()).toBe(button('delete'));
    expect(giveBack).toHaveBeenCalledExactlyOnceWith(button('delete'));
  });

  it('gives an opener back that cannot have the focus at the close', async () => {
    const app = await followedApp();
    button('edit').focus();
    app.change(dialogOf('rename'));
    await app.draw();
    button('edit').disabled = true;

    app.change();

    expect(giveBack).toHaveBeenCalledExactlyOnceWith(button('edit'));
    expect(app.focusPage).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not call the native close while the user works in the page around an iframe', async () => {
    const app = await followedApp();
    button('edit').focus();
    app.change(dialogOf('rename'));
    await app.draw();
    const close = vi.spyOn(HTMLDialogElement.prototype, 'close');
    vi.spyOn(window, 'parent', 'get').mockReturnValue({} as Window);
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);

    app.change();
    await app.draw();

    expect(close).not.toHaveBeenCalled();
    expect(giveBack).not.toHaveBeenCalled();
    expect(app.focusPage).not.toHaveBeenCalled();
    expect(dialogs()).toHaveLength(0);
  });

  it('closes only the old dialog when another opening of the same dialog replaces it', async () => {
    const app = await followedApp();
    button('edit').focus();
    app.change(dialogOf('rename'));
    await app.draw();
    const [first] = dialogs();

    app.change(dialogOf('rename', 'rename:2'));
    expect(first.open).toBe(false);
    await app.draw();

    expect(dialogs()).toHaveLength(1);
    expect(dialogs()[0]).not.toBe(first);
    expect(dialogs()[0].open).toBe(true);
    app.change();
    expect(focused()).toBe(button('edit'));
  });

  it('closes the question about unsaved changes', async () => {
    const app = await followedApp();
    button('edit').focus();
    app.ask({ page: 'orders' });
    await app.draw();
    expect(dialogs()[0].open).toBe(true);

    app.ask(null);

    expect(dialogs()[0].open).toBe(false);
    expect(focused()).toBe(button('edit'));
  });

  it('closes the question when another page opens in the same change', async () => {
    const app = await followedApp();
    app.ask({ page: 'orders' });
    await app.draw();

    app.changePage(handWrittenSurface([], { id: 'invoices', key: 'invoices:2' }));

    expect(dialogs()[0].open).toBe(false);
  });

  it('gives the dialog that is open on top', async () => {
    const app = await followedApp();
    expect(app.part.topDialog()).toBeUndefined();

    app.change(dialogOf('rename'));
    expect(app.part.topDialog()).toBeUndefined();
    await app.draw();
    const [rename] = dialogs();
    expect(app.part.topDialog()).toBe(rename);

    app.ask({ page: 'orders' });
    await app.draw();
    expect(app.part.topDialog()).toBe(dialogs()[1]);

    app.ask(null);
    expect(app.part.topDialog()).toBe(rename);
  });

  it('ignores a dialog of an own widget', async () => {
    const app = await followedApp();
    app.root.insertAdjacentHTML('beforeend', '<dialog open aria-labelledby="mine"></dialog>');

    app.change(dialogOf('rename'));
    app.change();

    expect(dialogs()[0].open).toBe(true);
    expect(app.part.topDialog()).toBeUndefined();
  });

  describe('when the opener is gone', () => {
    async function openedBy(id: string) {
      const app = await followedApp();
      button(id).focus();
      app.change(dialogOf('confirm'));
      await app.draw();
      return app;
    }

    it('gives the focus to the page when the opener left before the close', async () => {
      const app = await openedBy('delete');
      button('delete').remove();

      app.change();

      expect(app.focusPage).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('gives the focus to the page when the opener leaves in the first five seconds', async () => {
      const app = await openedBy('delete');
      app.change();
      await app.draw();
      vi.advanceTimersByTime(4_999);
      expect(app.focusPage).not.toHaveBeenCalled();

      button('delete').remove();
      await observersOfPage();

      expect(app.focusPage).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('gives the focus to the page when the button of a menu leaves that had it after the close', async () => {
      const app = await openedBy('delete');
      const { close } = HTMLDialogElement.prototype;
      vi.spyOn(HTMLDialogElement.prototype, 'close').mockImplementation(function (
        this: HTMLDialogElement,
      ) {
        close.call(this);
        // The opener was an item of a menu, and the menu is closed now.
        button('edit').focus();
      });
      app.change();
      expect(focused()).toBe(button('edit'));

      button('edit').remove();
      await observersOfPage();

      expect(app.focusPage).toHaveBeenCalledOnce();
    });

    it('does not follow the opener after five seconds', async () => {
      const app = await openedBy('delete');
      app.change();
      vi.advanceTimersByTime(5_000);

      button('delete').remove();
      await observersOfPage();

      expect(app.focusPage).not.toHaveBeenCalled();
    });

    it('moves no focus when the user moved it after the close', async () => {
      const app = await openedBy('delete');
      app.change();

      button('edit').focus();
      button('delete').remove();
      await observersOfPage();
      button('edit').blur();
      app.root.append('text');
      await observersOfPage();

      expect(app.focusPage).not.toHaveBeenCalled();
    });

    it('also follows the opener after the user closed the dialog', async () => {
      const app = await openedBy('delete');
      dialogs()[0].close();
      expect(focused()).toBe(button('delete'));
      app.change();

      button('delete').remove();
      await observersOfPage();

      expect(app.focusPage).toHaveBeenCalledOnce();
    });

    it('moves no focus when the opener is outside the component', async () => {
      const app = await followedApp();
      const menu = document.createElement('button');
      document.body.append(menu);
      menu.focus();
      app.change(dialogOf('confirm'));
      await app.draw();
      menu.remove();

      app.change();
      await app.draw();

      expect(app.focusPage).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('moves no focus when no element had it before the dialog', async () => {
      const app = await followedApp();
      app.change(dialogOf('confirm'));
      await app.draw();

      app.change();
      await app.draw();

      expect(app.focusPage).not.toHaveBeenCalled();
    });
  });

  it('closes no dialog at the end and leaves no timer', async () => {
    const app = await followedApp();
    button('edit').focus();
    app.change(dialogOf('rename'));
    await app.draw();
    app.change();
    expect(vi.getTimerCount()).toBe(1);
    app.change(dialogOf('about'));
    await app.draw();

    app.part.end();

    expect(app.part.topDialog()?.open).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not follow the opener after the end', async () => {
    const app = await followedApp();
    button('delete').focus();
    app.change(dialogOf('confirm'));
    await app.draw();
    app.change();
    expect(vi.getTimerCount()).toBe(1);

    app.part.end();
    button('delete').remove();
    await observersOfPage();

    expect(vi.getTimerCount()).toBe(0);
    expect(app.focusPage).not.toHaveBeenCalled();
  });

  it('closes a dialog that was open already at the start, and gives the focus to the page', async () => {
    const app = await followedApp(dialogOf('rename'));
    const [dialog] = dialogs();
    dialog.querySelector('input')?.focus();

    app.change();

    expect(dialog.open).toBe(false);
    expect(focused()).toBe(document.body);
    expect(app.focusPage).toHaveBeenCalledOnce();
    expect(giveBack).not.toHaveBeenCalled();
  });
});
