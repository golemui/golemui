import { describe, expect, it, vi } from 'vitest';
import type { AppCatalog, AppPropShape } from '../../catalog/app-catalog.js';
import { createPropChange } from './change-props.js';
import { createImageProps } from './image-props.js';

const IMAGE_URL = { type: 'string', format: 'image-url' } as const;
const PERSON: AppPropShape = {
  type: 'object',
  properties: { name: { type: 'string' }, photo: IMAGE_URL },
};
const catalog: AppCatalog = {
  image: { kind: 'display', events: [], props: { src: IMAGE_URL, alt: { type: 'string' } } },
  people: {
    kind: 'display',
    events: [],
    props: {
      list: { type: 'array', items: PERSON },
      named: { $ref: '#/$defs/person' },
      either: { anyOf: [IMAGE_URL, PERSON, { type: 'array', items: IMAGE_URL }] },
      byName: { type: 'object', additionalProperties: IMAGE_URL },
      byTeam: { type: 'object', additionalProperties: { type: 'array', items: PERSON } },
      photoOrNames: { anyOf: [IMAGE_URL, { type: 'array', items: { type: 'string' } }] },
    },
    $defs: { person: PERSON },
  },
  link: { kind: 'action', events: [], props: { href: { type: 'string', format: 'link-url' } } },
  both: {
    kind: 'action',
    events: [],
    props: { address: { anyOf: [IMAGE_URL, { type: 'string', format: 'link-url' }] } },
  },
};
const CDN = 'https://cdn.example.com';
const EVIL = 'https://evil.example/?card=4111';

function checkWith(origins: readonly string[] = [CDN]) {
  const note = vi.fn();
  const changeProp = createImageProps(catalog, origins);
  const change = (widgetType: string, propName: string, value: unknown) =>
    changeProp(widgetType, propName, value, 'photo', note);
  return { change, note };
}

describe('the check of a computed image address', () => {
  it.each([
    '/photo.png',
    'photo.png',
    '',
    `${CDN}/photo.png`,
    'HTTPS://CDN.example.com:443/photo.png',
    '//cdn.example.com/photo.png',
    'data:image/png;base64,AAAA',
    `${CDN}/{{ $form.id }}.png`,
  ])('keeps %j', (address) => {
    const { change, note } = checkWith();

    expect(change('image', 'src', address)).toBe(address);
    expect(note.mock.calls).toEqual([['photo', 'src', false]]);
  });

  it.each([
    EVIL,
    '//evil.example/photo.png',
    '/\\evil.example/photo.png',
    'ht\ntps://evil.example/photo.png',
    ' https://evil.example/photo.png',
    'http://cdn.example.com/photo.png',
    'https://cdn.example.com.evil.example/photo.png',
    'https://cdn.example.com@evil.example/photo.png',
    'https:/evil.example/photo.png',
    'data:text/html,photo',
    'blob:https://cdn.example.com/1',
    'javascript:photo',
    'https://cdn{{.example.com/photo.png',
  ])('takes %j out', (address) => {
    const { change, note } = checkWith();

    expect(change('image', 'src', address)).toBeUndefined();
    expect(note.mock.calls).toEqual([['photo', 'src', true]]);
  });

  it.each(['https:/{{@evil.example/', '{{', 'https://{{ 1 }}.evil.example/', 'data:{{,photo'])(
    'reads a "{{" in the result of an expression as a part of the address %j',
    (address) => {
      const { change } = checkWith();

      expect(change('image', 'src', address)).toBe(address === '{{' ? address : undefined);
    },
  );

  it('refuses every other server for a host with no origin', () => {
    const { change } = checkWith([]);

    expect(change('image', 'src', `${CDN}/photo.png`)).toBeUndefined();
    expect(change('image', 'src', '/photo.png')).toBe('/photo.png');
  });

  it.each([undefined, null])('keeps %s, because it is no address', (value) => {
    const { change, note } = checkWith();

    expect(change('image', 'src', value)).toBe(value);
    expect(note.mock.calls).toEqual([['photo', 'src', false]]);
  });

  it.each([
    ['a list', ['https://evil.example/a.png']],
    ['an object with its own text', { toString: () => EVIL }],
    [
      'an object with no text',
      {
        toString: () => {
          throw new Error('no text');
        },
      },
    ],
  ])('refuses the text of %s', (_name, value) => {
    expect(checkWith().change('image', 'src', value)).toBeUndefined();
  });

  it.each([
    ['its own `valueOf`', { valueOf: () => EVIL, toString: 'photo' }],
    ['its own `Symbol.toPrimitive`', { [Symbol.toPrimitive]: () => EVIL }],
    ['a `toString` in its prototype', Object.create({ toString: () => EVIL })],
    ['the class of an address', new URL(EVIL)],
  ])('refuses the text of an object with %s', (_name, value) => {
    const photo = checkWith().change('image', 'src', value);

    expect(String(photo)).not.toContain('evil.example');
  });

  it('keeps an object with no text of its own', () => {
    const { change, note } = checkWith();
    const value = { photo: EVIL };

    expect(change('image', 'src', value)).toBe(value);
    expect(note.mock.calls).toEqual([['photo', 'src', false]]);
  });

  it.each([false, 0, 5n])('keeps the value %s, whose text names no server', (value) => {
    const { change, note } = checkWith();

    expect(change('image', 'src', value)).toBe(value);
    expect(note.mock.calls).toEqual([['photo', 'src', false]]);
  });

  it('gives the widget the text that it checked, and not the object', () => {
    const toString = vi.fn(() => EVIL).mockReturnValueOnce('/photo.png');

    expect(checkWith().change('image', 'src', { toString })).toBe('/photo.png');
    expect(toString).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['image', 'alt'],
    ['image', 'nothing'],
    ['link', 'href'],
    ['unknown', 'src'],
    ['constructor', 'name'],
    ['__proto__', 'src'],
    ['image', '__proto__'],
  ])('does not read %s.%s', (widgetType, propName) => {
    const { change, note } = checkWith();

    expect(change(widgetType, propName, EVIL)).toBe(EVIL);
    expect(note).not.toHaveBeenCalled();
  });
});

describe('the check of an image inside a value', () => {
  it('takes only the refused address out of a list of objects', () => {
    const { change, note } = checkWith();
    const people = [
      { name: 'Ada', photo: '/ada.png' },
      { name: EVIL, photo: EVIL },
    ];

    expect(change('people', 'list', people)).toEqual([
      { name: 'Ada', photo: '/ada.png' },
      { name: EVIL, photo: undefined },
    ]);
    expect(people[1].photo).toBe(EVIL);
    expect(note.mock.calls).toEqual([['photo', 'list', true]]);
  });

  it.each<[string, unknown, unknown]>([
    ['named', { photo: EVIL }, { photo: undefined }],
    ['either', EVIL, undefined],
    ['either', { photo: EVIL }, { photo: undefined }],
    ['either', { toString: () => EVIL, name: 5 }, undefined],
    ['byTeam', { a: [{ photo: EVIL, name: 'Ada' }] }, { a: [{ name: 'Ada' }] }],
    ['either', [EVIL, '/a.png'], [undefined, '/a.png']],
    ['byName', { ada: EVIL, bob: '/b.png' }, { ada: undefined, bob: '/b.png' }],
  ])('reads the shape of the prop "%s"', (propName, value, expected) => {
    expect(checkWith().change('people', propName, value)).toEqual(expected);
  });

  it.each([
    [
      { photo: EVIL, name: 5 },
      { photo: undefined, name: 5 },
    ],
    [
      [EVIL, 5],
      [undefined, 5],
    ],
  ])(
    'reads the value %j, which fits no branch of a union, with every branch',
    (value, expected) => {
      expect(checkWith().change('people', 'either', value)).toEqual(expected);
    },
  );

  it('reads each item of a list that is neither an address nor a right list of names', () => {
    const { change } = checkWith();

    expect(change('people', 'photoOrNames', [EVIL, 5])).toEqual([undefined, 5]);
    expect(change('people', 'photoOrNames', ['Ada', 'Bob'])).toEqual(['Ada', 'Bob']);
  });

  it('reads the key `__proto__` as a key of the data', () => {
    const value = JSON.parse(`{ "__proto__": "${EVIL}", "bob": "/b.png" }`);

    const changed = checkWith().change('people', 'byName', value) as object;

    expect(Object.entries(changed)).toEqual([
      ['__proto__', undefined],
      ['bob', '/b.png'],
    ]);
    expect(Object.getPrototypeOf(changed)).toBe(Object.prototype);
  });

  it('gives the widget no address that stands in the prototype of an object', () => {
    const person = Object.create({ photo: EVIL }, { name: { value: 'Ada', enumerable: true } });

    const [changed] = checkWith().change('people', 'list', [person]) as { photo?: string }[];

    expect(changed).toEqual({ name: 'Ada' });
    expect(changed.photo).toBeUndefined();
  });

  it('reads the keys of an object with its own text', () => {
    const person = { toString: () => 'Ada', photo: EVIL };

    expect(checkWith().change('people', 'named', person)).toHaveProperty('photo', undefined);
  });

  it('gives the same object when it changes nothing', () => {
    class Person {
      name = 'Bob';
      photo = '/bob.png';
      greet() {
        return `I am ${this.name}`;
      }
    }
    const people = [{ name: 'Ada', photo: '/ada.png' }, new Person(), Number.NaN];

    expect(checkWith().change('people', 'list', people)).toBe(people);
  });
});

describe('the one function for the computed props of a form', () => {
  const changeLink = (_type: string, _name: string, value: unknown) =>
    value === '/evil' ? EVIL : value;

  it('changes nothing for a host that allows each server and has no link', () => {
    expect(createPropChange(catalog, undefined)).toBeUndefined();
  });

  it('only changes the links for a host that allows each server', () => {
    const changeProp = createPropChange(catalog, undefined, changeLink);

    expect(changeProp?.('image', 'src', '/evil', 'photo', vi.fn())).toBe(EVIL);
  });

  it('checks the images of a page body, which has no links of an app', () => {
    const changeProp = createPropChange(catalog, []);

    expect(changeProp?.('image', 'src', EVIL, 'photo', vi.fn())).toBeUndefined();
  });

  it('checks the image after it wrote the address of the link', () => {
    const changeProp = createPropChange(catalog, [], changeLink);

    expect(changeProp?.('both', 'address', '/evil', 'photo', vi.fn())).toBeUndefined();
    expect(changeProp?.('both', 'address', '/good', 'photo', vi.fn())).toBe('/good');
  });
});
