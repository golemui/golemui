// @vitest-environment jsdom
import type { AppMessage } from '@golemui/apps/runtime';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showAppMessage } from './show-app-message';

const message = (text: string, level: AppMessage['level'] = 'info', id = text): AppMessage => ({
  id,
  level,
  text,
});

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
