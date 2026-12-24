import type { AppSurfaceView } from '../runtime/app-runtime-view.js';

// Each id of a widget starts with the name of its form. These ids start with another text, so a
// widget with the name `title` cannot have the same id.

/**
 * Gives the DOM id of the title of a dialog.
 *
 * @param surface - The dialog.
 * @returns The id. It is unique in the web page when each form has another name.
 */
export function dialogTitleId(surface: AppSurfaceView): string {
  return `gui-app-title-${surface.store.getState().formName}`;
}

/**
 * Gives the DOM id of the title of the question about unsaved changes.
 *
 * @param page - The page with the changes.
 * @returns The id. It is different from the one of {@link dialogTitleId}.
 */
export function leaveTitleId(page: AppSurfaceView): string {
  return `gui-app-leave-${page.store.getState().formName}`;
}
