// @vitest-environment jsdom
import type { AppMessage } from '@golemui/apps/runtime';
import { enableDevMode } from '@golemui/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showAppMessage as showTakenMessage } from './show-app-message';

const message = (text: string, level: AppMessage['level'] = 'info', id = text): AppMessage => ({
  id,
  level,
  text,
});

const showAppMessage = (root: HTMLElement, shown: AppMessage, take = () => true) =>
  showTakenMessage(root, shown, take);

const toasters = () => [...document.querySelectorAll('gui-toaster')];
const textsIn = (parent: Element) =>
  [...parent.querySelectorAll('.gui-toast__message')].map((element) => element.textContent);
// The first import of the toasts can need some seconds on a slow computer.
const showsTexts = (parent: Element, texts: string[]) =>
  vi.waitFor(() => expect(textsIn(parent)).toEqual(texts), { timeout: 20_000 });

describe('showAppMessage', { timeout: 30_000 }, () => {
  let app: HTMLElement;

  beforeEach(() => {
    app = document.createElement('div');
    document.body.append(app);
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  // The first test has the load of the code of the toasts, so its message comes before the code.
  it('adds one toaster to the app when the page has none, also for two messages at once', async () => {
    showAppMessage(app, message('Order saved'));
    showAppMessage(app, message('Mail sent'));

    await showsTexts(app, ['Order saved', 'Mail sent']);
    expect(toasters()).toHaveLength(1);

    showAppMessage(app, message('Order closed'));

    await showsTexts(app, ['Order saved', 'Mail sent', 'Order closed']);
    expect(toasters()).toEqual([app.lastElementChild]);
  });

  it('adds the toaster to the element that the framework keeps after a navigation', async () => {
    app.innerHTML = '<p>The page</p><div class="gui-app-messages"></div>';

    showAppMessage(app, message('Order saved'));

    await showsTexts(app, ['Order saved']);
    expect(toasters()).toEqual([app.querySelector('.gui-app-messages')?.firstElementChild]);
  });

  // Nothing turns the dev mode off again, so it is the last case.
  it.each([
    { isDevMode: false, text: 'A message of the app cannot be shown.' },
    { isDevMode: true, text: 'A message of the app cannot be shown: "Order saved"' },
  ])(
    'writes the error to the console, and the text only in the dev mode: $isDevMode',
    async ({ isDevMode, text }) => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const fault = new Error('No toaster');
      vi.spyOn(app, 'getRootNode').mockImplementation(() => {
        throw fault;
      });
      if (isDevMode) {
        enableDevMode();
      }

      showAppMessage(app, message('Order saved'));

      await vi.waitFor(() => expect(consoleError).toHaveBeenCalled(), { timeout: 20_000 });
      expect(consoleError.mock.calls).toEqual([[text, fault]]);
      consoleError.mockRestore();
    },
  );

  it('shows nothing when nobody can take the message any more after its code loaded', async () => {
    const take = vi.fn(() => false);

    showAppMessage(app, message('Salary changed'), take);
    showAppMessage(app, message('Hello'));

    await showsTexts(app, ['Hello']);
    expect(take).toHaveBeenCalledOnce();
  });

  it('takes the message only after its code loaded', async () => {
    const take = vi.fn(() => true);

    showAppMessage(app, message('Hello'), take);

    expect(take).not.toHaveBeenCalled();
    await showsTexts(app, ['Hello']);
    expect(take).toHaveBeenCalledOnce();
  });

  it('uses the toaster of the page and adds none to the app', async () => {
    const toasterOfPage = document.createElement('gui-toaster');
    document.body.append(toasterOfPage);

    showAppMessage(app, message('Order saved'));

    await showsTexts(toasterOfPage, ['Order saved']);
    expect(toasters()).toEqual([toasterOfPage]);
    expect(app.childElementCount).toBe(0);
  });

  it.each(['info', 'success', 'warning', 'error'] as const)(
    'shows the level %s as the variant of the toast',
    async (level) => {
      showAppMessage(app, message('Order saved', level));

      await showsTexts(app, ['Order saved']);
      expect(app.querySelector('.gui-toast')?.getAttribute('data-variant')).toBe(level);
    },
  );

  it('shows two messages with one id, because two runtimes can give the same id', async () => {
    showAppMessage(app, message('From the shop', 'info', 'message-1'));
    showAppMessage(app, message('From the chat', 'info', 'message-1'));

    await showsTexts(app, ['From the shop', 'From the chat']);
  });

  it('shows the text as text and not as HTML', async () => {
    showAppMessage(app, message('<img src="x" onerror="alert(1)">'));

    await showsTexts(app, ['<img src="x" onerror="alert(1)">']);
    expect(app.querySelector('img')).toBeNull();
  });

  // A form package installs `@golemui/gui-shared` without `@golemui/apps`. Its types must compile.
  it('is in a module that imports nothing of @golemui/apps', () => {
    const source = readFileSync(join(__dirname, 'show-app-message.ts'), 'utf-8');

    expect(source).not.toMatch(/(from|import\()\s*'@golemui\/apps/);
  });

  it('adds one toaster for several messages of an app inside a shadow root', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = host.attachShadow({ mode: 'open' });
    root.append(app);

    showAppMessage(app, message('Order saved'));
    showAppMessage(app, message('Mail sent'));

    await showsTexts(app, ['Order saved', 'Mail sent']);
    expect(root.querySelectorAll('gui-toaster')).toHaveLength(1);
  });

  it('does not show the message of an app that left the page in the next app', async () => {
    showAppMessage(app, message('Salary changed'));
    const nextApp = document.createElement('div');
    app.replaceWith(nextApp);

    showAppMessage(nextApp, message('Hello'));

    await showsTexts(nextApp, ['Hello']);
  });

  it('adds a new toaster after the app with the old one left the page', async () => {
    showAppMessage(app, message('Order saved'));
    await showsTexts(app, ['Order saved']);
    const nextApp = document.createElement('div');
    app.replaceWith(nextApp);

    showAppMessage(nextApp, message('Mail sent'));

    await showsTexts(nextApp, ['Mail sent']);
    expect(toasters()).toHaveLength(1);
  });
});
