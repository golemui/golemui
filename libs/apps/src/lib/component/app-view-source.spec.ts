import type { I18nTranslator } from '@golemui/core';
import { describe, expect, it } from 'vitest';
import type { AppSurfaceView } from '../runtime/app-runtime-view';
import { appTexts } from './app-texts';
import { type AppViewState, createAppViewSource } from './app-view-source';
import { handWrittenRuntime, handWrittenSurface } from './hand-written-view.spec.utils';

const ENGLISH = appTexts(undefined);

/** A translator whose language and whose texts a spec changes one after the other. */
class SwitchingTranslator implements I18nTranslator {
  lang = 'en';
  readonly texts: { [lang: string]: { [key: string]: string } } = {};

  translate(key: string, _params?: unknown, defaultValue?: string): string {
    return this.texts[this.lang]?.[key] ?? defaultValue ?? key;
  }

  subscribe(): () => void {
    return () => undefined;
  }
}

const SPANISH = { 'golemui.app.stay': 'Quedarse' };

const page = (values: Partial<AppSurfaceView> = {}) => handWrittenSurface([], values);
const dialog = () => handWrittenSurface([], { id: 'confirm', kind: 'dialog', key: 'confirm' });

const keysOf = ({ surfaces }: AppViewState) => surfaces.map(({ key }) => key);

// A state holds form stores. An assertion on two objects would print both of them completely, so
// the specs compare with `===` and assert on the result.

describe('the state of createAppViewSource', () => {
  it('has the surfaces, the question and the texts of the view', () => {
    const surfaces = [page(), dialog()];
    const leaveQuestion = { page: 'page' };
    const runtime = handWrittenRuntime({ surfaces, leaveQuestion });

    const state = createAppViewSource(runtime).getState();

    expect(state.surfaces).toHaveLength(2);
    expect(state.surfaces.every(({ view }, index) => view === surfaces[index])).toBe(true);
    expect(state.leaveQuestion).toBe(leaveQuestion);
    expect(state.texts).toEqual(ENGLISH);
  });

  it('is the same object with no subscription while nothing changes', () => {
    const localization = new SwitchingTranslator();
    const { getState } = createAppViewSource(
      handWrittenRuntime({ surfaces: [page()], localization }),
    );

    expect(getState() === getState()).toBe(true);
  });

  it('is the same object after a notification that changes nothing', () => {
    const localization = new SwitchingTranslator();
    const runtime = handWrittenRuntime({ surfaces: [page()], localization });
    const { getState, subscribe } = createAppViewSource(runtime);
    const before = getState();
    subscribe(() => undefined);

    runtime.change({});

    expect(getState() === before).toBe(true);
  });

  it('is another object after a change of the surfaces, with the same texts object', () => {
    const runtime = handWrittenRuntime({ surfaces: [page()] });
    const { getState } = createAppViewSource(runtime);
    const before = getState();

    runtime.change({ surfaces: [] });

    expect(getState() === before).toBe(false);
    expect(getState().surfaces).toEqual([]);
    expect(getState().texts).toBe(before.texts);
  });

  it('is another object when the question comes and when it goes, with the same surfaces', () => {
    const runtime = handWrittenRuntime({ surfaces: [page()] });
    const { getState } = createAppViewSource(runtime);
    const before = getState();

    runtime.change({ leaveQuestion: { page: 'page' } });
    const withQuestion = getState();

    expect(withQuestion === before).toBe(false);
    expect(withQuestion.leaveQuestion).toEqual({ page: 'page' });
    expect(withQuestion.surfaces === before.surfaces).toBe(true);

    runtime.change({ leaveQuestion: null });

    expect(getState() === withQuestion).toBe(false);
    expect(getState().leaveQuestion).toBeNull();
  });
});

describe('the surfaces of createAppViewSource', () => {
  it('keeps the entry of the page when a dialog opens and closes', () => {
    const surface = page();
    const runtime = handWrittenRuntime({ surfaces: [surface] });
    const { getState } = createAppViewSource(runtime);
    const [entry] = getState().surfaces;

    runtime.change({ surfaces: [surface, dialog()] });

    expect(getState().surfaces).toHaveLength(2);
    expect(getState().surfaces[0] === entry).toBe(true);

    runtime.change({ surfaces: [surface] });

    expect(getState().surfaces).toHaveLength(1);
    expect(getState().surfaces[0] === entry).toBe(true);
  });

  it('makes another entry with an equal key when the view of a page is another object', () => {
    const surface = page();
    const runtime = handWrittenRuntime({ surfaces: [surface] });
    const { getState } = createAppViewSource(runtime);
    const [before] = getState().surfaces;
    const erroredSurface: AppSurfaceView = { ...surface, health: { status: 'errored' } };

    runtime.change({ surfaces: [erroredSurface] });

    const [after] = getState().surfaces;
    expect(after === before).toBe(false);
    expect(after.view === erroredSurface).toBe(true);
    expect(after.key).toBe(before.key);
  });

  it('gives another key when the runtime gives another key', () => {
    const surface = page({ key: 'page:1' });
    const runtime = handWrittenRuntime({ surfaces: [surface] });
    const { getState } = createAppViewSource(runtime);
    const before = keysOf(getState());

    runtime.change({ surfaces: [{ ...surface, key: 'page:2' }] });

    expect(keysOf(getState())).not.toEqual(before);
  });

  it('gives the page and the dialog of one runtime different keys', () => {
    const { getState } = createAppViewSource(handWrittenRuntime({ surfaces: [page(), dialog()] }));

    expect(new Set(keysOf(getState())).size).toBe(2);
  });

  it('gives different keys for two runtimes with equal surfaces', () => {
    const surfaces = [page()];
    const first = createAppViewSource(handWrittenRuntime({ surfaces }));
    const second = createAppViewSource(handWrittenRuntime({ surfaces }));

    expect(keysOf(first.getState())).not.toEqual(keysOf(second.getState()));
  });

  it('gives equal keys for two sources of one runtime', () => {
    const runtime = handWrittenRuntime({ surfaces: [page()] });
    const first = createAppViewSource(runtime);
    // Another runtime between the two sources takes the next number.
    createAppViewSource(handWrittenRuntime());
    const second = createAppViewSource(runtime);

    expect(keysOf(first.getState())).toEqual(keysOf(second.getState()));
  });
});

describe('the texts of createAppViewSource', () => {
  function translatedSource() {
    const localization = new SwitchingTranslator();
    const runtime = handWrittenRuntime({ surfaces: [page()], localization });
    return { localization, runtime, source: createAppViewSource(runtime) };
  }

  it('has the texts of the new language after a change of the language', () => {
    const { localization, runtime, source } = translatedSource();
    localization.texts['es'] = SPANISH;
    source.subscribe(() => undefined);
    const before = source.getState();

    localization.lang = 'es';
    runtime.change({});

    expect(source.getState() === before).toBe(false);
    expect(source.getState().texts).toEqual({ ...ENGLISH, stay: 'Quedarse' });
    expect(source.getState().surfaces === before.surfaces).toBe(true);
  });

  it('has the texts that the translator loads after it told the language', () => {
    const { localization, runtime, source } = translatedSource();
    source.getState();
    const textsInListener: string[] = [];
    source.subscribe(() => textsInListener.push(source.getState().texts.stay));

    localization.lang = 'es';
    runtime.change({});
    // The draw after the change reads the state too.
    source.getState();
    localization.texts['es'] = SPANISH;
    runtime.change({});

    expect(textsInListener).toEqual(['Stay', 'Quedarse']);
  });

  it('has the texts of the new language with no subscription', () => {
    const { localization, source } = translatedSource();
    localization.texts['es'] = SPANISH;
    source.getState();

    localization.lang = 'es';

    expect(source.getState().texts.stay).toBe('Quedarse');
  });

  it('has the texts that the translator loaded before the subscription', () => {
    const { localization, source } = translatedSource();
    localization.lang = 'es';
    // The first draw comes before the subscription, and the texts come between the two.
    expect(source.getState().texts).toEqual(ENGLISH);
    localization.texts['es'] = SPANISH;

    source.subscribe(() => undefined);

    expect(source.getState().texts.stay).toBe('Quedarse');
  });
});

describe('the text direction of createAppViewSource', () => {
  it('is the one of the language now, also when the language has no texts for the component', () => {
    const localization = new SwitchingTranslator();
    const runtime = handWrittenRuntime({ surfaces: [page()], localization });
    const source = createAppViewSource(runtime);
    source.subscribe(() => undefined);
    const before = source.getState();
    expect(before.dir).toBe('ltr');

    localization.lang = 'ar';
    runtime.change({});

    expect(source.getState().dir).toBe('rtl');
    expect(source.getState().texts === before.texts).toBe(true);
  });

  it('is undefined with no translator', () => {
    const runtime = handWrittenRuntime({ surfaces: [page()] });

    expect(createAppViewSource(runtime).getState().dir).toBeUndefined();
  });
});

describe('the subscription of createAppViewSource', () => {
  it('calls the listener after a change, and the listener reads the new state', () => {
    const runtime = handWrittenRuntime({ surfaces: [page()] });
    const { getState, subscribe } = createAppViewSource(runtime);
    getState();
    const surfaceCounts: number[] = [];
    subscribe(() => surfaceCounts.push(getState().surfaces.length));

    runtime.change({ surfaces: [page(), dialog()] });

    expect(surfaceCounts).toEqual([2]);
  });

  it('calls no listener after the end of its subscription, and calls the others', () => {
    const runtime = handWrittenRuntime();
    const { subscribe } = createAppViewSource(runtime);
    const calls: string[] = [];
    const endFirst = subscribe(() => calls.push('first'));
    const endSecond = subscribe(() => calls.push('second'));

    endFirst();
    runtime.change({});

    expect(calls).toEqual(['second']);

    endSecond();

    expect(runtime.listenerCount()).toBe(0);
  });

  it('gives the state of now after the end of the subscription', () => {
    const runtime = handWrittenRuntime({ surfaces: [page()] });
    const { getState, subscribe } = createAppViewSource(runtime);
    const endSubscription = subscribe(() => undefined);
    getState();
    endSubscription();

    runtime.change({ surfaces: [] });

    expect(getState().surfaces).toEqual([]);
  });
});
