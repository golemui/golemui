import { describe, expect, it } from 'vitest';
import type { AppCatalog } from '../catalog/app-catalog.js';
import { agentDocument } from '../runtime/fixtures/agent-app.js';
import { runAgentApp } from '../runtime/agent/agent.spec.utils.js';
import { lateAnswer, runApp } from '../runtime/testing/run-app.js';
import { CATALOG } from '../runtime/testing/spec-catalog.js';
import { input, type Json, text } from '../runtime/testing/widgets.js';
import { validateAppDocument } from '../validate/validate-app-document.js';
import { withoutQuotedParts } from './quoted-parts.spec.utils.js';

function failingFunction(): never {
  throw new Error('The function failed.');
}

/** A name that ends its quotes and starts a line, when a message does not escape it. */
const HOSTILE_NAME = 'MARKER" MARKER\n- MARKER "';

const oneApp = (body: Json[], pageId = 'home'): Json => ({
  formatVersion: 1,
  start: `pages.${pageId}`,
  pages: { [pageId]: { path: '/', body } },
});

/** Checks that a message has the hostile name, and that the name stands only between quotes. */
function expectQuotedName(message: string): void {
  expect(message).toContain('MARKER');
  expect(message).not.toContain('\n');
  expect(withoutQuotedParts(message)).not.toMatch(/MARKER|"/);
}

describe('a name with a double quote and a line break, in the message of an issue', () => {
  it('stays inside its quotes in the place of a duplicate name', () => {
    const body = [text('a', 'b'), text('a', 'c')];
    const { issues } = validateAppDocument(oneApp(body, HOSTILE_NAME), { catalog: CATALOG });

    expect(issues.map(({ code }) => code)).toEqual(['INVALID_VALUE', 'DUPLICATE_NAME']);
    expectQuotedName(issues[1].message);
  });

  it('leaves the place of a duplicate name as it is for a normal name', () => {
    const body = [text('a', 'b'), text('a', 'c')];
    const { issues } = validateAppDocument(oneApp(body), { catalog: CATALOG });

    expect(issues.map(({ message }) => message)).toEqual([
      'Duplicate name "a": the widget at "/pages/home/body/0" has the same uid. A name is unique ' +
        'in a page. Change one of the two uids.',
    ]);
  });

  it.each([
    `{{ $errors['${HOSTILE_NAME}'].name }}`,
    `{{ $errors.users['${HOSTILE_NAME}'].name }}`,
    `{{ $errors['${HOSTILE_NAME}'].items.name }}`,
    `{{ $errors[MARKER].name }}`,
  ])('stays inside its quotes in the advice for a wrong read, for %j', (expression) => {
    const { issues } = validateAppDocument(oneApp([text('a', expression)]), { catalog: CATALOG });

    expect(issues.map(({ code }) => code)).toEqual(['INVALID_EXPRESSION']);
    expect(issues[0].message).toContain(' Write "$errors[');
    expectQuotedName(issues[0].message);
  });

  it('stays inside its quotes for a widget with an error', () => {
    // An input with no uid has its path as its name.
    const { issues } = runApp(oneApp([input(HOSTILE_NAME, { label: '{{ $fn.fail() }}' })]), {
      options: { functions: { fail: failingFunction } },
    });

    expect(issues.map(({ code }) => code)).toEqual(['WIDGET_ERROR']);
    expectQuotedName(issues[0].message);
  });

  it('stays inside its quotes for a prop with an error', () => {
    // An entry with no `props` accepts every prop.
    const catalog: AppCatalog = { ...CATALOG, any: { kind: 'display', events: [] } };
    const props = { [HOSTILE_NAME]: '{{ $fn.fail() }}' };
    const { issues } = runApp(oneApp([{ kind: 'display', type: 'any', uid: 'a', props }]), {
      options: { catalog, functions: { fail: failingFunction } },
    });

    expect(issues.map(({ code }) => code)).toEqual(['WIDGET_ERROR']);
    expectQuotedName(issues[0].message);
  });

  it('stays inside its quotes for an image that does not load', () => {
    const catalog: AppCatalog = {
      ...CATALOG,
      photo: {
        kind: 'input',
        events: [],
        props: { src: { type: 'string', format: 'image-url' } },
      },
    };
    const photo = input(HOSTILE_NAME, {
      type: 'photo',
      props: { src: '{{ $app.address }}' },
    });
    const document = { ...oneApp([photo]), app: { address: 'https://evil.example/a.png' } };
    const { issues } = runApp(document, { options: { catalog, imageOrigins: [] } });

    expect(issues.map(({ code }) => code)).toEqual(['ORIGIN_NOT_ALLOWED']);
    expectQuotedName(issues[0].message);
  });

  it.each<[string, string, string]>([
    ['stays inside its quotes', HOSTILE_NAME, JSON.stringify(`app.warehouse.${HOSTILE_NAME}`)],
    ['is complete', 'a'.repeat(60), `"app.warehouse.${'a'.repeat(60)}"`],
  ])('%s for a live value that changed while the host decided', async (_name, key, shown) => {
    const late = lateAnswer();
    const document = { ...agentDocument, app: { ...agentDocument.app, warehouse: {} } };
    const app = runAgentApp({ document, answer: late.answer });
    const result = app.send({ op: 'setApp', path: `app.warehouse.${key}`, value: 'south' });
    await Promise.resolve();
    app.core.update((state) => ({
      ...state,
      app: { ...state.app, warehouse: { [key]: 'west' } },
    }));
    late.give(true);

    const { issues } = await result;
    expect(issues.map(({ message }) => message)).toEqual([
      `The live value at ${shown} changed while the host decided about the batch.`,
    ]);
  });
});
