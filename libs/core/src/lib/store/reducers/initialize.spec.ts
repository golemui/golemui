import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorCodes } from '../../errors';
import { type FormWidget, isLayoutWidget } from '../../form-widget';
import { createInitialState, type State } from '../model';
import { initialize } from './initialize';

/**
 * The widgets of the decoded definition, by uid: the root layout and every widget below its
 * layouts. The row template of a repeater is not below a layout, so its widgets are not here.
 */
const decodedWidgetsByUid = (state: State) => {
  const widgets: Record<string, FormWidget<string>> = {};
  const visit = (widget: FormWidget<string>): void => {
    widgets[widget.uid as string] = widget;
    if (isLayoutWidget(widget)) {
      widget.children.forEach(visit);
    }
  };
  visit(state.formDef.form);
  return widgets;
};

/** The widget of the decoded definition with a uid, outside the row templates. */
const decodedWidgetOf = (state: State, uid: string) => decodedWidgetsByUid(state)[uid];

// A double-wrapped form `{ form: { states, form: [...] } }` type-checks but the decoder rejects it;
// the reducer must fail with a clear message, not a raw decode dump.
describe('initialize - malformed form shape guard', () => {
  const init = (formDef: string | Record<string, any>) =>
    initialize(createInitialState('en-US'), {
      type: 'INITIALIZE',
      payload: { formName: 'f', formDef },
    });

  it('errors when the form is double-wrapped `{ form: { states, form: [...] } }`', () => {
    const result = init({
      form: {
        states: { x: '$form.a === true' },
        form: [{ uid: 'name', kind: 'input', type: 'text', path: 'name' }],
      },
    });
    expect(result.formHealth.status).toBe('errored');
    expect(result.formHealth).toMatchObject({ code: errorCodes.initializeMalformedFormShapeError });
    if (result.formHealth.status === 'errored') {
      expect(result.formHealth.message).toContain('Do NOT wrap');
    }
  });

  it.each([
    ['an empty array', []],
    ['an array of widgets', [{ uid: 'name', kind: 'input', type: 'text', path: 'name' }]],
    ['the JSON string of an array', '[]'],
  ])('errors when the form definition is %s, and names the `form` key', (_name, formDef) => {
    const result = init(formDef);

    expect(result.formHealth).toMatchObject({
      status: 'errored',
      code: errorCodes.initializeMalformedFormShapeError,
    });
    if (result.formHealth.status === 'errored') {
      expect(result.formHealth.message).toContain('formDef: { form: [...] }');
    }
  });

  it('does NOT fire for a normal core formDef (bare-array form)', () => {
    const result = init({
      form: [{ uid: 'name', kind: 'input', type: 'text', path: 'name' }],
    });
    expect(result.formHealth.status).toBe('ok');
  });
});

describe('initialize - a form definition that is not an object', () => {
  const init = (formDef: unknown) =>
    initialize(createInitialState('en-US'), {
      type: 'INITIALIZE',
      payload: { formName: 'f', formDef: formDef as Record<string, any> },
    });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ["the JSON string 'null'", 'null'],
    ['a number', 42],
  ])('gives code 22 with the label root for %s', (_name, formDef) => {
    const result = init(formDef);

    expect(result.formHealth).toMatchObject({
      status: 'errored',
      code: errorCodes.initializeUnknownError,
    });
    expect((result.formHealth as { message: string }).message).toContain('[22] root:');
  });
});

describe('initialize - uid collision guard', () => {
  const init = (formDef: Record<string, any>) =>
    initialize(createInitialState('en-US'), {
      type: 'INITIALIZE',
      payload: { formName: 'f', formDef },
    });

  it('errors with a self-describing message when two widgets share a uid', () => {
    const result = init({
      form: [
        { uid: 'dup', kind: 'input', type: 'text', path: 'a' },
        { uid: 'dup', kind: 'input', type: 'text', path: 'b' },
      ],
    });
    expect(result.formHealth.status).toBe('errored');
    expect(result.formHealth).toMatchObject({ code: errorCodes.initializeUidCollisionError });
    if (result.formHealth.status === 'errored') {
      expect(result.formHealth.message).toContain('Duplicate UID "dup"');
    }
  });

  it.each([false, true])(
    'rejects an overlapping nested row uid before rows exist (input first: %s)',
    (inputFirst) => {
      const repeat = (path: string, child: unknown) => ({
        kind: 'input',
        type: 'repeater',
        path,
        props: { template: { kind: 'layout', type: 'grid', children: [child] } },
      });
      const rows = repeat(
        'teams',
        repeat('teams.items.members', { uid: 'a-b', kind: 'display', type: 'heading' }),
      );
      const input = { kind: 'input', type: 'b[3][7]', path: 'a' };
      const result = init({ form: inputFirst ? [input, rows] : [rows, input] });
      expect(result.formHealth).toMatchObject({
        code: 21,
        message: expect.stringContaining('Duplicate UID "a-b[3][7]"'),
      });
      const message = (result.formHealth as { message: string }).message;
      expect(message).toContain('"heading"');
      expect(message).toContain('Give one widget a unique written uid');
      expect(message).toContain('"b[3][7]" at "a"');
      expect(message.indexOf('"b[3][7]"') < message.indexOf('"heading"')).toBe(inputFirst);
      expect(result.instances.root).toBeUndefined();
      expect(result.isFormValid).toBe(false);
      for (const type of ['b[3]', 'b[03][7]', 'b[4294967295][7]', 'c[3][7]']) {
        expect(init({ form: [{ ...input, type }, rows] }).formHealth).toEqual({ status: 'ok' });
      }
    },
  );
});

describe('initialize - undeclared state reference diagnostic', () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => errorSpy.mockRestore());

  const init = (formDef: Record<string, any>) =>
    initialize(createInitialState('en-US'), {
      type: 'INITIALIZE',
      payload: { formName: 'f', formDef },
    });

  it('console.errors when include.in names a state not in formDef.states', () => {
    const result = init({
      states: { showExtra: '$form.a === true' },
      form: [
        {
          uid: 'wrap',
          kind: 'layout',
          type: 'flex',
          include: { in: ['typoState'] }, // not declared
          children: [{ uid: 'x', kind: 'input', type: 'text', path: 'x' }],
        },
      ],
    });
    // Still a usable form - this is a dev diagnostic, not a form-breaking error.
    expect(result.formHealth.status).toBe('ok');
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy.mock.calls[0][0]).toContain('typoState');
    expect(errorSpy.mock.calls[0][0]).toContain('showExtra'); // lists what IS declared
  });

  it('stays silent when every include.in / exclude.from state is declared', () => {
    init({
      states: { showExtra: '$form.a === true' },
      form: [
        {
          uid: 'wrap',
          kind: 'layout',
          type: 'flex',
          include: { in: ['showExtra'] },
          children: [{ uid: 'x', kind: 'input', type: 'text', path: 'x' }],
        },
      ],
    });
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

// Re-initializing with an equal form definition (StrictMode double-effect, a re-fetched JSON) must produce the exact same uids,
// otherwise the already rendered widgets point at flags and repeater scopes that no longer exist
describe('initialize - deterministic uids across re-initializes', () => {
  const init = (formDef: Record<string, any>) =>
    initialize(createInitialState('en-US'), {
      type: 'INITIALIZE',
      payload: { formName: 'f', formDef },
    });

  // Bare-array form shape with no explicit uids, so it also exercises the root layout synthesized by the reducer itself
  const makeRawFormDef = (): Record<string, any> =>
    JSON.parse(
      JSON.stringify({
        form: [
          { kind: 'display', type: 'text', props: { text: 'hello' } },
          {
            kind: 'input',
            type: 'repeater',
            path: 'items',
            props: {
              template: {
                kind: 'layout',
                type: 'flex',
                children: [{ kind: 'display', type: 'text', props: { text: 'row' } }],
              },
            },
          },
        ],
      }),
    );

  it('produces identical widget uids for two copies of the same definition', () => {
    const firstRun = init(makeRawFormDef());
    const secondRun = init(makeRawFormDef());

    expect(firstRun.formHealth.status).toBe('ok');
    expect(Object.keys(decodedWidgetsByUid(firstRun))).toEqual(
      Object.keys(decodedWidgetsByUid(secondRun)),
    );
  });

  it('produces identical repeater template uids for two copies of the same definition', () => {
    const collectTemplateUids = (state: ReturnType<typeof init>): string[] => {
      const repeater = decodedWidgetOf(state, 'items-repeater') as Record<string, any>;
      const template = repeater['props']['template'];
      return [template.uid, ...template.children.map((child: any) => child.uid)];
    };

    const firstUids = collectTemplateUids(init(makeRawFormDef()));
    const secondUids = collectTemplateUids(init(makeRawFormDef()));

    expect(firstUids).toEqual(secondUids);
    for (const uid of firstUids) {
      expect(uid).toBeTruthy();
    }
  });
});

describe('initialize - the dispatched form definition', () => {
  const init = (formDef: Record<string, any>) =>
    initialize(createInitialState('en-US'), {
      type: 'INITIALIZE',
      payload: { formName: 'f', formDef },
    });

  it('leaves the dispatched formDef object untouched when it converts the array form', () => {
    const widget = { uid: 'name', kind: 'input' as const, type: 'text', path: 'name' };
    const formDef = { form: [widget] };

    const result = init(formDef);

    expect(result.formHealth.status).toBe('ok');
    // The caller keeps using the object it dispatched, so INITIALIZE must not rewrite it.
    expect(Array.isArray(formDef.form)).toBe(true);
    expect(formDef.form).toEqual([widget]);
  });

  it.each([
    [
      'a key of a widget',
      {
        form: [
          {
            kind: 'input',
            type: 'text',
            path: 'name',
            get label(): string {
              throw new Error('getter failed');
            },
          },
        ],
      },
    ],
    [
      'the widget list',
      {
        get form(): unknown[] {
          throw new Error('getter failed');
        },
      },
    ],
  ])('gives code 22 and no exception when the read of %s throws', (_place, formDef) => {
    const result = init(formDef);

    expect(result.formHealth).toEqual({
      status: 'errored',
      code: errorCodes.initializeUnknownError,
      message: '[22] The form definition cannot be read: getter failed',
    });
    expect(result.instances.root).toBeUndefined();
  });
});

describe('initialize - forbidden path segments', () => {
  const init = (formDef: Record<string, any>) =>
    initialize(createInitialState('en-US'), {
      type: 'INITIALIZE',
      payload: { formName: 'f', formDef },
    });

  const expectPathError = (result: ReturnType<typeof init>, segment: string) => {
    expect(result.formHealth).toMatchObject({
      status: 'errored',
      code: errorCodes.initializeUnknownError,
    });
    if (result.formHealth.status === 'errored') {
      expect(result.formHealth.message).toContain(`has the segment "${segment}"`);
    }
  };

  it.each([
    ['__proto__.isAdmin', '__proto__'],
    ['user.constructor', 'constructor'],
    ['prototype', 'prototype'],
  ])('errors at decode for the input path %s', (path, segment) => {
    const result = init({ form: [{ uid: 'x', kind: 'input', type: 'text', path }] });

    expectPathError(result, segment);
    if (result.formHealth.status === 'errored') {
      expect(result.formHealth.message).toContain('.path:');
    }
  });

  it('accepts a path whose segments only contain a forbidden word', () => {
    const result = init({
      form: [
        { uid: 'a', kind: 'input', type: 'text', path: 'user.constructorName' },
        { uid: 'b', kind: 'input', type: 'text', path: 'prototypes.0' },
      ],
    });

    expect(result.formHealth.status).toBe('ok');
  });
});
