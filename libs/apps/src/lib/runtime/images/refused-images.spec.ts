import { describe, expect, it } from 'vitest';
import type { AppCatalog } from '../../catalog/app-catalog.js';
import { openPage } from '../testing/open-page.js';
import { runApp, type RunAppSetup, type TestApp } from '../testing/run-app.js';
import type { ShownForm } from '../testing/show-form.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { button, input, type Json, repeater } from '../testing/widgets.js';

const IMAGE_URL = { type: 'string', format: 'image-url' } as const;
const catalog: AppCatalog = {
  ...CATALOG,
  image: {
    kind: 'display',
    events: [],
    props: { src: IMAGE_URL, small: IMAGE_URL, alt: { type: 'string' } },
  },
};
const CDN = 'https://cdn.example.com';
const TYPED = '4111-1111';

const image = (uid: string, src: Json, more: Json = {}): Json => ({
  kind: 'display',
  type: 'image',
  uid,
  ...more,
  props: { ...(typeof src === 'string' ? { src } : src), ...more.props },
});
/** An image whose server comes from an input. */
const PHOTO = image('photo', '{{ $form.address }}');
const BODY = [input('address'), input('card'), PHOTO];

function openApp(body: Json[] = BODY, more: Json = {}, setup: RunAppSetup = {}): TestApp {
  return runApp(
    { formatVersion: 1, start: 'pages.home', pages: { home: { path: '/', body } }, ...more },
    { ...setup, options: { catalog, ...setup.options } },
  );
}

const srcOf = (page: ShownForm, uid = 'photo') => page.widget(uid).props.src;

describe('the option `imageOrigins` of a running app', () => {
  const OTHER = 'https://other.example';
  const cases: [string, readonly string[] | 'any' | undefined, string, boolean][] = [
    ['no option', undefined, '/photo.png', true],
    ['no option', undefined, `${CDN}/photo.png`, false],
    ['a list', [CDN], '/photo.png', true],
    ['a list', [CDN], `${CDN}/photo.png`, true],
    ['a list', [CDN], `${OTHER}/photo.png`, false],
    ['"any"', 'any', `${OTHER}/photo.png`, true],
  ];

  it.each(cases)('with %s (%j), an address of the document %s', (_name, origins, address, ok) => {
    const create = () =>
      openApp([image('photo', address)], {}, { options: { imageOrigins: origins } });

    if (ok) {
      expect(srcOf(create().page)).toBe(address);
    } else {
      expect(create).toThrow('The image address in prop "src" of widget "photo" is not allowed');
    }
  });

  it.each(cases)('with %s (%j), the computed address %s', (_name, origins, address, ok) => {
    const { page, issues } = openApp(BODY, {}, { options: { imageOrigins: origins } });

    page.type('address', address);

    expect(srcOf(page)).toBe(ok ? address : undefined);
    expect(issues.map(({ code }) => code)).toEqual(ok ? [] : ['ORIGIN_NOT_ALLOWED']);
  });

  it.each(cases)('with %s (%j), the address %s in a page body', (_name, origins, address, ok) => {
    const issues: string[] = [];
    const { runtime, form } = openPage(BODY, {
      catalog,
      imageOrigins: origins,
      onIssue: ({ code }) => issues.push(code),
    });
    runtime.start();

    form.type('address', address);

    expect(srcOf(form)).toBe(ok ? address : undefined);
    expect(issues).toEqual(ok ? [] : ['ORIGIN_NOT_ALLOWED']);
  });
});

describe('a refused image', () => {
  it('gives an issue with the widget, the prop and the allowed origins, and no typed value', () => {
    const { page, issues } = openApp(BODY, {}, { options: { imageOrigins: [CDN] } });

    page.type('address', `https://${TYPED}.evil.example/`);

    expect(issues).toEqual([
      {
        code: 'ORIGIN_NOT_ALLOWED',
        severity: 'error',
        message:
          'The widget "photo" of the page "home" does not load an image, because the computed address in ' +
          `"props.src" is not allowed. Allowed origins: ${CDN}. An address with no origin, such as ` +
          '"/photo.png", and a data: address of an image pass too. This message leaves the address ' +
          'out, because it can have a value that the user typed.',
        path: '/pages/home/body/2',
        page: 'pages.home',
        uid: 'photo',
      },
    ]);
  });

  it('gives one issue for each prop of each widget', () => {
    const both = { src: '{{ $form.address }}', small: '{{ $form.address }}' };
    const { page, issues } = openApp([input('address'), image('photo', both), image('b', both)]);

    page.type('address', `${CDN}/photo.png`);
    page.type('address', `${CDN}/other.png`);

    expect(issues.map(({ uid, message }) => [uid, /props\.\w+/.exec(message)?.[0]])).toEqual([
      ['photo', 'props.src'],
      ['photo', 'props.small'],
      ['b', 'props.src'],
      ['b', 'props.small'],
    ]);
  });

  it('is no error of the widget', () => {
    const { page, widgetErrors } = openApp();

    page.type('address', `${CDN}/photo.png`);

    expect(widgetErrors).toEqual([[]]);
  });

  it('gives one issue while it lasts, and again when it comes back', () => {
    const { page, issues } = openApp();

    page.type('address', `${CDN}/1.png`);
    page.type('address', `${CDN}/2.png`);
    page.type('card', TYPED);
    expect(issues).toHaveLength(1);

    page.type('address', '/photo.png');
    expect(issues).toHaveLength(1);
    page.type('address', `${CDN}/3.png`);
    expect(issues).toHaveLength(2);
  });

  it('is not shown for a value of the first data, before any change', () => {
    const addresses: unknown[] = [];
    const body = [input('address', { defaultValue: `${CDN}/photo.png` }), PHOTO];
    const { runtime, page, issues } = openApp(body, {}, { start: false });
    const [{ store }] = runtime.view.surfaces();
    store.state$.subscribe(() => addresses.push(srcOf(page)));

    runtime.start();

    expect(new Set([...addresses, srcOf(page)])).toEqual(new Set([undefined]));
    expect(issues).toHaveLength(1);
  });

  it('is found in the value for a state', () => {
    const body = [
      input('address'),
      input('size'),
      image('photo', { src: '/small.png', 'src.big': '{{ $form.address }}' }),
    ];
    const { runtime, form } = openPage(body, {
      catalog,
      states: { big: '$form.size === "big"' },
    });
    runtime.start();
    form.type('address', `${CDN}/big.png`);
    expect(srcOf(form)).toBe('/small.png');

    form.type('size', 'big');

    expect(srcOf(form)).toBeUndefined();
  });

  it('is found in each row of a repeater, with one issue for all rows', () => {
    const rows = [{ url: '/a.png' }, { url: `${CDN}/b.png` }, { url: `${CDN}/c.png` }];
    const { page, issues } = openApp([
      repeater('rows', [input('rows.items.url'), image('photo', '{{ $item.url }}')], {
        defaultValue: rows,
      }),
    ]);

    expect([0, 1, 2].map((index) => srcOf(page, `photo[${index}]`))).toEqual([
      '/a.png',
      undefined,
      undefined,
    ]);
    expect(issues.map(({ code, uid }) => [code, uid])).toEqual([['ORIGIN_NOT_ALLOWED', 'photo']]);
  });

  it('ends when its row is gone, so a later one gives an issue again', () => {
    const { page, issues } = openApp([
      repeater('rows', [input('rows.items.url'), image('photo', '{{ $item.url }}')], {
        defaultValue: [{ url: `${CDN}/a.png` }],
      }),
    ]);
    expect(issues).toHaveLength(1);

    page.removeRow('rows', 0);
    // The new row takes the place of the old one, and its address is refused from the start.
    page.type('rows', [{ url: `${CDN}/b.png` }]);

    expect(issues).toHaveLength(2);
  });

  it('ends when the widget is hidden, so it gives an issue again when it is shown', () => {
    const { page, issues } = openApp([
      input('address', { defaultValue: `${CDN}/a.png` }),
      input('off'),
      { ...PHOTO, exclude: { when: '$form.off === "yes"' } },
    ]);
    expect(issues).toHaveLength(1);

    page.type('off', 'yes');
    page.type('off', 'no');

    expect(issues).toHaveLength(2);
  });

  it('is found in a value of a step and in a dialog', () => {
    const { page, dialog, core, issues } = openApp([button('go'), image('photo', '/a.png')], {
      dialogs: { more: { body: [input('address'), image('large', '{{ $form.address }}')] } },
    });

    core.surface(page.view().key)?.setProp('photo', 'src', `${CDN}/b.png`);
    void core.parts.dialogs.open('more', page.view(), {});
    dialog.type('address', `${CDN}/c.png`);

    expect(srcOf(page)).toBeUndefined();
    expect(srcOf(dialog, 'large')).toBeUndefined();
    expect(issues.map(({ page: place, dialog: other, uid }) => [place ?? other, uid])).toEqual([
      ['pages.home', 'photo'],
      ['dialogs.more', 'large'],
    ]);
  });

  it('keeps its issue while another value of the widget has an error', () => {
    const { page, issues } = openApp([
      input('address', { defaultValue: `${CDN}/a.png` }),
      input('alt', { defaultValue: 'A photo' }),
      image('photo', '{{ $form.address }}', { props: { alt: '{{ $form.alt.trim() }}' } }),
    ]);

    page.type('alt', 5);
    page.type('alt', 'Another photo');

    expect(issues.map(({ code }) => code)).toEqual(['ORIGIN_NOT_ALLOWED', 'WIDGET_ERROR']);
  });

  it('gives an issue again when it ended during an error of another value', () => {
    const { page, issues } = openApp([
      input('address', { defaultValue: `${CDN}/a.png` }),
      input('alt', { defaultValue: 'A photo' }),
      image('photo', '{{ $form.address }}', { props: { alt: '{{ $form.alt.trim() }}' } }),
    ]);

    page.type('alt', 5);
    page.type('address', '/a.png');
    page.type('address', `${CDN}/b.png`);

    expect(issues.map(({ code }) => code)).toEqual([
      'ORIGIN_NOT_ALLOWED',
      'WIDGET_ERROR',
      'ORIGIN_NOT_ALLOWED',
    ]);
  });

  it('names the servers of the creation, also after the host changed its list', () => {
    const imageOrigins = [CDN];
    const { page, issues } = openApp(BODY, {}, { options: { imageOrigins } });
    imageOrigins.push('https://later.example');

    page.type('address', 'https://later.example/a.png');

    expect(srcOf(page)).toBeUndefined();
    expect(issues.map(({ message }) => message)).toEqual([
      expect.stringContaining(`Allowed origins: ${CDN}. An address`),
    ]);
  });

  it('is checked for a host that reads the catalog of its own widget with an inner image', () => {
    const own: AppCatalog = {
      ...CATALOG,
      people: {
        kind: 'display',
        events: [],
        props: {
          items: { type: 'array', items: { type: 'object', properties: { photo: IMAGE_URL } } },
        },
      },
    };
    const body = [
      input('address'),
      {
        kind: 'display',
        type: 'people',
        uid: 'team',
        props: { items: "{{ [{ photo: $form.address }, { photo: '/b.png' }] }}" },
      },
    ];
    const { runtime, form } = openPage(body, { catalog: own });
    runtime.start();

    form.type('address', `${CDN}/a.png`);

    expect(form.widget('team').props.items).toEqual([{ photo: undefined }, { photo: '/b.png' }]);
  });
});
