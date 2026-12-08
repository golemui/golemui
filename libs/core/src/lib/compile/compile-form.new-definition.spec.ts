import { describe, expect, it } from 'vitest';
import { formDefDecoder } from '../form';
import { compileForm } from './compile-form';
import { type CompiledForm, type CompiledWidget } from './compiled-form';

/**
 * The compiled form of a definition for a form that had a definition before: which compiled
 * widgets and states of the definition before are used again, and which are compiled again.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/compile/compile-form.new-definition.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

type Definition = { states?: Record<string, string>; form: unknown[] };

/**
 * Decodes a definition as the form does, with the root layout around the widgets. The definition
 * goes through JSON text first, so two calls with equal definitions share no object.
 */
const decode = ({ states, form }: Definition) =>
  formDefDecoder.parse(
    JSON.parse(
      JSON.stringify({
        states,
        form: { uid: '', kind: 'layout', type: 'grid', children: form },
      }),
    ),
  );

const compile = (definition: Definition, previous?: CompiledForm): CompiledForm =>
  compileForm(decode(definition), 'warn', previous);

/** Decodes a definition whose `form` is the root layout itself, as a host can write it. */
const decodeRoot = (root: unknown) =>
  formDefDecoder.parse(JSON.parse(JSON.stringify({ form: root })));

/** Every compiled widget of a form, the widgets of row layouts included. */
const allWidgets = (widget: CompiledWidget | undefined): CompiledWidget[] => {
  if (widget === undefined) {
    return [];
  }
  return [
    widget,
    ...widget.children.flatMap(allWidgets),
    ...allWidgets(widget.repeater?.rowLayout),
  ];
};

const widgetOf = (compiled: CompiledForm, uid: string): CompiledWidget => {
  const widget = allWidgets(compiled.root).find((candidate) => candidate.source.uid === uid);
  if (widget === undefined) {
    throw new Error(`The compiled form has no widget with the uid ${uid}`);
  }
  return widget;
};

/** The uids of the compiled widgets of `next` that are not compiled widgets of `previous`. */
const uidsCompiledAgain = (previous: CompiledForm, next: CompiledForm): string[] => {
  const widgetsBefore = new Set(allWidgets(previous.root));
  return allWidgets(next.root)
    .filter((widget) => !widgetsBefore.has(widget))
    .map((widget) => widget.source.uid as string);
};

const revisionsByUid = (compiled: CompiledForm): Record<string, number> => {
  const revisions: Record<string, number> = {};
  for (const widget of allWidgets(compiled.root)) {
    revisions[widget.source.uid as string] = widget.revision;
  }
  return revisions;
};

const textInput = (uid: string, path: string, more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path,
  ...more,
});

const heading = (uid: string, more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'display',
  type: 'heading',
  ...more,
});

const button = (uid: string, more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'action',
  type: 'button',
  ...more,
});

const layout = (uid: string, children: unknown[], more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'layout',
  type: 'grid',
  children,
  ...more,
});

/** A repeater whose row layout has the uid `<uid>Row`. */
const repeater = (
  uid: string,
  path: string,
  rowWidgets: unknown[],
  more: Record<string, unknown> = {},
) => ({
  uid,
  kind: 'input',
  type: 'repeater',
  path,
  props: { template: layout(`${uid}Row`, rowWidgets) },
  ...more,
});

/** A title, a section with two inputs, and a button. `nameLabel` is the label of the first input. */
const contactForm = (nameLabel: string): Definition => ({
  form: [
    heading('title'),
    layout('section', [
      textInput('name', 'name', { label: nameLabel }),
      textInput('email', 'email'),
    ]),
    button('save'),
  ],
});

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('compileForm for a form that had a definition before', () => {
  describe('the revision of a compiled widget', () => {
    it('is 1 for every widget of the first definition of a form', () => {
      const compiled = compile(contactForm('Name'));

      expect(revisionsByUid(compiled)).toEqual({
        '#0': 1,
        title: 1,
        section: 1,
        name: 1,
        email: 1,
        save: 1,
      });
    });

    it('is 1 for every widget when the form before has no compiled root', () => {
      const compiled = compile(contactForm('Name'), { root: undefined, states: [] });

      expect(new Set(Object.values(revisionsByUid(compiled)))).toEqual(new Set([1]));
    });

    it('is one more than the revision of the root before, for each widget that is compiled again', () => {
      const first = compile(contactForm('Name'));
      const second = compile(contactForm('Full name'), first);
      const third = compile(contactForm('Your name'), second);

      expect(revisionsByUid(second)).toEqual({
        '#0': 2,
        title: 1,
        section: 2,
        name: 2,
        email: 1,
        save: 1,
      });
      expect(revisionsByUid(third)).toEqual({
        '#0': 3,
        title: 1,
        section: 3,
        name: 3,
        email: 1,
        save: 1,
      });
    });

    it('continues after a definition that changed no widget', () => {
      const first = compile(contactForm('Name'));
      const second = compile(contactForm('Full name'), first);
      const same = compile(contactForm('Full name'), second);
      const fourth = compile(contactForm('Your name'), same);

      expect(widgetOf(fourth, 'name').revision).toBe(3);
    });

    it('is one more than the revision of the root before for a layout that is the root now and was below it', () => {
      const main = layout('main', [textInput('name', 'name')]);
      const first = compile({ form: [main, textInput('city', 'city', { label: 'City' })] });
      const second = compile({ form: [main, textInput('city', 'city', { label: 'Town' })] }, first);

      // The layout `main` is the root now. Its revision is 1, and the root before has 2.
      const third = compileForm(decodeRoot(main), 'warn', second);

      expect(revisionsByUid(second)).toMatchObject({ '#0': 2, main: 1 });
      expect(third.root?.revision).toBe(3);
    });
  });

  describe('a definition that changes nothing', () => {
    it('returns the compiled form of before', () => {
      const definition: Definition = {
        states: { busy: '$meta.busy === true' },
        form: [
          heading('title', { props: { text: 'Team', 'text.busy': 'Loading' } }),
          repeater('users', 'users', [textInput('name', 'users.items.name'), button('remove')]),
        ],
      };
      const first = compile(definition);

      expect(compile(definition, first)).toBe(first);
    });

    it('keeps a widget whose props hold a list and an object with the same values', () => {
      const withItems = (): Definition => ({
        form: [
          textInput('color', 'color', {
            props: {
              items: [{ value: 'r', label: 'Red' }, { value: 'g' }],
              format: { case: 'upper' },
            },
          }),
        ],
      });
      const first = compile(withItems());

      expect(compile(withItems(), first)).toBe(first);
    });
  });

  describe('a changed widget', () => {
    it('compiles the changed widget and each layout above it again, and keeps the other widgets', () => {
      const first = compile(contactForm('Name'));

      const second = compile(contactForm('Full name'), first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'section', 'name']);
      for (const uid of ['title', 'email', 'save']) {
        expect(widgetOf(second, uid)).toBe(widgetOf(first, uid));
      }
      expect(widgetOf(second, 'name').source).toMatchObject({ label: 'Full name' });
    });

    const completeInput = {
      label: 'Name',
      size: 6,
      include: { when: '$form.showName === true' },
      exclude: { when: '$form.hideName === true' },
      disabled: false,
      readonly: false,
      validator: { type: 'string' },
      defaultValue: 'Ada',
      on: { change: 'nameChanged' },
      props: {
        placeholder: 'Your name',
        'placeholder.busy': 'Wait',
        suggestions: [{ value: 'Ada' }, { value: 'Grace' }],
      },
    };

    it.each<[string, Record<string, unknown>]>([
      ['label', { label: 'Full name' }],
      ['label for one state', { 'label.busy': 'Wait' }],
      ['size', { size: 12 }],
      ['include rule', { include: { when: '$form.showName !== false' } }],
      ['exclude rule', { exclude: undefined }],
      ['disabled value', { disabled: { when: '$form.locked === true' } }],
      ['readonly value', { readonly: true }],
      ['validator', { validator: { type: 'string', required: true } }],
      ['default value', { defaultValue: 'Grace' }],
      ['event name', { on: { change: 'nameEdited' } }],
      ['type', { type: 'textarea' }],
      ['path', { path: 'fullName' }],
      ['prop value', { props: { ...completeInput.props, placeholder: 'Full name' } }],
      [
        'prop value for one state',
        { props: { ...completeInput.props, 'placeholder.busy': '...' } },
      ],
      [
        'last value inside a list of a prop',
        { props: { ...completeInput.props, suggestions: [{ value: 'Ada' }, { value: 'Linus' }] } },
      ],
      [
        'first value inside a list of a prop',
        { props: { ...completeInput.props, suggestions: [{ value: 'Bea' }, { value: 'Grace' }] } },
      ],
      [
        'list of a prop, with one more entry',
        {
          props: {
            ...completeInput.props,
            suggestions: [{ value: 'Ada' }, { value: 'Grace' }, { value: 'Linus' }],
          },
        },
      ],
      [
        'list of a prop, with one entry less',
        { props: { ...completeInput.props, suggestions: [{ value: 'Ada' }] } },
      ],
      [
        'list of a prop, which is an object with the same entries now',
        {
          props: {
            ...completeInput.props,
            suggestions: { 0: { value: 'Ada' }, 1: { value: 'Grace' }, length: 2 },
          },
        },
      ],
      ['list of props, with one more prop', { props: { ...completeInput.props, rows: 3 } }],
      ['list of props, with one prop less', { props: { placeholder: 'Your name' } }],
    ])('compiles an input again when the definition changes its %s', (_name, change) => {
      const withInput = (more: Record<string, unknown>): Definition => ({
        states: { busy: '$meta.busy === true' },
        form: [textInput('name', 'name', { ...completeInput, ...more }), heading('title')],
      });
      const first = compile(withInput({}));

      const second = compile(withInput(change), first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'name']);
      expect(widgetOf(second, 'name').revision).toBe(2);
      expect(widgetOf(second, 'title')).toBe(widgetOf(first, 'title'));
    });

    it.each<[string, Record<string, unknown>]>([
      ['size', { size: 6 }],
      ['include rule', { include: { when: '$form.showSection === true' } }],
      ['prop', { props: { gap: 'large' } }],
    ])('compiles a layout again when the definition changes its %s', (_name, change) => {
      const withSection = (more: Record<string, unknown>): Definition => ({
        form: [layout('section', [textInput('name', 'name')], more), heading('title')],
      });
      const first = compile(withSection({ props: { gap: 'small' } }));

      const second = compile(withSection({ props: { gap: 'small' }, ...change }), first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'section']);
      expect(widgetOf(second, 'section').children).toEqual([widgetOf(first, 'name')]);
    });

    it('compiles a widget again when its kind changed', () => {
      const first = compile({
        form: [heading('note', { props: { text: 'Note' } }), heading('title')],
      });

      const second = compile(
        { form: [button('note', { props: { text: 'Note' } }), heading('title')] },
        first,
      );

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'note']);
      expect(widgetOf(second, 'title')).toBe(widgetOf(first, 'title'));
    });

    it('compiles a widget again when the keys of a prop object have another order', () => {
      const first = compile({
        form: [
          textInput('name', 'name', { props: { format: { case: 'upper', trim: true } } }),
          heading('title'),
        ],
      });

      const second = compile(
        {
          form: [
            textInput('name', 'name', { props: { format: { trim: true, case: 'upper' } } }),
            heading('title'),
          ],
        },
        first,
      );

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'name']);
      expect(widgetOf(second, 'title')).toBe(widgetOf(first, 'title'));
    });

    it('compiles a widget again when a value of its props cannot be read', () => {
      const withUnreadableProp = () =>
        formDefDecoder.parse({
          form: {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: [
              textInput('name', 'name', {
                props: {
                  options: {
                    get broken(): never {
                      throw new Error('This value cannot be read');
                    },
                  },
                },
              }),
              heading('title'),
            ],
          },
        });
      const first = compileForm(withUnreadableProp(), 'warn');

      const second = compileForm(withUnreadableProp(), 'warn', first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'name']);
      expect(widgetOf(second, 'title')).toBe(widgetOf(first, 'title'));
    });

    it('compiles a widget again when a value of its props holds itself', () => {
      const withCycle = () => {
        const options: Record<string, unknown> = { name: 'options' };
        options['self'] = options;
        return formDefDecoder.parse({
          form: {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: [textInput('name', 'name', { props: { options } }), heading('title')],
          },
        });
      };
      const first = compileForm(withCycle(), 'warn');

      const second = compileForm(withCycle(), 'warn', first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'name']);
      expect(widgetOf(second, 'title')).toBe(widgetOf(first, 'title'));
    });
  });

  describe('a widget that is added, removed or moved', () => {
    it('compiles the new widget and the layouts above it, and keeps the widgets after it', () => {
      const first = compile(contactForm('Name'));
      const withPhone: Definition = {
        form: [
          heading('title'),
          layout('section', [
            textInput('phone', 'phone'),
            textInput('name', 'name', { label: 'Name' }),
            textInput('email', 'email'),
          ]),
          button('save'),
        ],
      };

      const second = compile(withPhone, first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'section', 'phone']);
      expect(widgetOf(second, 'section').children).toEqual([
        widgetOf(second, 'phone'),
        widgetOf(first, 'name'),
        widgetOf(first, 'email'),
      ]);
    });

    it('compiles only the layouts above a removed widget again', () => {
      const first = compile(contactForm('Name'));
      const withoutEmail: Definition = {
        form: [
          heading('title'),
          layout('section', [textInput('name', 'name', { label: 'Name' })]),
          button('save'),
        ],
      };

      const second = compile(withoutEmail, first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'section']);
      expect(widgetOf(second, 'section').children).toEqual([widgetOf(first, 'name')]);
    });

    it('keeps a widget that has another place in its layout', () => {
      const first = compile({
        form: [heading('title'), textInput('name', 'name'), button('save')],
      });

      const second = compile(
        { form: [button('save'), textInput('name', 'name'), heading('title')] },
        first,
      );

      expect(uidsCompiledAgain(first, second)).toEqual(['#0']);
      expect(second.root?.children).toEqual([
        widgetOf(first, 'save'),
        widgetOf(first, 'name'),
        widgetOf(first, 'title'),
      ]);
    });

    it('keeps a widget that moved to another layout, with every widget below it', () => {
      const address = layout('address', [textInput('city', 'city'), textInput('street', 'street')]);
      const first = compile({ form: [layout('left', [address]), layout('right', [])] });

      const second = compile({ form: [layout('left', []), layout('right', [address])] }, first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'left', 'right']);
      expect(widgetOf(second, 'right').children).toEqual([widgetOf(first, 'address')]);
    });

    it('compiles a layout again when it was below the root before and is the root now', () => {
      const main = layout('main', [textInput('name', 'name'), textInput('email', 'email')]);
      const first = compile({ form: [main] });

      const second = compileForm(decodeRoot(main), 'warn', first);

      expect(second.root).not.toBe(widgetOf(first, 'main'));
      expect(second.root?.revision).toBe(2);
      expect(second.root?.children[0]).toBe(widgetOf(first, 'name'));
      expect(second.root?.children[1]).toBe(widgetOf(first, 'email'));
    });

    it('keeps an input without a written uid when a widget is added before it', () => {
      const emailWithoutUid = { kind: 'input', type: 'textinput', path: 'email' };
      const first = compile({ form: [emailWithoutUid] });

      const second = compile({ form: [heading('title'), emailWithoutUid] }, first);

      expect(widgetOf(second, 'email-textinput')).toBe(widgetOf(first, 'email-textinput'));
    });

    it('compiles a display without a written uid again when a widget is added before it', () => {
      const noteWithoutUid = { kind: 'display', type: 'heading', props: { text: 'Note' } };
      const first = compile({ form: [noteWithoutUid] });

      const second = compile({ form: [heading('title'), noteWithoutUid] }, first);

      // The uid of such a widget is its position in the definition, and the position changed.
      expect(widgetOf(first, '#0.0').source).toMatchObject({ props: { text: 'Note' } });
      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'title', '#0.1']);
      expect(widgetOf(second, '#0.1').revision).toBe(2);
    });
  });

  describe('the widgets of a row layout', () => {
    const usersForm = (nameLabel: string, repeaterPath = 'users'): Definition => ({
      form: [
        repeater('users', repeaterPath, [
          textInput('name', `${repeaterPath}.items.name`, { label: nameLabel }),
          button('remove', { include: { when: `$form.${repeaterPath}.items.canRemove` } }),
        ]),
      ],
    });

    it('keeps the other widgets of the row layout when one of its widgets changed', () => {
      const first = compile(usersForm('Name'));

      const second = compile(usersForm('Full name'), first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'users', 'usersRow', 'name']);
      expect(widgetOf(second, 'remove')).toBe(widgetOf(first, 'remove'));
    });

    it('keeps the row layout and its widgets when only the repeater changed', () => {
      const first = compile(usersForm('Name'));
      const withLabel = usersForm('Name');
      withLabel.form[0] = { ...(withLabel.form[0] as object), label: 'Team members' };

      const second = compile(withLabel, first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'users']);
      expect(widgetOf(second, 'users').repeater?.rowLayout).toBe(widgetOf(first, 'usersRow'));
    });

    it.each<[string, Record<string, unknown>]>([
      ['prop value', { addLabel: 'Add a member' }],
      ['list of props, with one more prop', { addLabel: 'Add', removeLabel: 'Remove' }],
    ])('keeps the row layout when the definition changes a %s of the repeater', (_name, props) => {
      const users = (moreProps: Record<string, unknown>): Definition => ({
        form: [
          {
            uid: 'users',
            kind: 'input',
            type: 'repeater',
            path: 'users',
            props: {
              ...moreProps,
              template: layout('usersRow', [textInput('name', 'users.items.name')]),
            },
          },
        ],
      });
      const first = compile(users({ addLabel: 'Add' }));

      const second = compile(users(props), first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'users']);
      expect(widgetOf(second, 'users').repeater?.rowLayout).toBe(widgetOf(first, 'usersRow'));
    });

    it('compiles a repeater again when its row layout changed and its rows cannot be compiled', () => {
      // The path of the inner repeater is not inside the row around it, so its row layout is
      // not compiled, and the comparison of the repeater itself must see the change.
      const teams = (devLabel: string): Definition => ({
        form: [
          repeater('teams', 'teams', [
            repeater('devs', 'devs', [
              textInput('devName', 'devs.items.name', { label: devLabel }),
            ]),
          ]),
          heading('title'),
        ],
      });
      const first = compile(teams('Name'));
      expect(widgetOf(first, 'devs').repeater).toBeUndefined();

      const second = compile(teams('Full name'), first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'teams', 'teamsRow', 'devs']);
      expect(widgetOf(second, 'devs').source).toMatchObject({
        props: { template: { children: [{ label: 'Full name' }] } },
      });
      expect(widgetOf(second, 'title')).toBe(widgetOf(first, 'title'));
    });

    it('compiles every widget of the row layout again when the path of the repeater changed', () => {
      const removeWithoutRule = button('remove');
      const first = compile({
        form: [repeater('users', 'users', [removeWithoutRule]), heading('title')],
      });

      const second = compile(
        { form: [repeater('users', 'people', [removeWithoutRule]), heading('title')] },
        first,
      );

      // The path of a row is a part of what a row widget is compiled with.
      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'users', 'usersRow', 'remove']);
      expect(widgetOf(second, 'title')).toBe(widgetOf(first, 'title'));
    });

    it('compiles a widget again when it moved into a row layout', () => {
      const first = compile({
        form: [heading('note'), repeater('users', 'users', [button('remove')])],
      });

      const second = compile(
        { form: [repeater('users', 'users', [heading('note'), button('remove')])] },
        first,
      );

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'users', 'usersRow', 'note']);
      expect(widgetOf(second, 'remove')).toBe(widgetOf(first, 'remove'));
    });

    it('keeps the repeater of a row layout, with its rows, when another widget of the row layout changed', () => {
      const teams = (teamLabel: string): Definition => ({
        form: [
          repeater('teams', 'teams', [
            textInput('teamName', 'teams.items.name', { label: teamLabel }),
            repeater('devs', 'teams.items.devs', [
              textInput('devName', 'teams.items.devs.items.name'),
            ]),
          ]),
        ],
      });
      const first = compile(teams('Team'));

      const second = compile(teams('Team name'), first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'teams', 'teamsRow', 'teamName']);
      expect(widgetOf(second, 'devs')).toBe(widgetOf(first, 'devs'));
    });

    it('compiles the widgets of an inner row layout again when the path of the outer repeater changed', () => {
      const teams = (teamsPath: string): Definition => ({
        form: [
          repeater('teams', teamsPath, [
            repeater('devs', `${teamsPath}.items.devs`, [button('removeDev')]),
          ]),
          heading('title'),
        ],
      });
      const first = compile(teams('teams'));

      const second = compile(teams('groups'), first);

      expect(uidsCompiledAgain(first, second)).toEqual([
        '#0',
        'teams',
        'teamsRow',
        'devs',
        'devsRow',
        'removeDev',
      ]);
      expect(widgetOf(second, 'title')).toBe(widgetOf(first, 'title'));
    });
  });

  describe('the comparison of two definitions', () => {
    it('reads the values of each widget of the definition before one time', () => {
      const reads = { ofInput: 0, ofRowInput: 0 };
      // A prop that counts its reads. After the first compile, only the comparison with a new
      // definition reads it.
      const countedProps = (name: keyof typeof reads) =>
        Object.defineProperty({}, 'counted', {
          enumerable: true,
          get: () => {
            reads[name] += 1;
            return 'value';
          },
        });
      const withProps = (propsOfInput: object, propsOfRowInput: object) =>
        formDefDecoder.parse({
          form: {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: [
              layout('outer', [
                layout('inner', [textInput('name', 'name', { props: propsOfInput })]),
              ]),
              repeater('users', 'users', [
                textInput('rowName', 'users.items.name', { props: propsOfRowInput }),
              ]),
            ],
          },
        });
      const first = compileForm(
        withProps(countedProps('ofInput'), countedProps('ofRowInput')),
        'warn',
      );
      reads.ofInput = 0;
      reads.ofRowInput = 0;

      const same = compileForm(
        withProps({ counted: 'value' }, { counted: 'value' }),
        'warn',
        first,
      );

      // A layout does not compare the widgets below it a second time, and a repeater does not
      // compare its row layout a second time.
      expect(same).toBe(first);
      expect(reads).toEqual({ ofInput: 1, ofRowInput: 1 });
    });

    it('compiles each widget again that holds a changed object, also when two widgets hold it', () => {
      const withOptions = (options: object) =>
        formDefDecoder.parse({
          form: {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: [
              textInput('start', 'start', { props: { options } }),
              textInput('end', 'end', { props: { options } }),
              heading('title'),
            ],
          },
        });
      const first = compileForm(withOptions({ size: 1 }), 'warn');

      const second = compileForm(withOptions({ size: 2 }), 'warn', first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'start', 'end']);
      expect(widgetOf(second, 'title')).toBe(widgetOf(first, 'title'));
    });

    it('compares an object that the definition before holds at many places one time', () => {
      let reads = 0;
      // Each level holds the next level two times, so 12 levels give 4096 paths to the last one.
      const levelsAbove = (last: object): object => {
        let level = last;
        for (let depth = 0; depth < 12; depth += 1) {
          level = { left: level, right: level };
        }
        return level;
      };
      const withTree = (tree: object) =>
        formDefDecoder.parse({
          form: {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: [heading('title', { props: { tree } })],
          },
        });
      const countedLast = Object.defineProperty({}, 'leaf', {
        enumerable: true,
        get: () => {
          reads += 1;
          return 1;
        },
      });
      const first = compileForm(withTree(levelsAbove(countedLast)), 'warn');
      reads = 0;

      const same = compileForm(withTree(levelsAbove({ leaf: 1 })), 'warn', first);

      expect(same).toBe(first);
      expect(reads).toBe(1);
    });

    it('compares a changed object that the definition before holds at many places one time', () => {
      let reads = 0;
      // The comparison reads `counted` first, then finds the change in `size`.
      const countedOptions = Object.assign(
        Object.defineProperty({}, 'counted', {
          enumerable: true,
          get: () => {
            reads += 1;
            return 'value';
          },
        }),
        { size: 1 },
      );
      const withOptions = (options: object) =>
        formDefDecoder.parse({
          form: {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: ['a', 'b', 'c'].map((uid) => textInput(uid, uid, { props: { options } })),
          },
        });
      const first = compileForm(withOptions(countedOptions), 'warn');
      reads = 0;

      const second = compileForm(withOptions({ counted: 'value', size: 2 }), 'warn', first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'a', 'b', 'c']);
      expect(reads).toBe(1);
    });

    it('compares an object whose read throws, and that the definition before holds at many places, one time', () => {
      let reads = 0;
      const throwingOptions = Object.defineProperty({}, 'counted', {
        enumerable: true,
        get: () => {
          reads += 1;
          throw new Error('This value cannot be read');
        },
      });
      const withOptions = (options: object) =>
        formDefDecoder.parse({
          form: {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: ['a', 'b', 'c'].map((uid) => textInput(uid, uid, { props: { options } })),
          },
        });
      const first = compileForm(withOptions(throwingOptions), 'warn');
      reads = 0;

      const second = compileForm(withOptions({ counted: 'value' }), 'warn', first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'a', 'b', 'c']);
      expect(reads).toBe(1);
    });

    it('compares a value that holds itself, and that the definition before holds at many places, one time', () => {
      let reads = 0;
      // Each item holds its list under a key that is not enumerable. The compile step does not read
      // such a key, so only the comparison reads the items of the first definition.
      const listWithBackLinks = (onRead: () => void) => {
        const list: object[] = [];
        for (const label of ['Vic', 'Olot']) {
          const item = Object.defineProperty({ label }, 'list', {
            enumerable: false,
            get: () => {
              onRead();
              return list;
            },
          });
          list.push(item);
        }
        return list;
      };
      const withOptions = (options: object) =>
        formDefDecoder.parse({
          form: {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: ['a', 'b', 'c'].map((uid) => textInput(uid, uid, { props: { options } })),
          },
        });
      const first = compileForm(
        withOptions(
          listWithBackLinks(() => {
            reads += 1;
          }),
        ),
        'warn',
      );
      reads = 0;

      const second = compileForm(withOptions(listWithBackLinks(() => undefined)), 'warn', first);

      // A value that holds itself counts as changed.
      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'a', 'b', 'c']);
      expect(reads).toBe(1);
    });

    it('compares a value that holds itself one time, also after its object of before was compared with another object', () => {
      let reads = 0;
      // `self` is not enumerable, so the compile step does not read it.
      const withSelf = (value: object, self: () => unknown) =>
        Object.defineProperty(value, 'self', { enumerable: false, get: self });
      const loopBefore: object = withSelf({ name: 'loop' }, () => {
        reads += 1;
        return loopBefore;
      });
      const endsAfterOneStep = withSelf({ name: 'loop' }, () => 'end');
      const loopAfter: object = withSelf({ name: 'loop' }, () => loopAfter);
      const withOptions = (optionsOfA: object, optionsOfB: object) =>
        formDefDecoder.parse({
          form: {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: [
              textInput('a', 'a', { props: { options: optionsOfA } }),
              textInput('b', 'b', { props: { options: optionsOfB } }),
              heading('title'),
            ],
          },
        });
      const first = compileForm(withOptions(loopBefore, loopBefore), 'warn');
      reads = 0;

      // The comparison of `a` compares `loopBefore` with `endsAfterOneStep` first.
      const second = compileForm(withOptions(endsAfterOneStep, loopAfter), 'warn', first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'a', 'b']);
      expect(reads).toBe(2);
    });

    it('compares each pair of objects one time when the new definition has equal copies of an object that the definition before holds at many places', () => {
      let reads = 0;
      // Before, each level holds one object of the next level two times. After, each level holds
      // two equal objects of the next level. So each object of before is compared with two objects.
      const levelsWithOneObject = (last: object): object => {
        let level = last;
        for (let depth = 0; depth < 12; depth += 1) {
          level = { left: level, right: level };
        }
        return level;
      };
      const levelsWithTwoObjects = (makeLast: () => object): object => {
        let left = makeLast();
        let right = makeLast();
        for (let depth = 0; depth < 12; depth += 1) {
          const nextLeft = { left, right };
          const nextRight = { left, right };
          left = nextLeft;
          right = nextRight;
        }
        return left;
      };
      const withTree = (tree: object) =>
        formDefDecoder.parse({
          form: {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: [heading('title', { props: { tree } })],
          },
        });
      const countedLast = Object.defineProperty({}, 'leaf', {
        enumerable: true,
        get: () => {
          reads += 1;
          return 1;
        },
      });
      const first = compileForm(withTree(levelsWithOneObject(countedLast)), 'warn');
      reads = 0;

      const same = compileForm(withTree(levelsWithTwoObjects(() => ({ leaf: 1 }))), 'warn', first);

      expect(same).toBe(first);
      expect(reads).toBe(2);
    });

    it.each<[string, () => unknown, () => unknown]>([
      [
        'a named key of a list that is the props of the widget',
        () => Object.assign(['first'], { placeholder: 'Your name' }),
        () => Object.assign(['first'], { placeholder: 'Full name' }),
      ],
      [
        'the value of a prop that is not enumerable',
        () => Object.defineProperty({ 'text.busy': 'Wait' }, 'text', { value: 'Hello' }),
        () => Object.defineProperty({ 'text.busy': 'Wait' }, 'text', { value: 'Hi' }),
      ],
      [
        'the prototype of a list in a prop',
        () => ({ items: Object.setPrototypeOf(['a'], null) }),
        () => ({ items: ['a'] }),
      ],
    ])('compiles a widget again when the definition changes %s', (_name, before, after) => {
      // Values that JSON text cannot hold. The compile reads them, so the comparison must too.
      const withProps = (props: unknown) =>
        formDefDecoder.parse({
          form: {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: [textInput('name', 'name', { props }), heading('title')],
          },
        });
      const first = compileForm(withProps(before()), 'warn');

      const second = compileForm(withProps(after()), 'warn', first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'name']);
      expect(widgetOf(second, 'title')).toBe(widgetOf(first, 'title'));
    });

    it.each<[string, () => unknown, () => unknown]>([
      [
        'a prop of the second definition',
        () => ({ text: 'Hello' }),
        () => Object.defineProperty({}, 'text', { value: 'Hello' }),
      ],
      [
        'a param of a translation config of the first definition',
        () => ({
          title: { key: 'greeting', params: Object.defineProperty({}, 'who', { value: 'Ada' }) },
        }),
        () => ({ title: { key: 'greeting', params: { who: 'Ada' } } }),
      ],
      [
        'a key of an object in a prop of the second definition',
        () => ({ format: { case: 'upper' } }),
        () => ({ format: Object.defineProperty({}, 'case', { value: 'upper' }) }),
      ],
      [
        'an index of a list in a prop of the first definition',
        () => ({ items: Object.defineProperty(['a'], '0', { enumerable: false }) }),
        () => ({ items: ['a'] }),
      ],
    ])('compiles a widget again when %s is not enumerable', (_name, before, after) => {
      // The two values have the same keys with the same values. The compile lists the keys of an
      // object with `Object.keys`, which skips a key that is not enumerable. A list follows the
      // same rule.
      const withProps = (props: unknown) =>
        formDefDecoder.parse({
          form: {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: [textInput('name', 'name', { props }), heading('title')],
          },
        });
      const first = compileForm(withProps(before()), 'warn');

      const second = compileForm(withProps(after()), 'warn', first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'name']);
      expect(widgetOf(second, 'title')).toBe(widgetOf(first, 'title'));
    });

    const tag = Symbol('tag');
    const otherTag = Symbol('otherTag');

    /** Decodes a definition with the input `name`, which has `valuesOfInput`, and a heading. */
    const withInput = (valuesOfInput: Record<string, unknown>) =>
      formDefDecoder.parse({
        form: {
          uid: '',
          kind: 'layout',
          type: 'grid',
          children: [textInput('name', 'name', valuesOfInput), heading('title')],
        },
      });

    it.each<[string, () => Record<string, unknown>, () => Record<string, unknown>]>([
      [
        'the value of a symbol key of an object in a prop changed',
        () => ({ props: { format: { case: 'upper', [tag]: 'old' } } }),
        () => ({ props: { format: { case: 'upper', [tag]: 'new' } } }),
      ],
      [
        'an object under a symbol key changed',
        () => ({ props: { format: { case: 'upper', [tag]: { level: 1 } } } }),
        () => ({ props: { format: { case: 'upper', [tag]: { level: 2 } } } }),
      ],
      [
        'only the first definition has a symbol key',
        () => ({ props: { format: { case: 'upper', [tag]: 'old' } } }),
        () => ({ props: { format: { case: 'upper' } } }),
      ],
      [
        'only the second definition has a symbol key',
        () => ({ props: { format: { case: 'upper' } } }),
        () => ({ props: { format: { case: 'upper', [tag]: 'new' } } }),
      ],
      [
        'the value of a symbol key that is not enumerable changed',
        () => ({
          props: { format: Object.defineProperty({ case: 'upper' }, tag, { value: 'old' }) },
        }),
        () => ({
          props: { format: Object.defineProperty({ case: 'upper' }, tag, { value: 'new' }) },
        }),
      ],
      [
        'a symbol key is enumerable in the first definition only',
        () => ({ props: { format: { case: 'upper', [tag]: 'same' } } }),
        () => ({
          props: { format: Object.defineProperty({ case: 'upper' }, tag, { value: 'same' }) },
        }),
      ],
      [
        // Both keys are not enumerable and have no value, so only the two keys differ.
        'each definition has a different symbol key',
        () => ({
          props: { format: Object.defineProperty({ case: 'upper' }, tag, { value: undefined }) },
        }),
        () => ({
          props: {
            format: Object.defineProperty({ case: 'upper' }, otherTag, { value: undefined }),
          },
        }),
      ],
      [
        'the value of a symbol key of a list in a prop changed',
        () => ({ props: { items: Object.assign(['a'], { [tag]: 'old' }) } }),
        () => ({ props: { items: Object.assign(['a'], { [tag]: 'new' }) } }),
      ],
      [
        'the value of a symbol key of the props object changed',
        () => ({ props: { text: 'Hello', [tag]: 'old' } }),
        () => ({ props: { text: 'Hello', [tag]: 'new' } }),
      ],
      [
        'the function under a symbol key of a param of a translation config changed',
        () => ({
          label: { key: 'greeting', params: { who: { [Symbol.toPrimitive]: () => 'Ada' } } },
        }),
        () => ({
          label: { key: 'greeting', params: { who: { [Symbol.toPrimitive]: () => 'Eve' } } },
        }),
      ],
      [
        'the value of a symbol key of the default value changed',
        () => ({ defaultValue: { city: 'Vic', [tag]: 'old' } }),
        () => ({ defaultValue: { city: 'Vic', [tag]: 'new' } }),
      ],
      [
        'the value of a symbol key of the validator changed',
        () => ({ validator: { type: 'string', [tag]: 'old' } }),
        () => ({ validator: { type: 'string', [tag]: 'new' } }),
      ],
      [
        'a different key is not enumerable in each definition',
        () => ({
          props: {
            format: Object.defineProperty({ case: 'upper', trim: true }, 'case', {
              enumerable: false,
            }),
          },
        }),
        () => ({
          props: {
            format: Object.defineProperty({ case: 'upper', trim: true }, 'trim', {
              enumerable: false,
            }),
          },
        }),
      ],
    ])('compiles a widget again when %s', (_name, before, after) => {
      // A widget can read a symbol key, because a compiled constant is the object of the
      // definition. A copy with a spread has a key only when the key is enumerable.
      const first = compileForm(withInput(before()), 'warn');

      const second = compileForm(withInput(after()), 'warn', first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'name']);
      expect(widgetOf(second, 'title')).toBe(widgetOf(first, 'title'));
    });

    it.each<[string, () => Record<string, unknown>]>([
      [
        'a symbol key with the same value',
        () => ({ props: { format: { case: 'upper', [tag]: 'same' } } }),
      ],
      [
        'a symbol key with an object that has the same values',
        () => ({ props: { format: { case: 'upper', [tag]: { level: 1 } } } }),
      ],
      [
        'a symbol key that is not enumerable, with the same value',
        () => ({
          props: { format: Object.defineProperty({ case: 'upper' }, tag, { value: 'same' }) },
        }),
      ],
      [
        'a key that is not enumerable, with the same value',
        () => ({
          props: { format: Object.defineProperty({ trim: true }, 'case', { value: 'upper' }) },
        }),
      ],
      [
        'a list with a named key that is not enumerable, and the same items',
        () => ({
          props: { options: Object.defineProperty(['Vic', 'Olot'], 'isRaw', { value: true }) },
        }),
      ],
    ])('keeps a widget whose two definitions have %s', (_name, valuesOfInput) => {
      // Each call of `valuesOfInput` makes new objects.
      const first = compileForm(withInput(valuesOfInput()), 'warn');

      expect(compileForm(withInput(valuesOfInput()), 'warn', first)).toBe(first);
    });

    /** Decodes a definition with one repeater whose props have a symbol key. */
    const withTaggedRepeater = (tagValue: string) => {
      const users = repeater('users', 'users', [textInput('rowName', 'users.items.name')]);
      return formDefDecoder.parse({
        form: {
          uid: '',
          kind: 'layout',
          type: 'grid',
          children: [{ ...users, props: { ...users.props, [tag]: tagValue } }],
        },
      });
    };

    it('compiles a repeater again when the value of a symbol key of its props changed', () => {
      // The decoder copies the props of a repeater, and the copy has the symbol key too.
      const first = compileForm(withTaggedRepeater('old'), 'warn');

      const second = compileForm(withTaggedRepeater('new'), 'warn', first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'users']);
      expect(widgetOf(second, 'usersRow')).toBe(widgetOf(first, 'usersRow'));
    });

    it('keeps a repeater whose props have a symbol key with the same value', () => {
      // Each decode makes a new copy of the props, so the two props are never the same object.
      const first = compileForm(withTaggedRepeater('same'), 'warn');

      expect(compileForm(withTaggedRepeater('same'), 'warn', first)).toBe(first);
    });

    it.each<[string, () => object, number]>([
      ['an object', () => ({ case: 'upper', trim: true }), 2],
      // A list also has the key `length`.
      ['a list', () => ['a', 'b'], 3],
    ])(
      'reads the attributes of the keys of %s one time when each key other than the `length` of a list is an enumerable string',
      (_name, value, keyCount) => {
        let attributeReads = 0;
        const withCountedAttributeReads = (target: object) =>
          new Proxy(target, {
            getOwnPropertyDescriptor: (object, key) => {
              attributeReads += 1;
              return Reflect.getOwnPropertyDescriptor(object, key);
            },
          });
        const definition = () =>
          withInput({ props: { format: withCountedAttributeReads(value()) } });
        const first = compileForm(definition(), 'warn');
        const second = definition();
        attributeReads = 0;

        expect(compileForm(second, 'warn', first)).toBe(first);
        // `Object.keys` reads the attribute of each key of both values one time. Only a value with
        // a symbol key, or with a key that is not enumerable, needs a second read for each key.
        expect(attributeReads).toBe(2 * keyCount);
      },
    );

    it('keeps a widget whose props hold a list with a named key and the same values', () => {
      // The `length` of a list is its one key that is not enumerable.
      const withNamedKey = () =>
        formDefDecoder.parse({
          form: {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: [
              textInput('name', 'name', {
                props: { items: Object.assign(['a', 'b'], { note: 'two letters' }) },
              }),
            ],
          },
        });
      const first = compileForm(withNamedKey(), 'warn');

      expect(compileForm(withNamedKey(), 'warn', first)).toBe(first);
    });
  });

  describe('a part of the definition that does not compile', () => {
    it('uses the compiled widget of before again, with the error of its text', () => {
      const definition: Definition = {
        form: [heading('note', { props: { text: 'Total: {{ $form. }}' } }), heading('title')],
      };
      const first = compile(definition);

      const second = compile(definition, first);

      expect(second).toBe(first);
      expect(widgetOf(first, 'note').propFields[0].candidates[0].value).toMatchObject({
        kind: 'interpolation',
        parts: ['Total: ', { failure: expect.any(Error) }, ''],
      });
    });

    it('uses the compiled state of before again, with the error of its expression', () => {
      const definition: Definition = { states: { busy: '$meta.' }, form: [heading('title')] };
      const first = compile(definition);

      const second = compile(definition, first);

      expect(second).toBe(first);
      expect(first.states[0].condition.failure).toBeInstanceOf(Error);
    });
  });

  describe('the states', () => {
    const withStates = (states: Record<string, string>): Definition => ({
      states,
      form: [
        heading('plain', { props: { text: 'Plain' } }),
        button('byLabel', { label: 'Save', 'label.busy': 'Saving' }),
        heading('byProp', { props: { text: 'Ready', 'text.busy': 'Wait' } }),
        button('byEvent', { on: { click: 'save', 'click.busy': 'cancel' } }),
      ],
    });

    it('keeps every compiled widget when only the expression of a state changed', () => {
      const first = compile(withStates({ busy: '$meta.busy === true' }));

      const second = compile(withStates({ busy: '$meta.loading === true' }), first);

      expect(second.root).toBe(first.root);
      expect(second.states[0]).not.toBe(first.states[0]);
      expect(second.states[0].condition.evaluate({ $meta: { loading: true } })).toBe(true);
    });

    it('keeps the compiled state whose expression did not change', () => {
      const first = compile(
        withStates({ busy: '$meta.busy === true', done: '$meta.done === true' }),
      );

      const second = compile(
        withStates({ busy: '$meta.busy === true', done: '$meta.finished === true' }),
        first,
      );

      expect(second.states[0]).toBe(first.states[0]);
      expect(second.states[1]).not.toBe(first.states[1]);
    });

    it('compiles a state again when the expression of its parent state changed', () => {
      const first = compile(withStates({ busy: '$meta.busy === true', 'busy:long': '$meta.slow' }));

      const second = compile(
        withStates({ busy: '$meta.loading === true', 'busy:long': '$meta.slow' }),
        first,
      );

      expect(second.root).toBe(first.root);
      expect(second.states[1]).not.toBe(first.states[1]);
      expect(second.states[1].condition.evaluate({ $meta: { loading: true, slow: true } })).toBe(
        true,
      );
    });

    it('keeps the compiled states when only a widget changed', () => {
      const first = compile({ states: { busy: '$meta.busy === true' }, form: [heading('title')] });

      const second = compile(
        { states: { busy: '$meta.busy === true' }, form: [heading('title', { size: 6 })] },
        first,
      );

      expect(second.states).toBe(first.states);
    });

    it.each<[string, Record<string, string>]>([
      ['is added', { busy: '$meta.busy === true', done: '$meta.done === true' }],
      ['is removed', {}],
      ['has another name', { loading: '$meta.busy === true' }],
    ])(
      'compiles the widgets with a key for one state again when a state name %s',
      (_name, states) => {
        const first = compile(withStates({ busy: '$meta.busy === true' }));

        const second = compile(withStates(states), first);

        expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'byLabel', 'byProp', 'byEvent']);
        expect(widgetOf(second, 'plain')).toBe(widgetOf(first, 'plain'));
      },
    );

    it('compiles the widgets with a key for one state again when the state names have another order', () => {
      const first = compile(
        withStates({ busy: '$meta.busy === true', done: '$meta.done === true' }),
      );

      const second = compile(
        withStates({ done: '$meta.done === true', busy: '$meta.busy === true' }),
        first,
      );

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'byLabel', 'byProp', 'byEvent']);
    });
  });

  describe('the sources of the new definition', () => {
    it('gives a layout that is compiled again the sources of its widgets that stay', () => {
      const first = compile(contactForm('Name'));

      const second = compile(contactForm('Full name'), first);

      const section = widgetOf(second, 'section').source;
      expect(second.root?.source).not.toBe(first.root?.source);
      expect(second.root?.source).toMatchObject({
        children: [widgetOf(first, 'title').source, section, widgetOf(first, 'save').source],
      });
      expect((second.root?.source as { children: unknown[] }).children[0]).toBe(
        widgetOf(first, 'title').source,
      );
      expect((section as { children: unknown[] }).children).toEqual([
        widgetOf(second, 'name').source,
        widgetOf(first, 'email').source,
      ]);
      expect((section as { children: unknown[] }).children[1]).toBe(
        widgetOf(first, 'email').source,
      );
    });

    it('gives a repeater that is compiled again the source of its row layout that stays', () => {
      const users = (label: string): Definition => ({
        form: [repeater('users', 'users', [textInput('name', 'users.items.name')], { label })],
      });
      const first = compile(users('Users'));

      const second = compile(users('Team members'), first);

      const rowLayoutSource = widgetOf(first, 'usersRow').source;
      const repeaterOfSecond = widgetOf(second, 'users');
      expect((repeaterOfSecond.source.props as { template: unknown }).template).toBe(
        rowLayoutSource,
      );
      // The computed repeater gets its prop `template` from this value.
      const templateField = repeaterOfSecond.propFields.find((field) => field.key === 'template');
      expect(templateField?.candidates[0].value).toEqual({
        kind: 'constant',
        value: rowLayoutSource,
      });
    });
  });

  describe('the values that are exactly one {{ }} and read $errors', () => {
    /** A form with an input and a display widget whose prop `messages` has the given value. */
    const formWithMessages = (messages: string, nameLabel = 'Name'): Definition => ({
      form: [
        textInput('name', 'name', { label: nameLabel }),
        heading('summary', { props: { messages } }),
      ],
    });

    it('says that the new definition has one when a widget gets such a value', () => {
      const first = compile(formWithMessages('none'));

      const second = compile(formWithMessages('{{ $errors }}'), first);

      expect(first.root?.readsErrorsBelow).toBe(false);
      expect(second.root?.readsErrorsBelow).toBe(true);
    });

    it('says that the new definition has none when the widget loses that value', () => {
      const first = compile(formWithMessages('{{ $errors }}'));

      const second = compile(formWithMessages('none'), first);

      expect(first.root?.readsErrorsBelow).toBe(true);
      expect(second.root?.readsErrorsBelow).toBe(false);
    });

    it('counts the value of a widget that is not compiled again', () => {
      const first = compile(formWithMessages('{{ $errors }}'));

      const second = compile(formWithMessages('{{ $errors }}', 'Full name'), first);

      expect(uidsCompiledAgain(first, second)).toEqual(['#0', 'name']);
      expect(second.root?.readsErrorsBelow).toBe(true);
    });
  });
});
