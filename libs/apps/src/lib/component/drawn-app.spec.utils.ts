import type { AppSurfaceView } from '../runtime/app-runtime-view.js';
import { appTexts } from './app-texts.js';
import { dialogTitleId, leaveTitleId } from './dom-ids.js';
import { pageErrorContent } from './error-content.js';
import type { HandWrittenRuntime } from './hand-written-view.spec.utils.js';

/** A component that draws only when the spec says it, as a framework draws after the listeners. */
export type DrawnApp = {
  /** The root element. It is in the document. */
  readonly root: HTMLElement;
  /** Draws what the view has now, and waits until the observers of the page got the change. */
  draw(): Promise<void>;
};

/**
 * Draws a runtime whose view a spec fills by hand, with the markup of the component.
 *
 * @param runtime - The runtime.
 * @param contentOf - Gives the HTML inside of a page or dialog.
 * @returns The component. Nothing is drawn yet.
 */
export function drawnApp(
  runtime: HandWrittenRuntime,
  contentOf: (surface: AppSurfaceView) => string,
): DrawnApp {
  const root = document.createElement('div');
  document.body.append(root);
  const drawn = new Map<unknown, HTMLElement>();

  function drawPart(key: unknown, create: () => HTMLElement): HTMLElement {
    const part = drawn.get(key) ?? create();
    drawn.set(key, part);
    return part;
  }

  function surfaceElement(surface: AppSurfaceView): HTMLElement {
    const element = document.createElement('div');
    element.className = 'gui-app-surface';
    element.dataset['kind'] = surface.kind;
    element.innerHTML = contentOf(surface);
    return element;
  }

  function dialogElement(titleId: string, content: HTMLElement): HTMLElement {
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-labelledby', titleId);
    dialog.append(content);
    return dialog;
  }

  return {
    root,
    async draw() {
      const { view } = runtime;
      const surfaces = view.surfaces();
      const question = view.leaveQuestion();
      const keys = [...surfaces.map(({ key }) => key), question];
      for (const [key, element] of drawn) {
        if (!keys.includes(key as string)) {
          element.remove();
          drawn.delete(key);
        }
      }
      for (const surface of surfaces) {
        const isPage = surface.kind === 'page';
        const element = drawPart(surface.key, () =>
          isPage
            ? surfaceElement(surface)
            : dialogElement(dialogTitleId(surface), surfaceElement(surface)),
        );
        if (isPage) {
          const error = pageErrorContent(surface.health, appTexts(undefined));
          element.toggleAttribute('hidden', error?.page === 'hidden');
          element.toggleAttribute('inert', error?.page === 'inert');
        }
        show(root, element);
      }
      if (question !== null) {
        const buttons = document.createElement('div');
        buttons.innerHTML = '<button id="stay"></button><button id="leave"></button>';
        show(
          root,
          drawPart(question, () => dialogElement(leaveTitleId(surfaces[0]), buttons)),
        );
      }
      loseFocusOfHiddenElement();
      await observersOfPage();
    },
  };
}

function show(root: HTMLElement, element: HTMLElement): void {
  if (!element.isConnected) {
    root.append(element);
    if (element instanceof HTMLDialogElement) {
      element.showModal();
    }
  }
}

const CANNOT_HAVE_FOCUS = '[hidden], [inert], :disabled, dialog:not([open]), dialog:not([open]) *';

function loseFocusOfHiddenElement(): void {
  const focused = document.activeElement as HTMLElement | null;
  if (focused?.closest(CANNOT_HAVE_FOCUS)) {
    focused.blur();
  }
}

/** The callback of a `MutationObserver` runs before the next task. */
export async function observersOfPage(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

/**
 * Gives jsdom the rules of a browser that these specs need: the methods of a native dialog, and an
 * element that cannot have the focus.
 *
 * @returns The function that ends the rules and removes what a spec left in the document.
 *
 * @example
 * beforeEach(startRulesOfBrowser); // Vitest calls the returned function after each spec.
 */
export function startRulesOfBrowser(): () => void {
  const openers = new WeakMap<HTMLDialogElement, Element | null>();
  const { prototype } = HTMLDialogElement;
  prototype.showModal = function () {
    openers.set(this, document.activeElement);
    this.open = true;
    this.tabIndex = -1;
    this.focus();
  };
  prototype.close = function () {
    if (this.open) {
      this.open = false;
      const opener = openers.get(this);
      if (opener?.isConnected && opener !== document.body) {
        (opener as HTMLElement).focus();
      }
      loseFocusOfHiddenElement();
    }
  };
  const { focus } = HTMLElement.prototype;
  HTMLElement.prototype.focus = function (options?: FocusOptions) {
    if (this.isConnected && !this.closest(CANNOT_HAVE_FOCUS)) {
      focus.call(this, options);
    }
  };

  // With no focus before, a browser gives `null` as the element of before, and jsdom the body.
  const removeBody = (event: FocusEvent) => {
    if (event.relatedTarget === document.body) {
      Object.defineProperty(event, 'relatedTarget', { value: null });
    }
  };
  window.addEventListener('focusin', removeBody, true);

  return () => {
    window.removeEventListener('focusin', removeBody, true);
    HTMLElement.prototype.focus = focus;
    document.body.replaceChildren();
  };
}
