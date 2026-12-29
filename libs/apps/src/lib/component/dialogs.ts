import type { AppRuntimeView } from '../runtime/app-runtime-view.js';
import { dialogTitleId, leaveTitleId } from './dom-ids.js';
import type { FocusPart } from './focus.js';
import { findDialog, focusedElementOf, focusPlaceOf } from './root-elements.js';
import type { RootPart } from './root-part.js';

/** The app can remove the opener some time after the close, for example with the next load. */
const MOST_WAIT = 5_000;

/** A dialog of the app, or the question about unsaved changes. */
type OpenDialog = {
  /** The same object while the dialog is open, also when the component draws it again. */
  readonly identity: object;
  readonly titleId: string;
  /** The element of the component that had the focus before. */
  readonly opener: HTMLElement | undefined;
};

/** The dialogs of a component. */
export type DialogsPart = RootPart & {
  /** Gives the native dialog that is open on top of the page. */
  topDialog(): HTMLDialogElement | undefined;
};

/**
 * Closes the native dialog of each dialog that the runtime closes. Only a dialog that closes while
 * it is still in the document gives the focus back to its opener. When the opener is gone, the
 * page gets the focus.
 *
 * @param root - The root element of the component.
 * @param view - The view of the runtime.
 * @param focus - Gives the focus to the opener, or to the heading of the page.
 * @returns The part. Its end closes no dialog, because the runtime keeps the open dialog.
 */
export function followDialogs(
  root: HTMLElement,
  view: AppRuntimeView,
  focus: Pick<FocusPart, 'focusPage' | 'giveBack'>,
): DialogsPart {
  let openDialogs = shownDialogs();
  let endWatch: (() => void) | undefined;

  function shownDialogs(): OpenDialog[] {
    const surfaces = view.surfaces();
    const page = surfaces.find(({ kind }) => kind === 'page');
    const question = view.leaveQuestion();
    const opener = focusedElementOf(root);
    const dialogs = surfaces
      .filter(({ kind }) => kind === 'dialog')
      .map((dialog) => ({ identity: dialog.store, titleId: dialogTitleId(dialog) }));
    const questions =
      question === null || page === undefined
        ? []
        : [{ identity: question, titleId: leaveTitleId(page) }];
    return [...dialogs, ...questions].map((dialog) => ({ ...dialog, opener }));
  }

  function close({ titleId, opener }: OpenDialog): void {
    if (focusPlaceOf(root) === 'outsideApp') {
      // The native close gives the focus to the opener. In an iframe it does so also while the user
      // types in the page around it. The component removes the dialog, and that moves no focus.
      return;
    }
    const dialog = findDialog(root, titleId);
    // It is closed already after a close by the user.
    if (dialog?.open === true) {
      dialog.close();
    }
    if (opener === undefined || focusPlaceOf(root) === 'outsideApp') {
      return;
    }
    const focused = focusedElementOf(root);
    const isLost = focused === undefined || dialog?.contains(focused) === true;
    // A dialog that was open at the start has an opener inside itself.
    const isOpenerGone = !opener.isConnected || dialog?.contains(opener) === true;
    if (isLost && isOpenerGone) {
      focus.focusPage();
      return;
    }
    if (isLost) {
      // The component drew the dialog again, so the browser does not know the first opener.
      focus.giveBack(opener);
    }
    // It can be another element than the opener: an item of a menu opens the dialog, and the button
    // of the menu gets the focus back.
    const returned = focusedElementOf(root);
    if (returned !== undefined) {
      watch(returned);
    }
  }

  function watch(element: HTMLElement): void {
    endWatch?.();
    const observer = new MutationObserver(() => {
      if (focusedElementOf(root) === element) {
        return;
      }
      stop();
      if (!element.isConnected && focusPlaceOf(root) === 'nowhere') {
        focus.focusPage();
      }
    });
    observer.observe(root, { childList: true, subtree: true });
    const stop = () => {
      observer.disconnect();
      clearTimeout(timer);
      endWatch = undefined;
    };
    const timer = setTimeout(stop, MOST_WAIT);
    endWatch = stop;
  }

  return {
    update() {
      const shown = shownDialogs();
      const isOpen = (dialog: OpenDialog, dialogs: readonly OpenDialog[]) =>
        dialogs.some(({ identity }) => identity === dialog.identity);
      const closed = openDialogs.filter((dialog) => !isOpen(dialog, shown));
      openDialogs = openDialogs.filter((dialog) => isOpen(dialog, shown));
      // The last one is on top of the others.
      closed.reverse().forEach(close);
      // After the close, because the opener of a new dialog is the one that has the focus now.
      openDialogs.push(...shownDialogs().filter((dialog) => !isOpen(dialog, openDialogs)));
    },
    topDialog() {
      return openDialogs
        .map(({ titleId }) => findDialog(root, titleId))
        .filter((dialog) => dialog?.open === true)
        .at(-1);
    },
    end: () => endWatch?.(),
  };
}
