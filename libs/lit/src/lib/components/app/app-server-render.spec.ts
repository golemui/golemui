import { preloadFormWidgets } from '@golemui/core';
import { renderTemplate } from '@golemui/lit-utils/ssr';
import { html } from 'lit';
import { describe, expect, it, vi } from 'vitest';
import { appWidgetLoaders, pageBody, recordedRuntime } from './app.fixture';

const markupOf = (runtime: ReturnType<typeof recordedRuntime>) =>
  renderTemplate(html`<test-app .runtime=${runtime}></test-app>`);

// This spec runs in Node with no DOM. The first test needs the state before the preload.
describe('the element on a server', () => {
  it('draws no page before the code of the widgets is loaded, and starts nothing', async () => {
    const setTimer = vi.spyOn(globalThis, 'setTimeout');
    const runtime = recordedRuntime();

    const markup = await markupOf(runtime);

    expect(markup).toContain('<test-app');
    expect(markup).not.toContain('gui-app-surface');
    expect(runtime.calls).toEqual([]);
    expect(setTimer.mock.calls.filter(([, delay]) => (delay ?? 0) >= 1000)).toEqual([]);
    setTimer.mockRestore();
  });

  it('draws the page with its data after the preload, and starts nothing', async () => {
    await preloadFormWidgets({ widgetLoaders: appWidgetLoaders });
    const runtime = recordedRuntime(pageBody, { data: { name: 'Ada' } });

    const markup = await markupOf(runtime);

    expect(markup).toMatch(/<test-app[^>]*class="gui-app"/);
    expect(markup).toMatch(/<div[^>]*class="gui-app-surface"[^>]*data-kind="page"/);
    expect(markup).toMatch(/<form[^>]*id="signup"/);
    expect(markup).toContain('value="Ada"');
    expect(markup).toContain('Hello Ada');
    expect(runtime.calls).toEqual([]);
  });

  it('draws the error of a page', async () => {
    const runtime = recordedRuntime();
    runtime.page.setError({ message: 'Offline' });

    const markup = await markupOf(runtime);

    expect(markup).toMatch(/<div\s+class="gui-app-error"\s+role="alert"\s*>\s*<p>Offline<\/p>/);
    expect(markup).toMatch(/<div[^>]*class="gui-app-surface"[^>]*\sinert/);
  });
});
