import type { AppRuntimeView } from '../runtime/app-runtime-view.js';
import type { RootPart } from './root-part.js';

/** An SVG can have its links with this older attribute. */
const XLINK = 'http://www.w3.org/1999/xlink';

/**
 * Gives a normal click on a link to the runtime. When the address is a page of the app, the app
 * opens it and the browser does not. Each other click goes to the browser.
 *
 * @param root - The root element of the component.
 * @param view - The view of the runtime.
 * @returns The part.
 */
export function followLinks(root: HTMLElement, view: AppRuntimeView): RootPart {
  // At the root, so that each widget got the click before and could call `preventDefault()`.
  const onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || !isPlainClick(event)) {
      return;
    }
    const link = linkOf(event, root);
    if (link === undefined || !opensInPlace(link)) {
      return;
    }
    if (view.openAddress(addressOf(link) ?? '')) {
      event.preventDefault();
    }
  };
  root.addEventListener('click', onClick);

  return {
    update: () => undefined,
    end: () => root.removeEventListener('click', onClick),
  };
}

/** With a modifier key, the browser opens a new tab or window, or it downloads the page. */
function isPlainClick({ button, metaKey, ctrlKey, shiftKey, altKey }: MouseEvent): boolean {
  return button === 0 && !metaKey && !ctrlKey && !shiftKey && !altKey;
}

/** The path of the event also has the elements inside the shadow root of an own widget. */
function linkOf(event: MouseEvent, root: HTMLElement): Element | undefined {
  const path = event.composedPath();
  return path
    .slice(0, path.indexOf(root))
    .find((target): target is Element => isLink(target as Element));
}

/** A shadow root is in the path too, and it has no `localName`. */
const isLink = (element: Element): boolean =>
  ['a', 'area'].includes(element.localName) && addressOf(element) !== null;

const addressOf = (link: Element): string | null =>
  link.getAttribute('href') ?? link.getAttributeNS(XLINK, 'href');

function opensInPlace(link: Element): boolean {
  const target = link.getAttribute('target') ?? '';
  return !link.hasAttribute('download') && (target === '' || target.toLowerCase() === '_self');
}
