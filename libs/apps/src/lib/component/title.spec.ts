// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { handWrittenRuntime } from './hand-written-view.spec.utils';
import { followTitle } from './title';

const root = document.createElement('div');

function followedTitle(documentTitle?: string, runtime = handWrittenRuntime({ documentTitle })) {
  const part = followTitle(root, runtime.view);
  runtime.view.subscribe(() => part.update());
  part.update();
  return {
    runtime,
    show: (title: string | undefined) => runtime.change({ documentTitle: title }),
    end: () => part.end(),
  };
}

describe('followTitle', () => {
  beforeEach(() => {
    document.title = 'Shop';
  });

  it('writes the title of the page, and gives the title of before back at the end', () => {
    const title = followedTitle('Customers');
    expect(document.title).toBe('Customers');

    title.show('Ada Lovelace');
    expect(document.title).toBe('Ada Lovelace');

    title.end();
    expect(document.title).toBe('Shop');
  });

  it.each([undefined, '', '  '])('writes no title for %j', (empty) => {
    const title = followedTitle(empty);
    expect(document.title).toBe('Shop');

    title.show('Customers');
    title.show(empty);
    expect(document.title).toBe('Shop');

    title.show('Orders');
    title.end();
    expect(document.title).toBe('Shop');
  });

  it('gives the title back when the browser changed its spaces', () => {
    const title = followedTitle('  Ada   Lovelace ');
    expect(document.title).toBe('Ada Lovelace');

    title.end();

    expect(document.title).toBe('Shop');
  });

  it('keeps a title that somebody else wrote in the meantime', () => {
    const title = followedTitle('Customers');
    document.title = 'Chat (1)';

    title.end();

    expect(document.title).toBe('Chat (1)');
  });

  it('does not write the same title again over the title of somebody else', () => {
    const title = followedTitle('Customers');
    document.title = 'Chat (1)';

    title.show('Customers');
    expect(document.title).toBe('Chat (1)');

    title.show('Orders');
    expect(document.title).toBe('Orders');
    title.end();
    // The title of the host is the last one that it wrote.
    expect(document.title).toBe('Chat (1)');
  });

  it('gives the title of before back after a second start', () => {
    followedTitle('Customers').end();
    const title = followedTitle('Customers');
    expect(document.title).toBe('Customers');

    title.end();

    expect(document.title).toBe('Shop');
  });

  it('stays when the runtime moves to another component that starts first', () => {
    const first = followedTitle('Customers');
    const second = followedTitle(undefined, first.runtime);

    first.end();
    first.end();
    expect(document.title).toBe('Customers');
    second.show('Ada Lovelace');
    expect(document.title).toBe('Ada Lovelace');

    second.end();
    expect(document.title).toBe('Shop');
  });

  describe('with two apps in one web page', () => {
    it('shows the title that changed last, and gives the title of the host back after both', () => {
      const first = followedTitle('List');
      const second = followedTitle('Detail');
      expect(document.title).toBe('Detail');
      first.show('List of Ada');
      expect(document.title).toBe('List of Ada');
      second.show('Detail of Ada');

      first.end();
      expect(document.title).toBe('Detail of Ada');

      second.end();
      expect(document.title).toBe('Shop');
    });

    it('gives the title of the other app back when the last one ends or has no title', () => {
      const first = followedTitle('List');
      const second = followedTitle('Detail');

      second.show(undefined);
      expect(document.title).toBe('List');
      second.show('Detail');
      second.end();
      expect(document.title).toBe('List');

      first.end();
      expect(document.title).toBe('Shop');
    });
  });

  it('does nothing at a second end', () => {
    const title = followedTitle('Customers');
    title.end();
    document.title = 'Customers';

    title.end();

    expect(document.title).toBe('Customers');
  });
});
