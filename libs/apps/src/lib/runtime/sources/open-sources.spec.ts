import { describe, expect, it } from 'vitest';
import type { AppDocument } from '../../format/app-document.js';
import type { AppState } from '../runtime-core.js';
import { openSourcesOf, sourceOf } from './open-sources.js';

const DOCUMENT: AppDocument = {
  formatVersion: 1,
  start: 'pages.list',
  sources: {
    rows: { request: 'requests.rows', auto: true },
    detail: { request: 'requests.detail' },
    options: { request: 'requests.options' },
  },
  pages: {
    empty: { path: '/', body: [] },
    list: { path: '/list', uses: ['sources.rows', 'sources.options'], body: [] },
    edit: { path: '/edit', uses: ['sources.detail'], draft: { from: 'sources.detail' }, body: [] },
    add: { path: '/add', draft: { from: 'sources.detail' }, body: [] },
  },
  dialogs: {
    pick: { uses: ['sources.rows', 'sources.options'], body: [] },
    ask: { body: [] },
  },
};

/** The use of each source for one page and one dialog. */
function usesOf(page: string, dialog?: string) {
  const state = {
    document: DOCUMENT,
    page: { id: page, key: `${page}-1` },
    dialog: dialog === undefined ? null : { id: dialog, key: `${dialog}-2` },
  } as unknown as AppState;
  return Object.fromEntries(openSourcesOf(state));
}

describe('openSourcesOf', () => {
  it('has the sources of the open page, and only `auto` loads one with no step', () => {
    expect(usesOf('list')).toEqual({
      rows: { openIn: ['list-1'], isDraft: false, isAutomatic: true },
      options: { openIn: ['list-1'], isDraft: false, isAutomatic: false },
    });
  });

  it('loads the source of a draft with no step, also when `uses` does not name it', () => {
    const detail = { isDraft: true, isAutomatic: true };

    expect(usesOf('edit')).toEqual({ detail: { ...detail, openIn: ['edit-1'] } });
    expect(usesOf('add')).toEqual({ detail: { ...detail, openIn: ['add-1'] } });
  });

  it('has one entry for a source of the page and of its dialog', () => {
    expect(usesOf('list', 'pick')).toEqual({
      rows: { openIn: ['list-1', 'pick-2'], isDraft: false, isAutomatic: true },
      options: { openIn: ['list-1', 'pick-2'], isDraft: false, isAutomatic: false },
    });
  });

  it('is empty for a page and a dialog that use no source', () => {
    expect(usesOf('empty')).toEqual({});
    expect(usesOf('empty', 'ask')).toEqual({});
  });
});

describe('sourceOf', () => {
  it('finds a source by its id, and own ids only', () => {
    expect(sourceOf(DOCUMENT, 'rows')).toBe(DOCUMENT.sources?.['rows']);
    expect(sourceOf(DOCUMENT, 'other')).toBeUndefined();
    expect(sourceOf(DOCUMENT, 'constructor')).toBeUndefined();
    expect(sourceOf({ ...DOCUMENT, sources: undefined }, 'rows')).toBeUndefined();
  });
});
