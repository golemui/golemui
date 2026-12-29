import type { AppRuntimeView, AppSurfaceView } from '../runtime/app-runtime-view.js';
import { appTexts } from './app-texts.js';
import { messagesElementOf } from './root-elements.js';
import type { RootPart } from './root-part.js';

/** An agent can send several changes, and the user hears one sentence after the last one. */
const QUIET_TIME = 1_000;
/** The text leaves the region after this time, so that the same sentence can be read again. */
const TEXT_LIFETIME = 7_000;

type Definition = ReturnType<AppSurfaceView['store']['getState']>['formDef'];

/** A page or dialog on the screen, with the definition that it had at the last look. */
type KnownSurface = {
  readonly store: AppSurfaceView['store'];
  key: string;
  formDef: Definition;
  readonly endSubscription: () => void;
};

/**
 * Tells the user of a screen reader that an agent changed the page. Such a change comes with no
 * action of the user, so a screen reader says nothing about it.
 *
 * @param root - The root element of the component. The part adds one live region below it.
 * @param view - The view of the runtime.
 * @param openDialog - Gives the open dialog of the component. The page behind it is `inert`, so
 * the live region must stand in the dialog.
 * @returns The part. Its end removes the live region.
 */
export function followAgentChanges(
  root: HTMLElement,
  view: AppRuntimeView,
  openDialog: () => HTMLElement | undefined,
): RootPart {
  const region = root.ownerDocument.createElement('div');
  region.className = 'gui-app-announcement';
  region.setAttribute('role', 'status');
  messagesElementOf(root).append(region);

  let known: KnownSurface[] = [];
  let changedStores: readonly AppSurfaceView['store'][] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  function restartTimer(callback: () => void, time: number): void {
    clearTimeout(timer);
    timer = setTimeout(callback, time);
  }

  /** @returns `true` when the region moved. A screen reader needs some time to find it there. */
  function placeRegion(): boolean {
    const parent = openDialog() ?? messagesElementOf(root);
    if (region.parentElement === parent) {
      return false;
    }
    parent.append(region);
    return true;
  }

  function speak(): void {
    if (placeRegion()) {
      restartTimer(speak, QUIET_TIME);
      return;
    }
    changedStores = [];
    region.textContent = appTexts(view.localization).pageChanged;
    restartTimer(clear, TEXT_LIFETIME);
  }

  function clear(): void {
    region.textContent = '';
  }

  /** The runtime gives another key for a new form. Only an agent changes the form of a key. */
  function look(surface: KnownSurface): void {
    const { formDef } = surface.store.getState();
    const key = view.surfaces().find(({ store }) => store === surface.store)?.key;
    const isChanged = key === surface.key && formDef !== surface.formDef;
    surface.formDef = formDef;
    surface.key = key ?? surface.key;
    if (isChanged) {
      changedStores = [...changedStores, surface.store];
      clear();
      placeRegion();
      restartTimer(speak, QUIET_TIME);
    }
  }

  function startToFollow({ store, key }: AppSurfaceView): KnownSurface {
    const surface: KnownSurface = {
      store,
      key,
      formDef: store.getState().formDef,
      endSubscription: () => subscription.unsubscribe(),
    };
    // The first call comes during `subscribe`, and it finds no change.
    const subscription = store.state$.subscribe(() => look(surface));
    return surface;
  }

  return {
    update() {
      const surfaces = view.surfaces();
      const isShown = (store: AppSurfaceView['store']) =>
        surfaces.some((surface) => surface.store === store);
      known.filter(({ store }) => !isShown(store)).forEach((surface) => surface.endSubscription());
      known = surfaces.map(
        (surface) => known.find(({ store }) => store === surface.store) ?? startToFollow(surface),
      );
      known.forEach(look);
      const stillShown = changedStores.filter(isShown);
      if (changedStores.length > 0 && stillShown.length === 0) {
        // The user is on another page now.
        clearTimeout(timer);
      }
      changedStores = stillShown;
      placeRegion();
    },
    end() {
      clearTimeout(timer);
      known.forEach((surface) => surface.endSubscription());
      known = [];
      region.remove();
    },
  };
}
