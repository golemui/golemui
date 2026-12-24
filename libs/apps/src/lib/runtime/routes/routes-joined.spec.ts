import { describe, expect, it } from 'vitest';
import type { AppDraftLeave } from '../../format/app-document.js';
import type { HandlerStep } from '../../format/handler-steps.js';
import { dialogsApp } from '../fixtures/dialogs-app.js';
import { routesApp } from '../fixtures/routes-app.js';
import { lateAnswer, runApp } from '../testing/run-app.js';
import type { Json } from '../testing/widgets.js';
import { createMemoryRouter } from './routers.js';

/** The step that sends the complete form of the customer. */
const SAVE_ALL: HandlerStep = {
  effect: 'request',
  request: 'requests.customers.update',
  args: { customer: '{{ $event.data }}' },
};

/** The step that sends only the name. */
const SAVE_NAME: HandlerStep = { ...SAVE_ALL, args: { name: '{{ $event.data.name }}' } };

/** Waits for all open promises, also while a save is open. */
const promisesDone = () => new Promise((resolve) => setTimeout(resolve));

/** Opens the customer 1 with a save that ends when the spec says it. */
async function openCustomer(leave: AppDraftLeave, saveStep = SAVE_ALL) {
  const document = routesApp(leave);
  const save = lateAnswer();
  const records = [1, 2, 3, 4].map((version) => ({ name: 'Ada', phone: `${version}` }));
  const app = runApp(
    { ...document, handlers: { ...document.handlers, save: [saveStep] } },
    {
      answers: { 'customers.get': records, 'customers.update': [save.answer] },
      requests: {
        'customers.get': { readOnly: true },
        'customers.update': { invalidates: ['customers.get'] },
      },
      options: { router: createMemoryRouter('/customers/1') },
    },
  );
  await app.runtime.idle();
  return {
    ...app,
    save,
    question: () => app.runtime.view.leaveQuestion(),
    async open(address: string) {
      app.runtime.view.openAddress(address);
      await promisesDone();
    },
    async submit() {
      app.page.submit();
      await promisesDone();
    },
    async endSave() {
      save.give({});
      await app.runtime.idle();
    },
  };
}

describe('the addresses with the other parts of the package', () => {
  it('ask nothing after a save with the complete form', async () => {
    const app = await openCustomer('confirm');
    app.page.type('name', 'Grace');
    await app.submit();
    await app.endSave();

    await app.open('/customers/new');

    expect(app.question()).toBeNull();
    expect(app.core.getState().page.id).toBe('newCustomer');
  });

  it('ask for the text that a save did not send', async () => {
    const app = await openCustomer('confirm', SAVE_NAME);
    app.page.type('name', 'Grace');
    app.page.type('phone', '77');
    await app.submit();
    await app.endSave();

    await app.open('/customers/new');

    expect(app.question()).toEqual({ page: 'customer' });
  });

  it('keep the question when the save ends during it, and lose no text with `stay`', async () => {
    const app = await openCustomer('confirm');
    app.page.type('name', 'Grace');
    await app.submit();
    app.page.type('phone', '77');
    await app.open('/customers/new');

    await app.endSave();
    expect(app.question()).toEqual({ page: 'customer' });
    app.runtime.view.answerLeave('stay');
    await app.runtime.idle();

    expect(app.core.getState().page.id).toBe('customer');
    expect(app.runtime.getData()).toMatchObject({ phone: '77' });
  });

  it('keep the typed text when a source loads again during the question', async () => {
    const app = await openCustomer('confirm');
    app.page.type('name', 'Grace');
    await app.open('/customers/new');

    app.runtime.refresh(['customers.get']);
    await app.runtime.idle();

    expect(app.question()).toEqual({ page: 'customer' });
    app.runtime.view.answerLeave('stay');
    expect(app.runtime.getData()).toMatchObject({ name: 'Grace', phone: '2' });
  });

  it('keep the text that a late save did not send, except a password', async () => {
    const app = await openCustomer('keep', SAVE_NAME);
    app.page.type('name', 'Grace');
    app.page.type('phone', '77');
    app.page.type('password', 'secret');
    await app.submit();
    await app.open('/customers/new');
    await app.endSave();

    await app.open('/customers/1');

    expect(app.runtime.getData()).toMatchObject({ name: 'Ada', phone: '77', password: null });
  });

  it('ask for another query that gives the draft another record', async () => {
    const document = routesApp('confirm');
    const app = runApp(
      {
        ...document,
        sources: {
          customer: { ...document.sources?.['customer'], args: { id: '{{ $route.query.id }}' } },
        },
      },
      {
        answers: { 'customers.get': [{ name: 'Ada' }, { name: 'Linus' }] },
        requests: { 'customers.get': { readOnly: true }, 'customers.update': {} },
        options: { router: createMemoryRouter('/customers/1?id=1') },
      },
    );
    await app.runtime.idle();
    app.page.type('name', 'Grace');

    app.runtime.view.openAddress('/customers/1?id=2');
    await app.runtime.idle();

    expect(app.runtime.view.leaveQuestion()).toEqual({ page: 'customer' });
    app.runtime.view.answerLeave('leave');
    await app.runtime.idle();
    expect(app.runtime.getData()).toMatchObject({ name: 'Linus' });
  });

  it('close the open dialog with `null` when another page opens, and not for another query', async () => {
    const document: Json = { ...dialogsApp(), app: { answer: 'no answer yet' } };
    document.pages.other = { path: '/other', body: [] };
    const app = runApp(document);
    app.page.send('rename', 'click');
    await app.runtime.idle();

    app.runtime.view.openAddress(`${document.pages.customer.path}?tab=a`);
    await app.runtime.idle();
    expect(app.core.getState().dialog?.id).toBe('rename');
    app.runtime.view.openAddress('/other');
    await app.runtime.idle();

    expect(app.core.getState().dialog).toBeNull();
    expect(app.core.getState().page.id).toBe('other');
    expect(app.runtime.getAppValues()['answer']).toBeNull();
  });
});
