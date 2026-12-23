import { describe, expect, it } from 'vitest';
import type { AppPatchOperation } from './app-operation';
import { applyPatchOperation } from './apply-patch';
import type { Json } from './operations.spec.utils';
import { deepFreeze } from './operations.spec.utils';
import { partsOfPointer } from './parse-pointer';
import { newWorkingCopy, writerOfPlace } from './working-copy';

/** Applies a batch, and gives the operation that wrote each of the places. */
function writersOf(document: Json, operations: AppPatchOperation[], places: string[]): unknown[] {
  const copy = newWorkingCopy(deepFreeze(document));
  operations.forEach((operation, index) => {
    copy.operation = index;
    applyPatchOperation(copy, operation);
  });
  return places.map((place) => writerOfPlace(copy, partsOfPointer(place)));
}

describe('writerOfPlace', () => {
  it('gives nothing for a place that no operation wrote', () => {
    expect(
      writersOf(
        { a: { b: 1 }, c: [1] },
        [{ op: 'add', path: '/a/x', value: 1 }],
        ['', '/a', '/a/b', '/a/y', '/c/0', '/c/7', '/d'],
      ),
    ).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, undefined]);
  });

  it('gives the last operation that wrote the place or the closest value around it', () => {
    expect(
      writersOf(
        { a: {} },
        [
          { op: 'add', path: '/a/b', value: { c: { d: 1 }, e: 1 } },
          { op: 'replace', path: '/a/b/c/d', value: 2 },
          { op: 'add', path: '/a/b/c/f', value: 3 },
          { op: 'replace', path: '/a/b/c/d', value: 4 },
        ],
        ['/a/b', '/a/b/e', '/a/b/c', '/a/b/c/d', '/a/b/c/f', '/a/b/c/missing'],
      ),
    ).toEqual([0, 0, 0, 3, 2, 0]);
  });

  it('gives the operation that removed a key', () => {
    expect(
      writersOf({ a: { b: 1 } }, [{ op: 'remove', path: '/a/b' }], ['/a/b', '/a', '/a/c']),
    ).toEqual([0, undefined, undefined]);
  });

  it('moves the notes of a list with its items', () => {
    expect(
      writersOf(
        { list: ['x', 'y'] },
        [
          { op: 'add', path: '/list/1', value: { a: 1 } },
          { op: 'add', path: '/list/1', value: { b: 1 } },
          { op: 'remove', path: '/list/0' },
        ],
        ['/list/0/b', '/list/1/a', '/list/2', '/list'],
      ),
    ).toEqual([1, 0, undefined, 2]);
  });

  it('counts the note of the list only for the list itself', () => {
    expect(
      writersOf(
        { list: [{ a: 1 }, { b: 1 }] },
        [{ op: 'remove', path: '/list/0' }],
        ['/list', '/list/0', '/list/0/b'],
      ),
    ).toEqual([0, undefined, undefined]);
  });

  it('gives the later operation for a list that was written and then lost an item', () => {
    const places = ['/list', '/list/0'];

    expect(
      writersOf(
        { list: [0] },
        [
          { op: 'replace', path: '/list', value: [1, 2] },
          { op: 'remove', path: '/list/0' },
        ],
        places,
      ),
    ).toEqual([1, 0]);
    expect(
      writersOf(
        { list: [0, 1], x: {} },
        [
          { op: 'remove', path: '/list/0' },
          { op: 'move', from: '/list', path: '/x/list' },
        ],
        ['/x/list'],
      ),
    ).toEqual([1]);
  });

  it('keeps the operation that added a value when another one moves the value', () => {
    expect(
      writersOf(
        { a: {}, b: {} },
        [
          { op: 'add', path: '/a/v', value: { deep: { n: 1 } } },
          { op: 'move', from: '/a/v', path: '/b/w' },
        ],
        ['/b/w', '/b/w/deep', '/b/w/deep/n', '/a/v'],
      ),
    ).toEqual([1, 0, 0, 1]);
  });

  it('keeps the operation that added a value when another one moves a part of the value', () => {
    expect(
      writersOf(
        { a: {}, b: {} },
        [
          { op: 'add', path: '/a/v', value: { deep: { n: 1, m: 1 }, list: [{ n: 1 }] } },
          { op: 'replace', path: '/a/v/deep/m', value: 2 },
          { op: 'move', from: '/a/v/deep', path: '/b/w' },
          { op: 'move', from: '/a/v/list/0', path: '/b/x' },
          { op: 'replace', path: '/b/x/n', value: 2 },
        ],
        ['/b/w', '/b/w/n', '/b/w/m', '/b/x', '/b/x/n', '/b/x/other'],
      ),
    ).toEqual([2, 0, 1, 3, 4, 0]);
  });

  it('gives the last `move` for a value of the old document that was in an added value', () => {
    expect(
      writersOf(
        { a: { old: { n: 1 } }, b: {} },
        [
          { op: 'add', path: '/a/v', value: {} },
          { op: 'move', from: '/a/old', path: '/a/v/old' },
          { op: 'move', from: '/a/v/old', path: '/b/w' },
        ],
        ['/b/w/n'],
      ),
    ).toEqual([2]);
  });

  it('gives the `move` for a value of the old document, and an earlier write inside it', () => {
    expect(
      writersOf(
        { a: { v: { n: 1, m: 1 } }, b: {} },
        [
          { op: 'replace', path: '/a/v/n', value: 2 },
          { op: 'move', from: '/a/v', path: '/b/w' },
        ],
        ['/b/w/n', '/b/w/m'],
      ),
    ).toEqual([0, 1]);
  });

  it('gives the `copy` for every place inside a copied value', () => {
    expect(
      writersOf(
        { a: { v: { n: 1 } } },
        [{ op: 'copy', from: '/a/v', path: '/w' }],
        ['/w/n', '/a/v/n'],
      ),
    ).toEqual([0, undefined]);
  });

  it('gives nothing for a value that an operation replaced with an equal value', () => {
    expect(
      writersOf({ a: { n: 1 } }, [{ op: 'replace', path: '/a', value: { n: 1 } }], ['/a', '/a/n']),
    ).toEqual([undefined, undefined]);
  });

  it.each<[string, Json, AppPatchOperation[], string[], unknown[]]>([
    [
      'the `move` at the new place, and the `replace` inside the value',
      { a: { v: 0 }, b: {} },
      [
        { op: 'replace', path: '/a/v', value: { n: 1 } },
        { op: 'move', from: '/a/v', path: '/b/w' },
      ],
      ['/b/w', '/b/w/n'],
      [1, 0],
    ],
    [
      'the `move` at the new place, and the `copy` inside the value',
      { a: { v: { n: 1 } }, b: {} },
      [
        { op: 'copy', from: '/a/v', path: '/a/c' },
        { op: 'move', from: '/a/c', path: '/b/w' },
      ],
      ['/b/w', '/b/w/n'],
      [1, 0],
    ],
    [
      'the writer of each key after a `move` of the object',
      { a: {}, b: {} },
      [
        { op: 'add', path: '/a/v', value: { n: 1, m: 1 } },
        { op: 'replace', path: '/a/v/n', value: 2 },
        { op: 'move', from: '/a/v', path: '/b/w' },
      ],
      ['/b/w/m', '/b/w/n'],
      [0, 1],
    ],
    [
      'the `add` of each item that is a text',
      { list: ['x'] },
      [
        { op: 'add', path: '/list/0', value: 'a' },
        { op: 'add', path: '/list/0', value: 'b' },
      ],
      ['/list/0', '/list/1', '/list/2'],
      [1, 0, undefined],
    ],
    [
      'the `add` of an item for the list itself',
      { list: ['x'] },
      [{ op: 'add', path: '/list/-', value: 'y' }],
      ['/list'],
      [0],
    ],
    [
      'nothing for a list beside a new key',
      { a: { list: [1] } },
      [{ op: 'add', path: '/a/x', value: 1 }],
      ['/a/list'],
      [undefined],
    ],
    [
      'the `add` of a list for the list itself',
      {},
      [{ op: 'add', path: '/list', value: [1] }],
      ['/list'],
      [0],
    ],
  ])('gives %s', (_name, document, operations, places, writers) => {
    expect(writersOf(document, operations, places)).toEqual(writers);
  });
});
