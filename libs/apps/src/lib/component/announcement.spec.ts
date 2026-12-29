// @vitest-environment jsdom
import type { I18nTranslator } from '@golemui/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppSurfaceView } from '../runtime/app-runtime-view';
import { followAgentChanges } from './announcement';
import {
  handWrittenRuntime,
  type HandWrittenViewValues,
  handWrittenSurface,
} from './hand-written-view.spec.utils';

const nameInput = { kind: 'input', type: 'textinput', uid: 'name', path: 'name' };
const TEXT = 'The page has changed.';

/** Replaces the definition, as the runtime does it for a change of an agent. */
const changeByAgent = ({ store }: AppSurfaceView, label: string) =>
  store.dispatch({
    type: 'REPLACE_DEFINITION',
    payload: { formDef: { form: [{ ...nameInput, label }] } },
  });

describe('followAgentChanges', () => {
  let root: HTMLElement;
  let dialog: HTMLElement | undefined;
  let page: AppSurfaceView;

  const region = () => document.querySelector('[role="status"]') as HTMLElement;

  function followedChanges(values: Partial<HandWrittenViewValues> = {}) {
    const runtime = handWrittenRuntime({ surfaces: [page], ...values });
    const part = followAgentChanges(root, runtime.view, () => dialog);
    runtime.view.subscribe(() => part.update());
    part.update();
    return { runtime, part };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    root = document.createElement('div');
    document.body.append(root);
    dialog = undefined;
    page = handWrittenSurface([nameInput]);
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('has an empty live region from the start, and removes it at the end', () => {
    const { part } = followedChanges();
    expect(root.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(region().textContent).toBe('');
    expect(region().className).toBe('gui-app-announcement');
    expect(region().hasAttribute('style')).toBe(false);

    part.end();

    expect(region()).toBeNull();
  });

  it('stands in the element for the messages when the component has one', () => {
    root.innerHTML = '<div class="gui-app-messages"></div>';

    followedChanges();

    expect(region().parentElement).toBe(root.firstElementChild);
  });

  it('says one sentence, one second after the last of several changes', () => {
    followedChanges();
    changeByAgent(page, 'First');
    vi.advanceTimersByTime(900);
    changeByAgent(page, 'Second');
    vi.advanceTimersByTime(900);
    changeByAgent(page, 'Third');
    vi.advanceTimersByTime(999);
    expect(region().textContent).toBe('');

    vi.advanceTimersByTime(1);
    expect(region().textContent).toBe(TEXT);

    vi.advanceTimersByTime(7_000);
    expect(region().textContent).toBe('');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the sentence at the next change, so that it is read again', () => {
    followedChanges();
    changeByAgent(page, 'First');
    vi.advanceTimersByTime(1_000);

    changeByAgent(page, 'Second');
    expect(region().textContent).toBe('');

    vi.advanceTimersByTime(1_000);
    expect(region().textContent).toBe(TEXT);
  });

  it('says nothing after the user typed or a handler changed a prop', () => {
    followedChanges();

    page.store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'name', data: 'Ada' } });
    page.store.dispatch({
      type: 'OVERRIDE_WIDGET_PROP',
      payload: { uid: 'name', prop: 'label', value: 'Other' },
    });
    page.store.dispatch({ type: 'SET_LANGUAGE', payload: { lang: 'es' } });

    expect(vi.getTimerCount()).toBe(0);
  });

  it('says nothing after a navigation, and forgets the change of the old page', () => {
    const { runtime } = followedChanges();
    changeByAgent(page, 'First');
    const next = handWrittenSurface([nameInput], { id: 'orders', key: 'orders' });

    runtime.change({ surfaces: [next] });
    expect(vi.getTimerCount()).toBe(0);
    changeByAgent(page, 'Second');
    expect(vi.getTimerCount()).toBe(0);

    changeByAgent(next, 'Third');
    vi.advanceTimersByTime(1_000);
    expect(region().textContent).toBe(TEXT);
  });

  it('says the sentence for the page when a changed dialog closes before the time is over', () => {
    const { runtime } = followedChanges();
    const opened = handWrittenSurface([nameInput], { id: 'rename', key: 'rename', kind: 'dialog' });
    runtime.change({ surfaces: [page, opened] });
    changeByAgent(page, 'First');
    changeByAgent(opened, 'Second');

    runtime.change({ surfaces: [page] });
    vi.advanceTimersByTime(1_000);

    expect(region().textContent).toBe(TEXT);
  });

  it('says nothing when a page gets the form of another record', () => {
    const { runtime } = followedChanges();

    // The runtime starts the same store again and gives another key.
    runtime.view.surfaces = () => [{ ...page, key: 'page:1' }];
    page.store.dispatch({
      type: 'INITIALIZE',
      payload: { formDef: { form: [nameInput] }, formName: 'page' },
    });
    expect(vi.getTimerCount()).toBe(0);

    changeByAgent(page, 'First');
    expect(vi.getTimerCount()).toBe(1);
  });

  it('follows the changes of an open dialog too', () => {
    const { runtime } = followedChanges();
    const about = handWrittenSurface([nameInput], { id: 'about', key: 'about', kind: 'dialog' });
    runtime.change({ surfaces: [page, about] });

    changeByAgent(about, 'First');
    vi.advanceTimersByTime(1_000);

    expect(region().textContent).toBe(TEXT);
  });

  it('stands in the open dialog, and in the root again before the dialog leaves', () => {
    const { runtime } = followedChanges();
    dialog = document.createElement('dialog');
    root.append(dialog);

    changeByAgent(page, 'First');
    expect(region().parentElement).toBe(dialog);
    vi.advanceTimersByTime(1_000);
    expect(region().textContent).toBe(TEXT);

    dialog = undefined;
    runtime.change({ documentTitle: 'Orders' });
    expect(region().parentElement).toBe(root);
  });

  it('waits one more second when a dialog opened after the change', () => {
    followedChanges();
    changeByAgent(page, 'First');
    dialog = document.createElement('dialog');
    root.append(dialog);

    vi.advanceTimersByTime(1_000);
    expect(region().parentElement).toBe(dialog);
    expect(region().textContent).toBe('');

    vi.advanceTimersByTime(1_000);
    expect(region().textContent).toBe(TEXT);
  });

  it.each([
    ['Cambió la página.', 'Cambió la página.'],
    ['', ''],
  ])('says the text of the translator: "%s"', (translation, expected) => {
    const localization: I18nTranslator = {
      lang: 'es',
      translate: (key) => (key === 'golemui.app.pageChanged' ? translation : key),
      subscribe: () => () => undefined,
    };
    followedChanges({ localization });

    changeByAgent(page, 'First');
    vi.advanceTimersByTime(1_000);

    expect(region().textContent).toBe(expected);
  });

  it('leaves no timer and follows no store after the end', () => {
    const { part } = followedChanges();
    changeByAgent(page, 'First');

    part.end();
    expect(vi.getTimerCount()).toBe(0);
    changeByAgent(page, 'Second');

    expect(vi.getTimerCount()).toBe(0);
  });
});
