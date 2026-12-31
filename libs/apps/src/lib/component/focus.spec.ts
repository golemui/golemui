// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppHealth, AppSurfaceView } from '../runtime/app-runtime-view';
import { drawnApp, observersOfPage, startRulesOfBrowser } from './drawn-app.spec.utils';
import { type FocusPart, followFocus } from './focus';
import { handWrittenRuntime, handWrittenSurface } from './hand-written-view.spec.utils';

const HEADING = '<h1>Orders</h1>';
const INPUTS = '<input id="first" value="Ada"><input id="second" value="Grace Hopper">';

const offline: AppHealth = { status: 'errored', message: 'Offline' };
const libraryError: AppHealth = { status: 'errored', message: 'Token 42', code: 20 };

/** The content of a page or dialog stands in its id, so that each spec shows it. */
const surfaceWith = (html: string, values: Partial<AppSurfaceView> = {}) =>
  handWrittenSurface([], { id: html, key: html, ...values });

const dialogWith = (html: string) => surfaceWith(html, { kind: 'dialog', key: `dialog ${html}` });

const element = (selector: string) => document.querySelector<HTMLElement>(selector);
const input = (id: string) => document.querySelector(`#${id}`) as HTMLInputElement;
const focused = () => document.activeElement;
/** The body has the texts of all elements, so it counts as no element. */
const focusedText = () => (focused() === document.body ? undefined : focused()?.textContent);
const wait = async (time: number) => {
  await observersOfPage();
  vi.advanceTimersByTime(time);
  await observersOfPage();
};

/** Shows a page, and follows the focus after it, as the component does it after its start. */
async function followedApp(page: AppSurfaceView, parent: ParentNode = document.body) {
  const runtime = handWrittenRuntime({ surfaces: [page] });
  const app = drawnApp(runtime, ({ id }) => id);
  parent.append(app.root);
  await app.draw();
  const part: FocusPart = followFocus(app.root, runtime.view);
  runtime.view.subscribe(() => part.update());
  /** Draws, and lets the part look at the page in the next task. */
  const draw = async () => {
    await app.draw();
    await wait(0);
  };
  await wait(0);
  return {
    ...app,
    draw,
    part,
    runtime,
    /** Changes the view with no draw. */
    change: (...surfaces: AppSurfaceView[]) => runtime.change({ surfaces }),
    async show(...surfaces: AppSurfaceView[]) {
      runtime.change({ surfaces });
      await draw();
    },
  };
}

const shadowHost = () => {
  const host = document.createElement('div');
  document.body.append(host);
  return { host, shadowRoot: host.attachShadow({ mode: 'open' }) };
};

const outsideInput = () => {
  const chat = document.createElement('input');
  chat.id = 'chat';
  document.body.append(chat);
  return chat;
};

describe('followFocus', () => {
  beforeEach(startRulesOfBrowser);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('after a navigation', () => {
    const orders = (html = HEADING, values: Partial<AppSurfaceView> = {}) =>
      surfaceWith(html, { focusHeading: true, ...values });

    it('gives the focus to the first heading of the new page', async () => {
      const app = await followedApp(surfaceWith(`<h1>Start</h1>${INPUTS}`));
      input('first').focus();

      await app.show(orders('<p>Text</p><h2 id="a">Orders</h2><h1>All</h1>'));

      expect(focused()).toBe(element('#a'));
      expect(focused()?.getAttribute('tabindex')).toBe('-1');
    });

    it('does it also when no element had the focus', async () => {
      const app = await followedApp(surfaceWith('<h1>Start</h1>'));

      await app.show(orders());

      expect(focusedText()).toBe('Orders');
    });

    it('keeps the tabindex that a heading has', async () => {
      const app = await followedApp(surfaceWith(''));

      await app.show(orders('<h1 tabindex="0">Orders</h1>'));

      expect(focused()?.getAttribute('tabindex')).toBe('0');
    });

    it('skips a heading that is hidden', async () => {
      const app = await followedApp(surfaceWith(''));

      await app.show(orders('<div hidden><h1>Menu</h1></div><h2>Orders</h2>'));

      expect(focusedText()).toBe('Orders');
    });

    it('does not move the focus for the page that is open at the start', async () => {
      const page = orders();
      const app = await followedApp(page);

      await app.show({ ...page, title: 'Orders' });
      await wait(5_000);

      expect(focused()).toBe(document.body);
    });

    it('waits for a page and a heading that come later', async () => {
      const app = await followedApp(surfaceWith(INPUTS));
      input('first').focus();

      app.change(orders('<p>Loading</p>'));
      await wait(3_000);
      expect(focused()).toBe(input('first'));

      await app.draw();
      await wait(900);
      expect(focused()).toBe(document.body);

      element('p')?.insertAdjacentHTML('afterend', HEADING);
      await observersOfPage();
      await wait(0);
      expect(focusedText()).toBe('Orders');
    });

    it('takes the first heading also when a later one is drawn before it', async () => {
      const app = await followedApp(surfaceWith(''));
      app.change(orders('<div id="grid"></div><h2>Address</h2>'));
      app.root.innerHTML = '';
      const drawn = app.draw();

      element('#grid')?.insertAdjacentHTML('beforeend', HEADING);
      await drawn;

      expect(focusedText()).toBe('Orders');
    });

    it('waits one second for the text of a heading', async () => {
      const app = await followedApp(surfaceWith(''));
      await app.show(orders('<h1 id="name"></h1><h2>Address</h2>'));
      expect(focused()).toBe(document.body);

      (element('#name') as HTMLElement).textContent = 'Grace Hopper';
      await wait(0);
      expect(focusedText()).toBe('Grace Hopper');

      await app.show(orders('<h1 id="empty"></h1>', { key: 'empty' }));
      await wait(1_000);
      expect(focused()).toBe(element('#empty'));
    });

    it('gives the focus to the heading that takes the place of the first one', async () => {
      const app = await followedApp(surfaceWith(''));
      await app.show(orders('<h1>Loading</h1>'));
      expect(focusedText()).toBe('Loading');
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');

      element('h1')?.replaceWith(document.createElement('p'));
      await wait(100);
      expect(focused()).toBe(document.body);
      element('p')?.insertAdjacentHTML('beforebegin', '<h2>Grace Hopper</h2>');
      await wait(0);

      expect(focusedText()).toBe('Grace Hopper');
      expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
    });

    it('does not give it to another heading after the user left the first one', async () => {
      const app = await followedApp(surfaceWith(''));
      await app.show(orders(`<h1>Loading</h1>${INPUTS}`));
      input('first').focus();
      element('h1')?.replaceWith(document.createElement('h2'));
      input('first').remove();
      await wait(5_000);
      expect(focused()).toBe(document.body);

      await app.show(orders('<h1>Invoices</h1>', { key: 'invoices' }));
      element('h1')?.blur();
      app.root.append('text');
      await wait(0);
      element('h1')?.replaceWith(document.createElement('h2'));
      await wait(5_000);
      expect(focused()).toBe(document.body);
    });

    it('waits for the end of a dialog that opens directly after the navigation', async () => {
      const app = await followedApp(surfaceWith(''));
      const page = orders('<p>Loading</p>');
      await app.show(page, dialogWith(INPUTS));
      expect(focused()).toBe(input('first'));
      element('p')?.replaceWith(document.createElement('h1'));
      (element('h1') as HTMLElement).textContent = 'Orders';
      await wait(20_000);
      expect(focused()).toBe(input('first'));

      element('dialog')?.remove();
      await app.show(page);

      expect(focusedText()).toBe('Orders');
    });

    it('has the full time again when the page is drawn again before the heading is there', async () => {
      const app = await followedApp(surfaceWith(''));
      const page = orders();
      app.change(page);
      await wait(4_000);
      app.change({ ...page, key: 'again' });
      await wait(4_000);

      await app.draw();

      expect(focusedText()).toBe('Orders');
    });

    it('gives the focus to the page after one second with no heading', async () => {
      const app = await followedApp(surfaceWith(''));
      const page = orders('<p>Text</p>', { title: 'Orders' });
      await app.show(page);

      await wait(999);
      expect(focused()).toBe(document.body);

      await wait(1);
      expect(focused()).toBe(element('.gui-app-surface'));
      expect(focused()?.getAttribute('aria-label')).toBe('Orders');
      expect(focused()?.getAttribute('role')).toBe('group');

      await app.show({ ...page, title: 'Orders of Ada' });
      expect(focused()?.getAttribute('aria-label')).toBe('Orders of Ada');
    });

    it('gives a page with no title no name and no role', async () => {
      const app = await followedApp(surfaceWith(''));
      await app.show(orders('<p>Text</p>'));

      await wait(1_000);

      expect(focused()).toBe(element('.gui-app-surface'));
      expect(focused()?.hasAttribute('aria-label')).toBe(false);
      expect(focused()?.hasAttribute('role')).toBe(false);
    });

    it('does not take the focus from an element outside the component', async () => {
      const app = await followedApp(surfaceWith(''));
      const chat = outsideInput();
      chat.focus();

      await app.show(orders());
      await wait(5_000);
      expect(focused()).toBe(chat);

      chat.blur();
      app.root.append('text');
      await wait(5_000);
      expect(focused()).toBe(document.body);
    });

    it('does not take the focus when the element outside leaves before the new page is there', async () => {
      const app = await followedApp(surfaceWith(''));
      const chat = outsideInput();
      chat.focus();

      app.change(orders());
      chat.remove();
      await app.draw();
      await wait(5_000);

      expect(focused()).toBe(document.body);
    });

    it('stops when the user goes to an element outside and leaves it before the page is there', async () => {
      const app = await followedApp(surfaceWith(INPUTS));
      const chat = outsideInput();
      input('first').focus();
      app.change(orders());

      chat.focus();
      chat.blur();
      await app.draw();
      await wait(5_000);

      expect(focused()).toBe(document.body);
      expect(vi.getTimerCount()).toBe(0);
    });

    it.each(['outside the component', 'in the new page'])(
      'stops when the user moves the focus to an element %s',
      async (place) => {
        const app = await followedApp(surfaceWith(''));
        const chat = outsideInput();
        await app.show(orders('<input id="search">'));
        const chosen = place === 'in the new page' ? input('search') : chat;

        chosen.focus();
        element('#search')?.insertAdjacentHTML('beforebegin', HEADING);
        await observersOfPage();
        await wait(5_000);

        expect(focused()).toBe(chosen);
      },
    );

    it('stops when the user leaves the app inside a shadow root that has both', async () => {
      const { shadowRoot } = shadowHost();
      const app = await followedApp(surfaceWith(INPUTS), shadowRoot);
      const chat = document.createElement('input');
      shadowRoot.append(chat);
      app.root.querySelector<HTMLElement>('#first')?.focus();
      app.change(orders('<p>Text</p>'));

      // The document gets no event for a move inside one shadow root.
      chat.focus();
      chat.remove();
      await app.draw();
      app.root.querySelector('p')?.insertAdjacentHTML('afterend', HEADING);
      await wait(5_000);

      expect(focused()).toBe(document.body);
    });

    it('waits only for the last page after two navigations', async () => {
      const app = await followedApp(surfaceWith(''));
      app.change(orders());
      app.change(orders('<h1>Invoices</h1>'));

      await app.draw();

      expect(focusedText()).toBe('Invoices');
    });

    it('stops after five seconds', async () => {
      const app = await followedApp(surfaceWith(''));
      app.change(orders());

      await wait(5_000);
      await app.draw();

      expect(focused()).toBe(document.body);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('does not move the focus again when the page changes later', async () => {
      const app = await followedApp(surfaceWith(''));
      const page = orders(HEADING + INPUTS);
      await app.show(page);
      input('first').focus();
      input('first').blur();

      await app.show({ ...page, title: 'Orders' });
      await wait(5_000);

      expect(focused()).toBe(document.body);
    });
  });

  describe('when a page or dialog is drawn again', () => {
    const page = surfaceWith(INPUTS);
    const again = { ...page, key: `${page.key}:again` };

    it('gives the focus and the caret back to the same input', async () => {
      const app = await followedApp(page);
      const before = input('second');
      before.focus();
      before.setSelectionRange(2, 5, 'backward');

      await app.show(again);

      expect(focused()).toBe(input('second'));
      expect(focused()).not.toBe(before);
      const { selectionStart, selectionEnd, selectionDirection } = input('second');
      expect([selectionStart, selectionEnd, selectionDirection]).toEqual([2, 5, 'backward']);
    });

    it('waits for an input that comes later, and until it is not disabled', async () => {
      const late = surfaceWith('<input id="first">');
      const app = await followedApp(late);
      input('first').focus();
      app.change({ ...late, key: 'again' });
      await app.draw();
      expect(focused()).toBe(input('first'));

      // The code of the input is not there when the framework draws.
      app.change({ ...late, key: 'third' });
      app.root.innerHTML = '<div class="gui-app-surface" data-kind="page"></div>';
      await wait(1_000);
      expect(focused()).toBe(document.body);
      const surface = app.root.firstElementChild as HTMLElement;
      surface.innerHTML = '<input id="first" disabled>';
      await observersOfPage();
      expect(focused()).toBe(document.body);
      input('first').disabled = false;
      await observersOfPage();

      expect(focused()).toBe(input('first'));
    });

    it('finds an element with no id by its place below its parent', async () => {
      const parts = '<div id="date"><p><span tabindex="0">1</span><span tabindex="0">2</span></p>';
      const dates = surfaceWith(parts);
      const app = await followedApp(dates);
      element('#date span:last-child')?.focus();

      await app.show({ ...dates, key: 'again' });

      expect(focusedText()).toBe('2');
    });

    it('finds an element with no id and no parent with an id', async () => {
      const buttons = surfaceWith('<p><button>1</button><button>2</button></p>');
      const app = await followedApp(buttons);
      element('button:last-child')?.focus();

      await app.show({ ...buttons, key: 'again' });

      expect(focusedText()).toBe('2');
    });

    it('gives the focus back to the heading that has it after a navigation', async () => {
      const app = await followedApp(surfaceWith(''));
      const orders = surfaceWith('<h1 id="title">Orders</h1>', { focusHeading: true });
      await app.show(orders);
      const before = focused();
      expect(before).toBe(element('#title'));

      await app.show({ ...orders, key: 'again' });

      expect(focused()).toBe(element('#title'));
      expect(focused()).not.toBe(before);
    });

    it('gives the focus and the name back to a page with no heading', async () => {
      const app = await followedApp(surfaceWith(''));
      const orders = surfaceWith('<p>Text</p>', { focusHeading: true, title: 'Orders' });
      await app.show(orders);
      await wait(1_000);

      await app.show({ ...orders, key: 'again' });
      expect(focused()).toBe(element('.gui-app-surface'));
      expect(focused()?.getAttribute('aria-label')).toBe('Orders');

      await app.show({ ...orders, key: 'again', title: 'Orders of Ada' });
      expect(focused()?.getAttribute('aria-label')).toBe('Orders of Ada');
    });

    it('moves no focus when the user had it at another place', async () => {
      const app = await followedApp(page);
      const chat = outsideInput();
      chat.focus();

      await app.show(again);
      expect(focused()).toBe(chat);

      chat.blur();
      app.root.append('text');
      await wait(5_000);
      expect(focused()).toBe(document.body);
    });

    it('stops when the user moves the focus before the input is there', async () => {
      const app = await followedApp(page);
      input('second').focus();
      app.change(again);
      const chat = outsideInput();

      chat.focus();
      chat.blur();
      await app.draw();
      await wait(5_000);

      expect(focused()).toBe(document.body);
    });

    it('gives the focus back inside a dialog that opens again', async () => {
      const dialog = surfaceWith(INPUTS, { id: INPUTS, kind: 'dialog', key: 'dialog' });
      const start = surfaceWith('<button>Edit</button>');
      const app = await followedApp(start);
      element('button')?.focus();
      await app.show(start, dialog);
      input('second').focus();

      await app.show(start, { ...dialog, key: 'dialog:again' });

      expect(element('dialog')?.hasAttribute('open')).toBe(true);
      expect(focused()).toBe(input('second'));
    });

    it('waits for a dialog that opens some time after its draw', async () => {
      const dialog = surfaceWith(INPUTS, { id: INPUTS, kind: 'dialog', key: 'dialog' });
      const start = surfaceWith('<button>Edit</button>');
      const app = await followedApp(start);
      await app.show(start, dialog);
      input('second').focus();

      const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockReturnValue();
      await app.show(start, { ...dialog, key: 'dialog:again' });
      showModal.mockRestore();
      expect(focused()).toBe(document.body);
      document.querySelector('dialog')?.showModal();
      await observersOfPage();

      expect(focused()).toBe(input('second'));
    });

    it('stops after five seconds', async () => {
      const app = await followedApp(page);
      input('second').focus();
      app.change(again);

      await wait(5_000);
      await app.draw();

      expect(focused()).toBe(document.body);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  describe('after an error of the page', () => {
    const page = surfaceWith(INPUTS);

    it.each([offline, libraryError])(
      'gives the focus and the caret back when the error ends: %j',
      async (health) => {
        const app = await followedApp(page);
        input('second').focus();
        input('second').setSelectionRange(3, 3);

        await app.show({ ...page, health });
        expect(focused()).toBe(document.body);
        // An error of the host has no end time.
        await wait(60_000);
        input('second').setSelectionRange(0, 0);
        await app.show(page);

        expect(focused()).toBe(input('second'));
        expect(input('second').selectionStart).toBe(3);
        // jsdom has a timer for its event `select`.
        await wait(0);
        expect(vi.getTimerCount()).toBe(0);
      },
    );

    it('gives it back after an error that follows a page that is drawn again', async () => {
      const app = await followedApp(page);
      input('second').focus();
      app.change({ ...page, key: 'again' });

      await app.show({ ...page, key: 'again', health: libraryError });
      await wait(60_000);
      expect(focused()).toBe(document.body);
      await app.show({ ...page, key: 'again' });

      expect(focused()).toBe(input('second'));
    });

    it('gives it back when the user used a button of the error view', async () => {
      const app = await followedApp(page);
      input('second').focus();
      await app.show({ ...page, health: offline });
      const retry = document.createElement('button');
      app.root.prepend(retry);
      retry.focus();

      retry.remove();
      await app.show(page);

      expect(focused()).toBe(input('second'));
    });

    it('moves no focus when the user worked outside the component in the meantime', async () => {
      const app = await followedApp(page);
      const chat = outsideInput();
      input('second').focus();
      await app.show({ ...page, health: offline });

      chat.focus();
      chat.blur();
      await app.show(page);
      await wait(5_000);

      expect(focused()).toBe(document.body);
    });

    it('moves no focus when the user has it at another place of the component', async () => {
      const app = await followedApp(page);
      input('second').focus();
      await app.show({ ...page, health: offline });
      const toast = document.createElement('button');
      app.root.append(toast);
      toast.focus();

      await app.show(page);
      await wait(5_000);

      expect(focused()).toBe(toast);
    });

    it('gives the focus back to an input inside the shadow root of an own widget', async () => {
      const widgets = surfaceWith('<div id="widget"></div>');
      const app = await followedApp(widgets);
      const shadow = element('#widget')?.attachShadow({ mode: 'open' });
      const own = document.createElement('input');
      own.value = 'Grace Hopper';
      shadow?.append(document.createElement('input'), own);
      own.focus();
      own.setSelectionRange(3, 3);
      await app.show({ ...widgets, health: offline });
      // The rules of the browser in these specs do not reach a shadow root.
      own.blur();
      own.setSelectionRange(0, 0);

      await app.show(widgets);

      expect(shadow?.activeElement).toBe(own);
      expect(own.selectionStart).toBe(3);
    });

    it('forgets the input when another page opens', async () => {
      const app = await followedApp(page);
      input('second').focus();
      await app.show({ ...page, health: offline });

      await app.show(surfaceWith(`${HEADING}<input id="second">`, { focusHeading: true }));

      expect(focusedText()).toBe('Orders');
    });
  });

  describe('focusPage', () => {
    it('gives the focus to the heading and does not scroll', async () => {
      const app = await followedApp(surfaceWith(HEADING));
      const focus = vi.spyOn(HTMLElement.prototype, 'focus');

      app.part.focusPage();

      expect(focusedText()).toBe('Orders');
      expect(focus).toHaveBeenLastCalledWith({
        preventScroll: true,
      });
    });

    it('gives the focus to a page with no heading, with its title as the name', async () => {
      const app = await followedApp(surfaceWith('<p>Text</p>', { title: 'Orders' }));

      app.part.focusPage();

      expect(focused()).toBe(element('.gui-app-surface'));
      expect(focused()?.getAttribute('aria-label')).toBe('Orders');
    });

    it('does nothing while an input waits for the focus', async () => {
      const page = surfaceWith(HEADING + INPUTS);
      const app = await followedApp(page);
      input('second').focus();
      app.change({ ...page, key: 'again' });
      input('second').blur();

      app.part.focusPage();
      expect(focused()).toBe(document.body);
      await app.draw();

      expect(focused()).toBe(input('second'));
    });

    it('forgets an input of a dialog that is not open any more', async () => {
      const page = surfaceWith(HEADING);
      const dialog = dialogWith(INPUTS);
      const app = await followedApp(page);
      await app.show(page, dialog);
      input('second').focus();
      await app.show(page, { ...dialog, health: libraryError });
      input('second').blur();

      // The part for the dialogs calls it before this part gets the change.
      app.runtime.view.surfaces = () => [page];
      app.part.focusPage();

      expect(focusedText()).toBe('Orders');
    });
  });

  describe('a dialog that opens', () => {
    const page = surfaceWith('<button id="open">Edit</button>');
    const LATE = '<p>Text</p>';
    const CONTROLS =
      '<input disabled><button tabindex="-1">Menu</button><button id="ok">OK</button>';
    const nativeDialog = () => element('dialog') as HTMLDialogElement;
    const draws = async (html: string) => {
      element('p')?.insertAdjacentHTML('afterend', html);
      await wait(0);
    };

    it('gives the focus to its first control when the widgets are drawn after it opened', async () => {
      const app = await followedApp(page);
      element('#open')?.focus();
      await app.show(page, dialogWith(LATE));
      expect(focused()).toBe(nativeDialog());

      await draws(CONTROLS);

      expect(focused()).toBe(element('#ok'));
      expect(vi.getTimerCount()).toBe(0);
    });

    it('keeps the control that has the focus already', async () => {
      const app = await followedApp(page);
      await app.show(page, dialogWith(LATE));
      element('p')?.insertAdjacentHTML('afterend', INPUTS);
      input('second').focus();

      await wait(5_000);

      expect(focused()).toBe(input('second'));
    });

    it('waits for a dialog whose own code comes late, and then at most five seconds', async () => {
      const app = await followedApp(page);
      app.change(page, dialogWith(LATE));
      await wait(20_000);
      await app.draw();
      await wait(5_000);
      expect(vi.getTimerCount()).toBe(0);

      await draws(CONTROLS);

      expect(focused()).toBe(nativeDialog());
    });

    it('gives it to a control of a dialog that was open at the start', async () => {
      const runtime = handWrittenRuntime({ surfaces: [page, dialogWith(CONTROLS)] });
      const app = drawnApp(runtime, ({ id }) => id);
      await app.draw();
      const part = followFocus(app.root, runtime.view);

      await wait(0);

      expect(focused()).toBe(element('#ok'));
      part.end();
    });

    it('ends the wait when the dialog closes, and at the end of the component', async () => {
      const app = await followedApp(page);
      app.change(page, dialogWith(LATE));
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      app.change(page);
      expect(vi.getTimerCount()).toBe(0);

      app.change(page, dialogWith(LATE));
      app.part.end();
      expect(vi.getTimerCount()).toBe(0);
    });

    describe('while the user works outside the app', () => {
      it('gives the focus to no control', async () => {
        const app = await followedApp(page);
        outsideInput().focus();
        await app.show(page, dialogWith(LATE));
        expect(focused()).toBe(nativeDialog());

        await draws(CONTROLS);
        await wait(5_000);

        expect(focused()).toBe(nativeDialog());
      });

      it.each(['before the change', 'after the change'])(
        'takes the focus from the control that the browser chose, when the user left %s',
        async (time) => {
          vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (
            this: HTMLDialogElement,
          ) {
            this.open = true;
            this.querySelector('input')?.focus();
          });
          const app = await followedApp(page);
          const chat = outsideInput();
          if (time === 'before the change') {
            chat.focus();
          }
          app.change(page, dialogWith(INPUTS));
          chat.focus();

          await app.draw();

          expect(focused()).toBe(nativeDialog());
        },
      );

      it.each(['before the change', 'after the change'])(
        'gives the focus to no control when the element outside had it %s and left the document',
        async (time) => {
          const app = await followedApp(page);
          const chat = outsideInput();
          if (time === 'before the change') {
            chat.focus();
          }
          app.change(page, dialogWith(CONTROLS));
          chat.focus();
          chat.remove();

          await app.draw();

          expect(focused()).toBe(nativeDialog());
        },
      );

      it('follows a user who comes back before the dialog opens', async () => {
        const app = await followedApp(page);
        outsideInput().focus();
        app.change(page, dialogWith(CONTROLS));

        element('#open')?.focus();
        await app.draw();

        expect(focused()).toBe(element('#ok'));
      });
    });
  });

  describe('giveBack', () => {
    const page = surfaceWith(HEADING + INPUTS);

    it('gives the focus to an element at once', async () => {
      const app = await followedApp(page);

      app.part.giveBack(input('second'));

      expect(focused()).toBe(input('second'));
      expect(vi.getTimerCount()).toBe(0);
    });

    it('waits for the end of an error of the page, also when the error is long', async () => {
      const app = await followedApp(page);
      await app.show({ ...page, health: offline });

      app.part.giveBack(input('second'));
      await wait(60_000);
      expect(focused()).toBe(document.body);
      await app.show(page);

      expect(focused()).toBe(input('second'));
    });

    it('waits at most five seconds for an element that is disabled', async () => {
      const app = await followedApp(page);
      input('second').disabled = true;
      app.part.giveBack(input('second'));
      expect(focused()).toBe(document.body);
      input('second').disabled = false;
      await observersOfPage();
      expect(focused()).toBe(input('second'));

      input('second').blur();
      input('second').disabled = true;
      app.part.giveBack(input('second'));
      await wait(5_000);
      input('second').disabled = false;
      await app.show({ ...page, title: 'Orders' });

      expect(focused()).toBe(document.body);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('gives the focus to the heading when the element leaves before it can have it', async () => {
      const app = await followedApp(page);
      input('second').disabled = true;
      app.part.giveBack(input('second'));

      input('second').remove();
      await observersOfPage();

      expect(focusedText()).toBe('Orders');
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it.each(['a navigation', 'a page that is drawn again', 'an error'])(
    'leaves no timer and moves no focus after the end, during %s',
    async (cause) => {
      const page = surfaceWith(HEADING + INPUTS);
      const app = await followedApp(page);
      input('second').focus();
      if (cause === 'a navigation') {
        app.change(surfaceWith(HEADING, { focusHeading: true }));
      } else if (cause === 'an error') {
        await app.show({ ...page, health: offline });
        app.change(page);
      } else {
        app.change({ ...page, key: 'again' });
      }

      app.part.end();
      expect(vi.getTimerCount()).toBe(0);
      input('second').blur();
      await app.draw();

      expect(focused()).toBe(document.body);
    },
  );

  it('leaves no timer after the end while a page waits for its heading', async () => {
    const app = await followedApp(surfaceWith(''));
    await app.show(surfaceWith('<p>Text</p>', { focusHeading: true }));
    app.root.append('text');
    await observersOfPage();
    // The time for the heading, the time for the complete wait, and the next look.
    expect(vi.getTimerCount()).toBe(3);

    app.part.end();

    expect(vi.getTimerCount()).toBe(0);
  });
});
