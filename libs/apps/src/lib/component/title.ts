import type { AppRuntimeView } from '../runtime/app-runtime-view.js';
import type { RootPart } from './root-part.js';

/** The title of one app. Two components can show one runtime while a host moves it. */
type AppTitle = { componentCount: number; title: string | undefined };

/** The titles that the apps of one web page want. The last one that changed is on the screen. */
type DocumentTitle = {
  /** The title that the document had before the apps, or that the host wrote after that. */
  titleOfHost: string;
  /** What the document gave after the last write, because the browser removes extra spaces. */
  written: string | undefined;
  /** The app of the last write is the last one. */
  readonly apps: Map<AppRuntimeView, AppTitle>;
};

const documentTitles = new WeakMap<Document, DocumentTitle>();

/**
 * Writes the title of the page into the title of the document. A page with no title gives the
 * document the title of the host back, or the title of another app that is still in the web page.
 *
 * @param root - The root element of the component.
 * @param view - The view of the runtime.
 * @returns The part. The end of the last component of the runtime gives the title back too.
 */
export function followTitle(root: HTMLElement, view: AppRuntimeView): RootPart {
  const { ownerDocument } = root;
  const shared: DocumentTitle = documentTitles.get(ownerDocument) ?? {
    titleOfHost: '',
    written: undefined,
    apps: new Map(),
  };
  documentTitles.set(ownerDocument, shared);
  const app = shared.apps.get(view) ?? { componentCount: 0, title: undefined };
  shared.apps.set(view, app);
  app.componentCount += 1;
  let isEnded = false;

  function write(title: string): void {
    ownerDocument.title = title;
    shared.written = ownerDocument.title;
  }

  function show(title: string): void {
    if (ownerDocument.title !== shared.written) {
      shared.titleOfHost = ownerDocument.title;
    }
    app.title = title;
    // The map keeps the order, so the app of the last write moves to the end.
    shared.apps.delete(view);
    shared.apps.set(view, app);
    write(title);
  }

  function giveBack(): void {
    if (app.title === undefined) {
      return;
    }
    app.title = undefined;
    const others = Array.from(shared.apps.values()).filter(({ title }) => title !== undefined);
    // The host can have written a title of its own in the meantime.
    if (ownerDocument.title === shared.written) {
      write(others.at(-1)?.title ?? shared.titleOfHost);
    }
    if (others.length === 0) {
      shared.written = undefined;
    }
  }

  return {
    update() {
      // A title with data of a source is empty while the source loads.
      const title = view.documentTitle()?.trim() || undefined;
      if (title === undefined) {
        giveBack();
      } else if (title !== app.title) {
        show(title);
      }
    },
    end() {
      if (isEnded) {
        return;
      }
      isEnded = true;
      app.componentCount -= 1;
      if (app.componentCount === 0) {
        giveBack();
        shared.apps.delete(view);
      }
    },
  };
}
