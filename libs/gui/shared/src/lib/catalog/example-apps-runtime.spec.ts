import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type AppWidget, redactSensitive } from '@golemui/apps';
import type { AppHostEvent, AppRequest, AppRuntimeIssue, AppToast } from '@golemui/apps/runtime';
import { createAppRuntime, createMemoryRouter, createPageRuntime } from '@golemui/apps/runtime';
import { FormContext, type FormEvent, widgetViewModel } from '@golemui/core';
import { instancesByUid } from '@golemui/core/internals';
import { initValidators } from '@golemui/gui-validators';
import { describe, expect, it } from 'vitest';
import { guiCatalog } from './gui-catalog.generated';

// `@golemui/apps` holds the examples and knows no widget set, so this spec reads them by path.
const FIXTURES_DIRECTORY = join(__dirname, '../../../../../apps/src/lib/fixtures/valid');

type JsonObject = { [key: string]: unknown };
type Runtime = Pick<ReturnType<typeof createAppRuntime>, 'view'>;

/** Does what the form component of a framework does, with no DOM. `index` 1 is the dialog. */
function shownForm({ view }: Runtime, index = 0) {
  const surface = () => view.surfaces()[index];
  const widget = (uid: string) => widgetViewModel(surface().store.getState(), uid).widget as any;
  const withContext = (act: (context: FormContext<never>) => void) => {
    const context = new FormContext<never>();
    context.store = surface().store;
    const { key } = surface();
    const events = context.events$.subscribe((event: FormEvent) =>
      view.handleFormEvent(key, event),
    );
    const submits = context.submit$.subscribe(() => view.handleFormSubmit(key));
    act(context);
    events.unsubscribe();
    submits.unsubscribe();
  };
  const send = (uid: string, event: string, detail?: unknown) => {
    const source = instancesByUid(surface().store.getState().instances).get(uid)?.source;
    withContext((context) => context.emitEvent(event as never, source as never, detail));
  };
  return {
    widget,
    send,
    type(uid: string, value: unknown) {
      const payload = { path: widget(uid).path, data: value };
      surface().store.dispatch({ type: 'SET_WIDGET_DATA', payload });
      send(uid, 'change');
    },
    /** Picks the row of a record in the table `list`. */
    openRecord(id: string) {
      const rows: JsonObject[] = widget('list').props.rows;
      const index = rows.findIndex((row) => row['id'] === id);
      send('list', 'click', { row: rows[index], index });
    },
    submit: () => withContext((context) => context.emitSubmitEvent()),
  };
}

/** A server with one collection, which the requests of an example app read and change. */
function serverOf(collection: string, recordName: string, records: JsonObject[]) {
  const find = (id: unknown) => records.find((record) => record['id'] === id);
  // The app counts a request as a save of the page when it changes the record of the page.
  const invalidates = [`${collection}.get`];
  const requests: { [id: string]: AppRequest } = {
    [`${collection}.list`]: {
      readOnly: true,
      run: ({ category = 'all' }) =>
        records.filter((record) => category === 'all' || record['category'] === category),
    },
    [`${collection}.get`]: { readOnly: true, run: ({ id }) => find(id) },
    [`${collection}.update`]: {
      invalidates,
      run: ({ id, [recordName]: change }) => Object.assign(find(id) ?? {}, change),
    },
    [`${collection}.delete`]: {
      run: ({ id }) =>
        void records.splice(
          records.findIndex((record) => record['id'] === id),
          1,
        ),
    },
    [`${collection}.adjustStock`]: {
      invalidates,
      run({ id, change }) {
        const record = find(id) ?? {};
        record['stock'] = Number(record['stock']) + Number(change);
      },
    },
  };
  return { records, requests };
}

const customersServer = () =>
  serverOf('customers', 'customer', [
    { id: 'c1', name: 'Ada', email: 'ada@example.com', type: 'person' },
    { id: 'c2', name: 'Bob', email: 'bob@example.com', type: 'person' },
  ]);
const productsServer = () =>
  serverOf('products', 'product', [
    { id: 'p1', name: 'Hammer', sku: 'H-1', price: 12, stock: 5, category: 'tools' },
    { id: 'p2', name: 'Spade', sku: 'S-1', price: 20, stock: 2, category: 'garden' },
  ]);

function startExample(name: string, { requests, records }: ReturnType<typeof serverOf>) {
  const issues: AppRuntimeIssue[] = [];
  const toasts: AppToast[] = [];
  const router = createMemoryRouter('/');
  const runtime = createAppRuntime(
    JSON.parse(readFileSync(join(FIXTURES_DIRECTORY, `${name}.json`), 'utf8')),
    {
      catalog: guiCatalog,
      validator: initValidators(),
      requests,
      router,
      onIssue: (issue) => issues.push(issue),
      onToast: (toast) => toasts.push(toast),
    },
  );
  runtime.start();
  return {
    runtime,
    records,
    page: shownForm(runtime),
    dialog: shownForm(runtime, 1),
    issues,
    texts: () => toasts.map(({ text }) => text),
    address: () => router.location(),
  };
}

describe('the example apps in the runtime with guiCatalog', () => {
  it.each(['example-customers', 'example-customers-server', 'example-customers-email-dialog'])(
    '%s opens a customer, changes it and saves it',
    async (name) => {
      const app = startExample(name, customersServer());
      await app.runtime.idle();
      expect(app.page.widget('list').props.rows).toHaveLength(2);

      app.page.openRecord('c2');
      await app.runtime.idle();
      expect(app.address()).toBe('/customers/c2');
      expect(app.page.widget('title').props.text).toBe('Customer Bob');

      app.page.type('name', 'Bob Ross');
      app.page.submit();
      await app.runtime.idle();

      expect(app.records[1]).toMatchObject({ id: 'c2', name: 'Bob Ross' });
      expect(app.texts()).toEqual(['Saved Bob Ross']);
      expect(app.address()).toBe('/customers');
      expect(app.page.widget('list').props.rows[1].name).toBe('Bob Ross');
      expect(app.page.widget('saved').props.text).toBe('Last saved: Bob Ross');
      expect(app.issues).toEqual([]);
    },
  );

  it('example-customers sends no customer with a wrong email, and deletes one', async () => {
    const app = startExample('example-customers', customersServer());
    app.runtime.view.openAddress('/customers/c1');
    await app.runtime.idle();

    app.page.type('email', 'ada');
    app.page.submit();
    await app.runtime.idle();
    expect(app.records[0]['email']).toBe('ada@example.com');

    app.page.send('delete', 'click');
    await Promise.resolve();
    expect(app.dialog.widget('text').props.text).toBe('Delete Ada? This cannot be undone.');
    app.dialog.send('confirm', 'click');
    await Promise.resolve();
    // The typed email is not saved, so the app asks before it leaves the page.
    await new Promise((resolve) => setTimeout(resolve));
    app.runtime.view.answerLeave('leave');
    await app.runtime.idle();

    expect(app.records.map(({ id }) => id)).toEqual(['c2']);
    expect(app.address()).toBe('/customers');
    expect(app.issues).toEqual([]);
  });

  it('example-customers-email-dialog writes the result of its dialog into the page', async () => {
    const app = startExample('example-customers-email-dialog', customersServer());
    app.runtime.view.openAddress('/customers/c1');
    await app.runtime.idle();

    app.page.send('editEmail', 'click');
    await Promise.resolve();
    expect(app.dialog.widget('hint').props.text).toBe('The new email of Ada.');
    app.dialog.type('email', 'countess@example.com');
    app.dialog.send('apply', 'click');
    await app.runtime.idle();
    expect(app.runtime.getData()).toMatchObject({ email: 'countess@example.com' });

    app.page.submit();
    await app.runtime.idle();
    expect(app.records[0]['email']).toBe('countess@example.com');
    expect(app.issues).toEqual([]);
  });

  it('example-products filters, saves a product and adjusts its stock in a dialog', async () => {
    const app = startExample('example-products', productsServer());
    await app.runtime.idle();
    app.page.type('category', 'garden');
    await app.runtime.idle();
    expect(app.runtime.getAppValues()).toEqual({ category: 'garden' });
    expect(app.page.widget('list').props.rows.map(({ name }: JsonObject) => name)).toEqual([
      'Spade',
    ]);

    app.page.openRecord('p2');
    await app.runtime.idle();
    expect(app.address()).toBe('/products/p2');
    app.page.send('adjust', 'click');
    await Promise.resolve();
    app.dialog.type('change', 4);
    app.dialog.type('reason', 'delivery');
    app.dialog.send('apply', 'click');
    await app.runtime.idle();
    expect(app.page.widget('title').props.text).toBe('Product Spade');
    expect(app.runtime.getData()).toMatchObject({ stock: 6 });

    app.page.type('name', 'Large spade');
    app.page.submit();
    await app.runtime.idle();

    expect(app.records[1]).toMatchObject({ name: 'Large spade', stock: 6 });
    expect(app.address()).toBe('/products');
    expect(app.texts()).toEqual(['Stock updated', 'Saved Large spade']);
    expect(app.issues).toEqual([]);
  });

  it('example-widgets opens a product with its own image and link', async () => {
    const app = startExample('example-widgets', productsServer());
    await app.runtime.idle();
    app.page.openRecord('p1');
    await app.runtime.idle();

    expect(app.address()).toBe('/products/p1');
    expect(app.page.widget('photo').props.src).toBe('/images/products/p1.jpg');
    expect(app.page.widget('dataSheet').props.href).toBe('/data-sheets/p1.pdf');
    expect(app.page.widget('stock').props.text).toBe('In stock: 5');

    app.page.send('back', 'click');
    await app.runtime.idle();
    expect(app.page.widget('opened').props.text).toBe('Last opened: Hammer');
    expect(app.issues).toEqual([]);
  });
});

describe('the marks of guiCatalog in the runtime', () => {
  const SECRET_BODY: AppWidget[] = [
    { kind: 'input', type: 'password', path: 'password' },
    { kind: 'input', type: 'otp', path: 'code' },
    { kind: 'input', type: 'textinput', path: 'card', props: { autocomplete: 'cc-number' } },
    { kind: 'input', type: 'textinput', path: 'name', on: { change: 'typed' } },
  ];

  it('keep a password, a code and a card number out of an event', () => {
    const events: AppHostEvent[] = [];
    const runtime = createPageRuntime(SECRET_BODY, {
      catalog: guiCatalog,
      name: 'login',
      onEvent: (event) => events.push(event),
    });
    runtime.start();
    const form = shownForm(runtime);
    form.type('password', 'pw');
    form.type('code', '123456');
    form.type('card', '4111');

    form.type('name', 'Ada');

    const hidden = '[redacted]';
    expect(events.map(({ data }) => data)).toEqual([
      { password: hidden, code: hidden, card: hidden, name: 'Ada' },
    ]);
    const data = { password: 'pw', code: '123456', card: '4111', name: 'Ada' };
    expect(runtime.getData()).toEqual(data);
    expect(redactSensitive(SECRET_BODY, data, { catalog: guiCatalog })).toEqual(events[0].data);
  });

  it('keep the address of another server away from an image', () => {
    const issues: AppRuntimeIssue[] = [];
    const body = [
      { kind: 'input', type: 'textinput', path: 'server' },
      {
        kind: 'display',
        type: 'image',
        uid: 'photo',
        props: { src: '{{ $form.server }}/a.png', alt: '' },
      },
    ];
    const runtime = createPageRuntime(body, {
      catalog: guiCatalog,
      name: 'page',
      onIssue: (issue) => issues.push(issue),
    });
    runtime.start();
    const form = shownForm(runtime);
    form.type('server', '/images');
    expect(form.widget('photo').props.src).toBe('/images/a.png');

    form.type('server', 'https://evil.example');

    expect(form.widget('photo').props.src).toBeUndefined();
    expect(issues.map(({ code }) => code)).toEqual(['ORIGIN_NOT_ALLOWED']);
  });
});
