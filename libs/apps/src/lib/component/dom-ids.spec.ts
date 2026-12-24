import { describe, expect, it } from 'vitest';
import { dialogTitleId, leaveTitleId } from './dom-ids';
import { handWrittenSurface } from './hand-written-view.spec.utils';

// In an app the name of the form has the name of the app before the id of the page or dialog.
const { store } = handWrittenSurface([], { id: 'crm-confirmDelete' });
const surface = handWrittenSurface([], { id: 'confirmDelete', store });

describe('the DOM ids of the component', () => {
  it('gives the title of a dialog an id with the name of its form', () => {
    expect(dialogTitleId({ ...surface, kind: 'dialog' })).toBe('gui-app-title-crm-confirmDelete');
  });

  it('gives the title of the leave question an id with the name of the form of the page', () => {
    expect(leaveTitleId(surface)).toBe('gui-app-leave-crm-confirmDelete');
  });
});
