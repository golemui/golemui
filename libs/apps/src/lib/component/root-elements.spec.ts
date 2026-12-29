// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handWrittenSurface } from './hand-written-view.spec.utils';
import {
  findDialog,
  focusedElementOf,
  focusPlaceOf,
  messagesElementOf,
  surfaceElementOf,
} from './root-elements';

const page = handWrittenSurface([], { id: 'orders' });
const dialog = handWrittenSurface([], { id: 'rename', kind: 'dialog' });

const dialogHtml = (name: string, surfaceId: string) =>
  `<dialog aria-labelledby="gui-app-title-${name}">
    <div id="${surfaceId}" class="gui-app-surface" data-kind="dialog"></div>
  </dialog>`;

describe('the elements of a component', () => {
  let root: HTMLElement;

  beforeEach(() => {
    root = document.createElement('div');
    document.body.append(root);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('finds the page and the dialog, and none of an app inside or beside it', () => {
    const inside = `<div>${dialogHtml('about', 'inside')}</div>`;
    document.body.insertAdjacentHTML('afterbegin', dialogHtml('rename', 'beside'));
    root.innerHTML = `
      <div id="page" class="gui-app-surface" data-kind="page">${inside}</div>
      ${dialogHtml('rename', 'own')}`;

    expect(surfaceElementOf(root, page)?.id).toBe('page');
    expect(surfaceElementOf(root, dialog)?.id).toBe('own');
    expect(findDialog(root, 'gui-app-title-rename')).toBe(root.lastElementChild);
  });

  it('finds nothing before the component draws', () => {
    expect(surfaceElementOf(root, page)).toBeUndefined();
    expect(surfaceElementOf(root, dialog)).toBeUndefined();
    expect(findDialog(root, 'gui-app-title-rename')).toBeUndefined();
  });

  it('finds the own element for the messages, and else the root', () => {
    expect(messagesElementOf(root)).toBe(root);
    root.innerHTML = `
      <div><div class="gui-app-messages"></div></div>
      <div id="own" class="gui-app-messages"></div>`;

    expect(messagesElementOf(root).id).toBe('own');
  });

  describe('the focus', () => {
    const addInput = (parent: Node) => {
      const input = document.createElement('input');
      parent.appendChild(input);
      return input;
    };

    it('is in the app, outside of it or nowhere', () => {
      expect(focusPlaceOf(root)).toBe('nowhere');
      expect(focusedElementOf(root)).toBeUndefined();

      const own = addInput(root);
      own.focus();
      expect(focusPlaceOf(root)).toBe('inApp');
      expect(focusedElementOf(root)).toBe(own);

      addInput(document.body).focus();
      expect(focusPlaceOf(root)).toBe('outsideApp');
      expect(focusedElementOf(root)).toBeUndefined();
    });

    it('is nowhere when an element around the app has it', () => {
      const main = document.createElement('main');
      main.tabIndex = -1;
      document.body.append(main);
      main.append(root);
      main.focus();
      expect(focusPlaceOf(root)).toBe('nowhere');

      const host = document.createElement('div');
      document.body.append(host);
      host.attachShadow({ mode: 'open' }).append(main);
      main.focus();
      expect(focusPlaceOf(root)).toBe('nowhere');
    });

    it('is found inside a shadow root', () => {
      const host = document.createElement('div');
      document.body.append(host);
      const shadow = host.attachShadow({ mode: 'open' });
      shadow.append(root);
      expect(focusPlaceOf(root)).toBe('nowhere');

      const own = addInput(root);
      own.focus();
      expect(focusPlaceOf(root)).toBe('inApp');
      expect(focusedElementOf(root)).toBe(own);

      addInput(shadow).focus();
      expect(focusPlaceOf(root)).toBe('outsideApp');

      addInput(document.body).focus();
      expect(focusPlaceOf(root)).toBe('outsideApp');
    });

    it('is outside of an app in an iframe while the user works in the page around it', () => {
      addInput(root).focus();
      vi.spyOn(window, 'parent', 'get').mockReturnValue({} as Window);
      const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
      expect(focusPlaceOf(root)).toBe('outsideApp');

      hasFocus.mockReturnValue(true);
      expect(focusPlaceOf(root)).toBe('inApp');
    });

    it('stays in an app with no iframe when the window has no focus', () => {
      addInput(root).focus();
      vi.spyOn(document, 'hasFocus').mockReturnValue(false);

      expect(focusPlaceOf(root)).toBe('inApp');
    });
  });
});
