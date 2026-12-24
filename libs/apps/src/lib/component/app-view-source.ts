import type { AppRuntime } from '../runtime/app-runtime.js';
import type { AppSurfaceView } from '../runtime/app-runtime-view.js';
import { appTexts, type AppTexts } from './app-texts.js';

/** What the component needs of a runtime. An `AppRuntime` and a `PageRuntime` both fit. */
export type GuiAppRuntime = Pick<AppRuntime, 'view' | 'start' | 'stop'>;

/** A page or dialog that the component draws. */
export type AppViewSurface = {
  /**
   * The component draws the page or dialog again from the start when this text changes. It is
   * unique for all runtimes of the program. The runtime does not know it: a call of the runtime
   * needs `view.key`.
   */
  readonly key: string;
  readonly view: AppSurfaceView;
};

/** What the component draws now. */
export type AppViewState = {
  /** The page, and the dialog when one is open. */
  readonly surfaces: readonly AppViewSurface[];
  /** The question about unsaved changes, with the id of the page. `null` with no question. */
  readonly leaveQuestion: { readonly page: string } | null;
  readonly texts: AppTexts;
};

/** The state of a runtime in the form that a framework follows. */
export type AppViewSource = {
  /** Calls the listener after a change of the state. The result ends it. */
  subscribe(listener: () => void): () => void;
  /** Gives the same object until something in it changes. It works with no subscription too. */
  getState(): AppViewState;
};

const runtimeNumbers = new WeakMap<GuiAppRuntime, number>();
let runtimeCount = 0;

/** Two runtimes with the same document have the same keys, so a number tells them apart. */
function numberOf(runtime: GuiAppRuntime): number {
  let number = runtimeNumbers.get(runtime);
  if (number === undefined) {
    runtimeCount += 1;
    number = runtimeCount;
    runtimeNumbers.set(runtime, number);
  }
  return number;
}

/**
 * Gives what the component draws for a runtime, as `useSyncExternalStore`, a `shallowRef` or a
 * signal can follow it.
 *
 * @param runtime - The runtime to show.
 * @returns The source. Two sources of one runtime give equal keys.
 *
 * @example
 * const source = createAppViewSource(runtime);
 * const state = useSyncExternalStore(source.subscribe, source.getState);
 */
export function createAppViewSource(runtime: GuiAppRuntime): AppViewSource {
  const { view } = runtime;
  const runtimeNumber = numberOf(runtime);

  let state: AppViewState | undefined;
  let drawnViews: readonly AppSurfaceView[] | undefined;
  // The language of the texts, and `false` after a notification: a translator can load the texts of
  // a language after it told the language.
  let textsLanguage: string | undefined;
  let textsAreCurrent = false;

  function currentSurfaces(): readonly AppViewSurface[] {
    const views = view.surfaces();
    if (state !== undefined && views === drawnViews) {
      return state.surfaces;
    }
    drawnViews = views;
    const before = state?.surfaces ?? [];
    return views.map(
      (surfaceView) =>
        before.find((surface) => surface.view === surfaceView) ?? {
          key: `${runtimeNumber}:${surfaceView.key}`,
          view: surfaceView,
        },
    );
  }

  function currentTexts(): AppTexts {
    const language = view.localization?.lang;
    if (state !== undefined && textsAreCurrent && language === textsLanguage) {
      return state.texts;
    }
    const texts = appTexts(view.localization);
    textsAreCurrent = true;
    textsLanguage = language;
    return state !== undefined && hasSameTexts(texts, state.texts) ? state.texts : texts;
  }

  return {
    subscribe(listener) {
      // The language can change while nobody listens.
      textsAreCurrent = false;
      return view.subscribe(() => {
        textsAreCurrent = false;
        listener();
      });
    },
    getState() {
      const surfaces = currentSurfaces();
      const texts = currentTexts();
      const leaveQuestion = view.leaveQuestion();
      if (
        state === undefined ||
        surfaces !== state.surfaces ||
        texts !== state.texts ||
        leaveQuestion !== state.leaveQuestion
      ) {
        state = { surfaces, leaveQuestion, texts };
      }
      return state;
    },
  };
}

function hasSameTexts(texts: AppTexts, others: AppTexts): boolean {
  const names = Object.keys(texts) as (keyof AppTexts)[];
  return names.every((name) => texts[name] === others[name]);
}
