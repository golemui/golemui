import { describe, expect, it, vi } from 'vitest';
import type { AppCatalog } from '../../catalog/app-catalog.js';
import { runApp } from '../testing/run-app.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { button, input, repeater } from '../testing/widgets.js';
import { createLinkProps } from './link-props.js';
import { createMemoryRouter } from './routers.js';

const LINK_URL = { type: 'string', format: 'link-url' } as const;
const catalog: AppCatalog = {
  ...CATALOG,
  link: { kind: 'action', events: ['click'], props: { href: LINK_URL, icon: { type: 'string' } } },
  menu: {
    kind: 'action',
    events: ['click'],
    props: {
      home: { $ref: '#/$defs/address' },
      help: { anyOf: [{ type: 'null' }, { $ref: '#/$defs/address' }] },
      pages: { type: 'array', items: LINK_URL },
      logo: { type: 'string', format: 'image-url' },
    },
    $defs: { address: LINK_URL },
  },
  plain: { kind: 'action', events: ['click'] },
};
const crm = (address: string) => `/crm${address}`;

describe('the props with the address of a link', () => {
  const changeProp = createLinkProps(catalog, crm);

  it.each([
    ['link', 'href'],
    ['menu', 'home'],
    ['menu', 'help'],
  ])('are changed for %s.%s', (widgetType, prop) => {
    expect(changeProp(widgetType, prop, '/customers')).toBe('/crm/customers');
  });

  it.each([
    ['link', 'icon'],
    ['link', 'nothing'],
    ['menu', 'logo'],
    ['menu', 'pages'],
    ['plain', 'href'],
    ['unknown', 'href'],
    ['constructor', 'name'],
    ['__proto__', 'href'],
  ])('are not changed for %s.%s', (widgetType, prop) => {
    expect(changeProp(widgetType, prop, '/customers')).toBe('/customers');
  });

  it('keep a value that is no text', () => {
    const list = ['/customers'];

    expect(changeProp('link', 'href', list)).toBe(list);
    expect(changeProp('link', 'href', undefined)).toBeUndefined();
    expect(changeProp('link', 'href', null)).toBeNull();
  });
});

describe('a link in a running app', () => {
  const link = (uid: string, href: string) => ({
    kind: 'action',
    type: 'link',
    uid,
    label: uid,
    props: { href },
  });
  const openLinks = (hrefOf: ((address: string) => string) | undefined, start = true) =>
    runApp(
      {
        formatVersion: 1,
        start: 'pages.home',
        pages: {
          home: {
            path: '/',
            body: [
              input('id'),
              link('fixed', '/items/1'),
              link('computed', '/items/{{ $form.id }}'),
              link('outside', 'https://example.com/items/1'),
              repeater('rows', [link('row', '/items/{{ $item.id }}')], {
                defaultValue: [{ id: 'a' }, { id: 'b' }],
              }),
            ],
          },
          item: { path: '/items/:id', body: [button('back')] },
        },
      },
      { start, options: { catalog, router: { ...createMemoryRouter('/'), hrefOf } } },
    );

  it('shows the address of `hrefOf` for a page of the app, also before the start', () => {
    const { page } = openLinks(crm, false);
    page.type('id', '7');

    expect(page.widget('fixed').props.href).toBe('/crm/items/1');
    expect(page.widget('computed').props.href).toBe('/crm/items/7');
    expect(page.widget('outside').props.href).toBe('https://example.com/items/1');
    const rows = page.uids().filter((uid) => uid.startsWith('row') && uid !== 'rows');
    const addresses = rows.map((uid) => page.widget(uid)?.props?.href).filter(Boolean);
    expect(addresses).toEqual(['/crm/items/a', '/crm/items/b']);
  });

  it('shows the address of the document for a router with no `hrefOf`', () => {
    const { page } = openLinks(undefined);

    expect(page.widget('fixed').props.href).toBe('/items/1');
  });

  it('changes the value of a step `formProp` too', () => {
    const { page, core } = openLinks(crm);

    core.surface(page.view().key)?.setProp('fixed', 'href', '/items/2');

    expect(page.widget('fixed').props.href).toBe('/crm/items/2');
  });

  it('asks the router one time for each address, and not at each key press', () => {
    const hrefOf = vi.fn(crm);
    const { page } = openLinks(hrefOf);
    page.type('id', '7');
    hrefOf.mockClear();

    page.type('id', '8');
    page.type('id', '7');

    expect(hrefOf.mock.calls).toEqual([['/items/8']]);
  });
});
