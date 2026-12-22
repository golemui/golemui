import { describe, expect, it } from 'vitest';
import { getWidgetSpec, listWidgetTypes } from './get-widget-spec';
import { validateFormDefinition } from './validate-form-definition';

describe('json_validate_form_definition', () => {
  it('accepts a minimal valid textinput form', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'firstName',
          },
        ],
      },
    });
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('accepts a form with multiple widget kinds, validator, and conditional', () => {
    const result = validateFormDefinition({
      formDefinition: {
        states: { agreed: '$form.terms === true' },
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'email',
            label: 'Email',
            validator: { type: 'string', required: true, format: 'email' },
          },
          {
            kind: 'input',
            type: 'checkbox',
            path: 'terms',
            label: 'Accept terms',
            validator: { type: 'boolean', required: true, const: true },
          },
          {
            kind: 'action',
            type: 'button',
            label: 'Submit',
            include: { when: '$form.terms === true' },
            on: { click: 'submit' },
          },
        ],
      },
    });
    expect(result.valid).toBe(true);
  });

  it('rejects an unknown property at root', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [{ kind: 'input', type: 'textinput', path: 'x' }],
        unknownProp: 'oops',
      },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => /Unknown property/.test(e.message))).toBe(true);
  });

  it('rejects an invalid widget type with a suggestion', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [{ kind: 'input', type: 'textimput', path: 'x' }],
      },
    });
    expect(result.valid).toBe(false);
    const typoError = result.errors.find((e) => e.path.endsWith('/type'));
    expect(typoError).toBeDefined();
    expect(typoError?.suggestion).toMatch(/textinput/);
  });

  it('rejects an invalid validator format', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'email',
            validator: { type: 'string', format: 'mail' },
          },
        ],
      },
    });
    expect(result.valid).toBe(false);
    const formatError = result.errors.find((e) => e.path.endsWith('/validator/format'));
    expect(formatError).toBeDefined();
    expect(formatError?.suggestion).toMatch(/email/);
  });

  it('flags missing $form/$meta prefix in reactive expressions', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'name',
            include: { when: 'firstName === "John"' },
          },
        ],
      },
    });
    // Schema-valid (it's a string), but the linter should catch it.
    expect(result.expressionWarnings.length).toBeGreaterThan(0);
    expect(result.expressionWarnings[0]!.message).toMatch(/\$form/);
  });

  it('accepts $formIsInvalid as a valid root reference', () => {
    const result = validateFormDefinition({
      formDefinition: {
        states: { formInvalid: '$formIsInvalid' },
        form: [
          {
            kind: 'action',
            type: 'button',
            label: 'Submit',
            disabled: { when: '$formIsInvalid' },
          },
        ],
      },
    });
    expect(
      result.expressionWarnings.filter((w) => w.message.includes('does not reference')),
    ).toEqual([]);
  });

  it('accepts $errors as a valid root reference', () => {
    const result = validateFormDefinition({
      formDefinition: {
        states: { emailInvalid: '$errors.email !== undefined' },
        form: [
          { kind: 'input', type: 'textinput', path: 'email', label: 'Email' },
          {
            kind: 'display',
            type: 'alert',
            props: { text: 'Check the email' },
            include: { when: '$errors.email !== undefined' },
          },
        ],
      },
    });
    expect(
      result.expressionWarnings.filter((w) => w.message.includes('does not reference')),
    ).toEqual([]);
  });

  it('does not flag !$formIsInvalid (negation of a boolean is valid)', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [
          {
            kind: 'display',
            type: 'alert',
            props: { text: 'Form is valid' },
            include: { when: '!$formIsInvalid' },
          },
        ],
      },
    });
    expect(result.expressionWarnings.filter((w) => w.message.includes('negates'))).toEqual([]);
  });

  it('never returns valid=false with an empty errors list', () => {
    // Failsafe: if ajv rejects the form but our collapser swallows all the errors (a known
    // failure mode when a widget is accepted in isolation but rejected by formWidget oneOf at
    // its position), we must still surface *something* the caller can act on.
    // We simulate it by validating a known top-level-disallowed shape (an unknown layout type).
    const result = validateFormDefinition({
      formDefinition: {
        form: [{ kind: 'unknown_kind', type: 'unknown_type', path: 'x' } as never],
      },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('treats unknown widget types far from any built-in as custom widgets (warning, not error)', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [
          // `heading` isn't a built-in widget and isn't close to one - must be a custom widget.
          { kind: 'display', type: 'heading', props: { text: 'Hi', level: 2 } } as never,
          // Real built-in alongside it to prove normal validation still runs.
          { kind: 'input', type: 'textinput', path: 'name' },
        ],
      },
    });
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]!.keyword).toBe('customWidget');
    expect(result.warnings[0]!.path).toBe('/form/0/type');
    expect(result.warnings[0]!.message).toMatch(/heading/);
  });

  describe('the rule of custom widget types', () => {
    it('warns that a custom type without a hyphen may collide with a later GolemUI widget', () => {
      const result = validateFormDefinition({
        formDefinition: { form: [{ kind: 'display', type: 'heading' } as never] },
      });
      expect(result.valid).toBe(true);
      expect(result.warnings).toHaveLength(1);
      expect(result.warnings[0]!.message).toMatch(
        /types without a hyphen are reserved for GolemUI/,
      );
      expect(result.warnings[0]!.suggestion).toMatch(/`acme-heading`/);
      expect(result.warnings[0]!.params).toEqual({ type: 'heading' });
    });

    it('names the closest built-in type in the warning', () => {
      const result = validateFormDefinition({
        formDefinition: { form: [{ kind: 'display', type: 'mapPicker' } as never] },
      });
      expect(result.valid).toBe(true);
      expect(result.warnings).toHaveLength(1);
      expect(result.warnings[0]!.suggestion).toMatch(/^Did you mean `type: 'datePicker'`\?/);
      expect(result.warnings[0]!.params).toEqual({ type: 'mapPicker', closestType: 'datePicker' });
    });

    it('gives no warning for a custom type with a hyphen', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [
            { kind: 'input', type: 'acme-mapPicker', path: 'place', props: { zoom: 3 } } as never,
            { kind: 'display', type: 'acme-heading', props: { text: 'Hi' } } as never,
          ],
        },
      });
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([]);
    });

    it('does not take a custom type with a hyphen for a typo of a built-in', () => {
      // Without the hyphen, `mapPicker` of kind `input` is close enough to `datePicker` to be
      // validated as one, and its props are rejected.
      const unhyphenated = validateFormDefinition({
        formDefinition: {
          form: [{ kind: 'input', type: 'mapPicker', path: 'place', props: { zoom: 3 } } as never],
        },
      });
      expect(unhyphenated.valid).toBe(false);

      const hyphenated = validateFormDefinition({
        formDefinition: {
          form: [{ kind: 'input', type: 'my-Picker', path: 'place', props: { zoom: 3 } } as never],
        },
      });
      expect(hyphenated.valid).toBe(true);
      expect(hyphenated.warnings).toEqual([]);
    });

    it('still checks the structure that the kind of a hyphenated custom widget requires', () => {
      const result = validateFormDefinition({
        formDefinition: { form: [{ kind: 'input', type: 'acme-mapPicker' } as never] },
      });
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => /Missing required property `path`/.test(e.message))).toBe(
        true,
      );
    });

    it('warns when a hyphenated type is a built-in type in kebab case', () => {
      const result = validateFormDefinition({
        formDefinition: { form: [{ kind: 'input', type: 'date-picker', path: 'day' } as never] },
      });
      expect(result.valid).toBe(true);
      expect(result.warnings).toHaveLength(1);
      expect(result.warnings[0]!.message).toMatch(/reads as the built-in `datePicker`/);
      expect(result.warnings[0]!.suggestion).toMatch(/^Did you mean `type: 'datePicker'`\?/);
    });

    it('errors on a built-in type in the wrong case, naming the built-in', () => {
      const result = validateFormDefinition({
        formDefinition: { form: [{ kind: 'input', type: 'datepicker', path: 'day' } as never] },
      });
      expect(result.valid).toBe(false);
      expect(result.warnings).toEqual([]);
      expect(result.errors.some((e) => e.suggestion?.includes("type: 'datePicker'"))).toBe(true);
    });

    it('gives no warning for a built-in type', () => {
      const result = validateFormDefinition({
        formDefinition: { form: [{ kind: 'input', type: 'datePicker', path: 'day' }] },
      });
      expect(result.valid).toBe(true);
      expect(result.warnings).toEqual([]);
    });
  });

  it('still errors (not warns) when a widget type is a clear typo of a built-in', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [{ kind: 'input', type: 'textimput', path: 'name' }],
      },
    });
    expect(result.valid).toBe(false);
    expect(result.warnings).toEqual([]);
    expect(result.errors.some((e) => e.suggestion?.includes('textinput'))).toBe(true);
  });

  it('recurses into a custom layout widget to validate its standard children', () => {
    // A custom `wrapper` layout containing a real textinput with a typo: the wrapper itself
    // produces a warning, but the typo inside should still produce an error.
    const result = validateFormDefinition({
      formDefinition: {
        form: [
          {
            kind: 'layout',
            type: 'customWrapper',
            children: [{ kind: 'input', type: 'textimput', path: 'name' }],
          } as never,
        ],
      },
    });
    expect(result.warnings).toHaveLength(1);
    expect(result.errors.some((e) => e.path === '/form/0/children/0/type')).toBe(true);
  });

  describe('chunk references', () => {
    it('accepts a chunk ref at the top level of the form', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [{ $ref: './address.form-chunk.json' } as never],
        },
      });
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([]);
    });

    it('accepts a chunk ref inside layout children', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [
            {
              kind: 'layout',
              type: 'grid',
              props: { direction: 'column' },
              children: [{ $ref: './address.form-chunk.json' } as never],
            },
          ],
        },
      });
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('rejects a chunk ref carrying extra properties', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [{ $ref: './address.form-chunk.json', type: 'textinput' } as never],
        },
      });
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => /Unknown property `type`/.test(e.message))).toBe(true);
    });
  });

  describe('custom widget structure', () => {
    it('treats a widget literally typed `custom` as a custom widget, not a typo of button', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [{ kind: 'action', type: 'custom', label: 'Do it' } as never],
        },
      });
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toHaveLength(1);
      expect(result.warnings[0]!.keyword).toBe('customWidget');
    });

    it('rejects a custom input widget without `path`', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [{ kind: 'input', type: 'myWidget' } as never],
        },
      });
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => /Missing required property `path`/.test(e.message))).toBe(
        true,
      );
    });

    it('rejects a custom widget whose `kind` is not one of the four allowed values', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [{ kind: 'unknown_kind', type: 'unknown_type', path: 'x' } as never],
        },
      });
      expect(result.valid).toBe(false);
      const kindError = result.errors.find((e) => e.path === '/form/0/kind');
      expect(kindError).toBeDefined();
      expect(kindError?.suggestion).toMatch(/input/);
    });

    it('rejects a custom layout widget without `children`', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [{ kind: 'layout', type: 'wrapper' } as never],
        },
      });
      expect(result.valid).toBe(false);
      expect(
        result.errors.some((e) => /Missing required property `children`/.test(e.message)),
      ).toBe(true);
    });

    it('rejects a validator whose type matches no branch on a custom widget', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [
            { kind: 'input', type: 'rating', path: 'x', validator: { type: 'strang' } } as never,
          ],
        },
      });
      expect(result.valid).toBe(false);
      const validatorError = result.errors.find((e) => e.path === '/form/0/validator/type');
      expect(validatorError).toBeDefined();
      expect(validatorError?.suggestion).toMatch(/string/);
    });

    it('rejects a malformed `include` on a custom widget', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [{ kind: 'display', type: 'heading', include: { inn: ['a'] } } as never],
        },
      });
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.path.startsWith('/form/0/include'))).toBe(true);
    });

    it('names the offending key when a custom widget carries an unknown root property', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [{ kind: 'display', type: 'heading', unknownProp: 1 } as never],
        },
      });
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => /Unknown property `unknownProp`/.test(e.message))).toBe(
        true,
      );
    });

    it('leaves a well-formed custom widget valid, with only the custom warning', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [
            {
              kind: 'layout',
              type: 'wrapper',
              props: { border: true },
              children: [{ kind: 'input', type: 'textinput', path: 'name' }],
            } as never,
          ],
        },
      });
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toHaveLength(1);
    });
  });

  it('finds typos inside the template of a repeater whose own type is typo-ed', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [
          {
            kind: 'input',
            type: 'repeter',
            path: 'lineItems',
            props: {
              template: {
                kind: 'layout',
                type: 'grid',
                props: { direction: 'column' },
                children: [{ kind: 'input', type: 'textimput', path: 'name' }],
              },
            },
          } as never,
        ],
      },
    });
    expect(result.valid).toBe(false);
    const outer = result.errors.find((e) => e.path === '/form/0/type');
    expect(outer?.suggestion).toMatch(/repeater/);
    const inner = result.errors.find((e) => e.path === '/form/0/props/template/children/0/type');
    expect(inner).toBeDefined();
    expect(inner?.suggestion).toMatch(/textinput/);
  });

  it('accepts $meta.* references in reactive expressions', () => {
    const result = validateFormDefinition({
      formDefinition: {
        states: {
          systemMessage: '$meta.systemMessage !== undefined',
          offline: '$meta.connectionStatus !== "online"',
        },
        form: [{ kind: 'input', type: 'textinput', path: 'name' }],
      },
    });
    expect(result.expressionWarnings).toEqual([]);
  });

  it('flags single = in reactive expressions', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'name',
            include: { when: '$form.foo = "bar"' },
          },
        ],
      },
    });
    expect(result.expressionWarnings.some((w) => /===/.test(w.suggestion ?? ''))).toBe(true);
  });

  it('collapses oneOf branch noise for a single-letter widget-type typo', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [
          { kind: 'input', type: 'textinput', path: 'name' },
          { kind: 'action', type: 'buton', label: 'Submit', on: { click: 'submit' } },
        ],
      },
    });
    expect(result.valid).toBe(false);
    // Before collapsing this surfaced ~30 errors; now we expect a handful, all pointing at the
    // matching (button) branch.
    expect(result.errors.length).toBeLessThan(5);
    const typeErr = result.errors.find((e) => e.path === '/form/1/type');
    expect(typeErr).toBeDefined();
    expect(typeErr?.suggestion).toMatch(/button/);
    // No error should come from a non-matching branch (e.g. allowedValue: 'accordion').
    const fromOtherBranches = result.errors.filter(
      (e) =>
        e.path === '/form/1/type' &&
        e.keyword === 'const' &&
        (e.params as { allowedValue?: string } | undefined)?.allowedValue !== 'button',
    );
    expect(fromOtherBranches).toEqual([]);
  });

  it('collapses oneOf noise for a layout widget missing a required field', () => {
    // A `grid` with no `children` previously surfaced ~100 errors including spurious accordion
    // hints like "Missing required property `sections`". Should now collapse to one clean error.
    const result = validateFormDefinition({
      formDefinition: {
        form: [{ kind: 'layout', type: 'grid', props: { gap: 'sm' } }],
      },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.path).toBe('/form/0');
    expect(result.errors[0]!.message).toMatch(/Missing required property `children`/);
  });

  it('collapses validator oneOf noise for an invalid format', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'email',
            validator: { type: 'string', format: 'mail' },
          },
        ],
      },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.path).toBe('/form/0/validator/format');
    expect(result.errors[0]!.suggestion).toMatch(/email/);
  });

  it('finds typos in deeply nested children', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [
          {
            kind: 'layout',
            type: 'grid',
            props: { direction: 'column' },
            children: [{ kind: 'input', type: 'textimput', path: 'name' }],
          },
        ],
      },
    });
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.path).toBe('/form/0/children/0/type');
    expect(result.errors[0]!.suggestion).toMatch(/textinput/);
  });

  it('flags unbalanced parens in reactive expressions', () => {
    const result = validateFormDefinition({
      formDefinition: {
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'name',
            include: { when: '($form.foo === "bar"' },
          },
        ],
      },
    });
    expect(result.expressionWarnings.some((w) => /Unclosed/.test(w.message))).toBe(true);
  });

  describe('on of a display widget', () => {
    const validateList = (on: unknown, states?: Record<string, string>) =>
      validateFormDefinition({
        formDefinition: {
          ...(states === undefined ? {} : { states }),
          form: [{ uid: 'list', kind: 'display', type: 'app-list', on } as never],
        },
      });

    it('accepts a click name on a custom display', () => {
      const result = validateList({ click: 'open' });

      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.warnings).toEqual([]);
    });

    it('accepts a click name with a state suffix on a custom display', () => {
      const result = validateList(
        { click: 'open', 'click.vip': 'openVip' },
        { vip: '$form.vip === true' },
      );

      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it.each(['load', 'change', 'filter', 'blur', 'rowClick', 'load.vip', 'click.a.b'])(
      'names %s as an unknown property of on of a custom display',
      (name) => {
        const result = validateList({ [name]: 'handler' });

        expect(result.valid).toBe(false);
        expect(result.errors).toHaveLength(1);
        expect(result.errors[0]).toMatchObject({
          path: '/form/0/on',
          message: `Unknown property \`${name}\` at \`/form/0/on\``,
          keyword: 'additionalProperties',
          params: { additionalProperty: name },
        });
      },
    );

    it.each([
      {
        name: 'a list',
        on: [],
        error: {
          path: '/form/0/on',
          message: 'Expected type object at `/form/0/on`, got array',
          keyword: 'type',
          params: { type: 'object' },
        },
      },
      {
        name: 'null',
        on: null,
        error: {
          path: '/form/0/on',
          message: 'Expected type object at `/form/0/on`, got null',
          keyword: 'type',
          params: { type: 'object' },
        },
      },
      {
        name: 'an object with a click name that is a number',
        on: { click: 42 },
        error: {
          path: '/form/0/on/click',
          message: 'Expected type string at `/form/0/on/click`, got 42',
          keyword: 'type',
          params: { type: 'string' },
        },
      },
    ])('reports on of a custom display that is $name', ({ on, error }) => {
      const result = validateList(on);

      expect(result.valid).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toMatchObject(error);
    });

    it.each([
      { type: 'alert', props: { text: 'Saved' } },
      { type: 'badge', props: { text: 'New' } },
      { type: 'image', props: { src: 'a.png', alt: 'A' } },
      { type: 'markdownText', props: { md: '# Hi' } },
      { type: 'progress', props: { label: 'Loading' } },
      { type: 'spinner', props: undefined },
      {
        type: 'table',
        props: {
          caption: 'Customers',
          columns: [{ key: 'name', label: 'Name' }],
          rows: [{ name: 'Ada' }],
        },
      },
      { type: 'typography', props: { text: 'Hi' } },
    ])('keeps on an unknown property of the gui display $type', ({ type, props }) => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [
            {
              uid: 'd',
              kind: 'display',
              type,
              ...(props === undefined ? {} : { props }),
              on: { click: 'open' },
            } as never,
          ],
        },
      });

      expect(result.valid).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toMatchObject({
        path: '/form/0',
        message: 'Unknown property `on` at `/form/0`',
        keyword: 'unevaluatedProperties',
        params: { unevaluatedProperty: 'on' },
      });
    });
  });

  // Defensive-coding rules (R1-R4), each with a positive (must flag) and a negative case.

  const formWith = (when: string) => ({
    formDefinition: {
      form: [{ kind: 'input', type: 'textinput', path: 'x', include: { when } }],
    },
  });
  const has = (result: { expressionWarnings: Array<{ message: string }> }, pattern: RegExp) =>
    result.expressionWarnings.some((w) => pattern.test(w.message));

  describe('R1 - loose equality', () => {
    it('flags loose `==`', () => {
      const r = validateFormDefinition(formWith('$form.x == "y"'));
      expect(has(r, /loose equality/)).toBe(true);
    });
    it('flags loose `!=`', () => {
      const r = validateFormDefinition(formWith('$form.x != null'));
      expect(has(r, /loose equality/)).toBe(true);
    });
    it('does not flag strict `===`/`!==`', () => {
      const r = validateFormDefinition(formWith('$form.x === "y" && $form.y !== undefined'));
      expect(has(r, /loose equality/)).toBe(false);
    });
  });

  describe('R2 - negation of reference', () => {
    it('flags `!$form.x`', () => {
      const r = validateFormDefinition(formWith('!$form.x'));
      expect(has(r, /negates a `\$form/)).toBe(true);
    });
    it('flags `! $form.user?.name` (with whitespace, with optional chain)', () => {
      const r = validateFormDefinition(formWith('! $form.user?.name'));
      expect(has(r, /negates a `\$form/)).toBe(true);
    });
    it('does not flag `!==` / `!=` operators', () => {
      const r = validateFormDefinition(formWith('$form.x !== undefined'));
      expect(has(r, /negates a `\$form/)).toBe(false);
    });
  });

  describe('R3 - chained access without optional chaining', () => {
    it('flags `$form.user.name`', () => {
      const r = validateFormDefinition(formWith('$form.user.name === "Joan"'));
      expect(has(r, /optional chaining/)).toBe(true);
    });
    it('flags `$form.a?.b.c` (last hop unsafe)', () => {
      const r = validateFormDefinition(formWith('$form.a?.b.c === 1'));
      expect(has(r, /optional chaining/)).toBe(true);
    });
    it('does not flag fully optional-chained access', () => {
      const r = validateFormDefinition(formWith('$form.user?.name === "Joan"'));
      expect(has(r, /optional chaining/)).toBe(false);
    });
    it('does not flag single-level access `$form.x`', () => {
      const r = validateFormDefinition(formWith('$form.x === 1'));
      expect(has(r, /optional chaining/)).toBe(false);
    });
  });

  describe('R4 - reference as truthy/falsy boolean', () => {
    it('flags a bare reference `$form.x`', () => {
      const r = validateFormDefinition(formWith('$form.x'));
      expect(has(r, /directly as a boolean/)).toBe(true);
    });
    it('flags reference before `&&`', () => {
      const r = validateFormDefinition(formWith('$form.x && $form.y === "z"'));
      expect(has(r, /directly as a boolean/)).toBe(true);
    });
    it('flags reference before ternary `?`', () => {
      const r = validateFormDefinition(formWith('$form.x ? true : false'));
      expect(has(r, /directly as a boolean/)).toBe(true);
    });
    it('flags trailing reference after `||`', () => {
      const r = validateFormDefinition(formWith('$form.x === "z" || $form.y'));
      expect(has(r, /directly as a boolean/)).toBe(true);
    });
    it('does not flag optional chaining `?.` (must not be confused with ternary)', () => {
      const r = validateFormDefinition(formWith('$form.user?.name === "Joan"'));
      expect(has(r, /directly as a boolean/)).toBe(false);
    });
    it('does not flag nullish coalescing `??`', () => {
      const r = validateFormDefinition(formWith('($form.x ?? "default") === "default"'));
      expect(has(r, /directly as a boolean/)).toBe(false);
    });
    it('does not flag a reference used as a comparison RHS', () => {
      const r = validateFormDefinition(formWith('$form.x === $form.y'));
      expect(has(r, /directly as a boolean/)).toBe(false);
    });
    it('does not flag idiomatic length checks', () => {
      const r = validateFormDefinition(formWith('$form.items?.length > 0'));
      expect(has(r, /directly as a boolean/)).toBe(false);
    });
  });

  describe('R5 - comparison/arithmetic on possibly-undefined leaf', () => {
    it('flags `$form.x > 180`', () => {
      const r = validateFormDefinition(formWith('$form.size > 180'));
      expect(has(r, /comparison or arithmetic/)).toBe(true);
    });
    it('flags `$form.user?.age >= 18` even with optional chain (leaf still possibly undefined)', () => {
      const r = validateFormDefinition(formWith('$form.user?.age >= 18'));
      expect(has(r, /comparison or arithmetic/)).toBe(true);
    });
    it('flags arithmetic `$form.x + 1`', () => {
      const r = validateFormDefinition(formWith('$form.x + 1 === 2'));
      expect(has(r, /comparison or arithmetic/)).toBe(true);
    });
    it('does not flag strict equality `===`', () => {
      const r = validateFormDefinition(formWith('$form.x === 180'));
      expect(has(r, /comparison or arithmetic/)).toBe(false);
    });
    it('does not flag nullish coalescing `??`', () => {
      const r = validateFormDefinition(formWith('($form.x ?? 0) > 180'));
      // The ref `$form.x` here is operand of `??`, not `>`. The wrapper `(... ?? 0)` is what's > 180.
      expect(has(r, /comparison or arithmetic/)).toBe(false);
    });
    it('flags `$index > 0` outside a repeater template, not comparison/arithmetic', () => {
      const r = validateFormDefinition(formWith('$index > 0'));
      expect(has(r, /only available inside a repeater/)).toBe(true);
      expect(has(r, /does not reference/)).toBe(false);
      expect(has(r, /comparison or arithmetic/)).toBe(false);
    });
    it('does not flag a guarded comparison', () => {
      const r = validateFormDefinition(formWith('$form.size !== undefined && $form.size > 180'));
      expect(has(r, /comparison or arithmetic/)).toBe(false);
    });
  });

  describe('$item / $index repeater template scope', () => {
    const repeaterFormWith = (when: string, md = '## Row') => ({
      formDefinition: {
        form: [
          {
            kind: 'input',
            type: 'repeater',
            path: 'lineItems',
            props: {
              template: {
                kind: 'layout',
                type: 'grid',
                props: { direction: 'column' },
                children: [
                  {
                    kind: 'display',
                    type: 'markdownText',
                    props: { md },
                    include: { when },
                  },
                ],
              },
            },
          },
        ],
      },
    });

    it('accepts `$item` in a `when` inside a repeater template', () => {
      const r = validateFormDefinition(repeaterFormWith('$item.quantity !== undefined'));
      expect(has(r, /only available inside a repeater/)).toBe(false);
      expect(has(r, /does not reference/)).toBe(false);
    });

    it('accepts `$index` in a `when` inside a repeater template', () => {
      const r = validateFormDefinition(repeaterFormWith('$index === 0'));
      expect(has(r, /only available inside a repeater/)).toBe(false);
      expect(has(r, /does not reference/)).toBe(false);
    });

    it('accepts `$item` in an interpolation slot inside a repeater template', () => {
      const r = validateFormDefinition(
        repeaterFormWith(
          '$item.quantity !== undefined',
          '**Total:** {{(($item.quantity ?? 0) * ($item.unitPrice ?? 0)).toFixed(2)}}',
        ),
      );
      expect(
        r.interpolationWarnings.some((w) => /only available inside a repeater/.test(w.message)),
      ).toBe(false);
      expect(r.interpolationWarnings.some((w) => /does not reference/.test(w.message))).toBe(false);
    });

    it('flags `$item` in a `when` outside a repeater template', () => {
      const r = validateFormDefinition(formWith('$item.quantity !== undefined'));
      expect(has(r, /only available inside a repeater/)).toBe(true);
      expect(has(r, /does not reference/)).toBe(false);
    });

    it('flags `$item` in an interpolation slot outside a repeater template', () => {
      const r = validateFormDefinition({
        formDefinition: {
          form: [
            {
              kind: 'display',
              type: 'markdownText',
              props: { md: '{{$item.quantity}}' },
            },
          ],
        },
      });
      expect(
        r.interpolationWarnings.some((w) => /only available inside a repeater/.test(w.message)),
      ).toBe(true);
    });

    it('flags `$item` in a `states` expression (global scope)', () => {
      const r = validateFormDefinition({
        formDefinition: {
          states: { hasQuantity: '$item.quantity !== undefined' },
          form: [{ kind: 'input', type: 'textinput', path: 'x' }],
        },
      });
      expect(has(r, /only available inside a repeater/)).toBe(true);
    });

    it('applies the defensive rules to `$item` references inside templates', () => {
      const r = validateFormDefinition(repeaterFormWith('!$item.done'));
      expect(has(r, /negates a `\$form/)).toBe(true);
    });
  });

  describe('$fn host function scope', () => {
    it('accepts a pure-$fn `when` expression with no other root reference', () => {
      const r = validateFormDefinition(formWith('$fn.isWeekendPromo()'));
      expect(has(r, /does not reference/)).toBe(false);
    });

    it('accepts $fn combined with $form arguments', () => {
      const r = validateFormDefinition(formWith('$fn.hasItems($form.items)'));
      expect(has(r, /does not reference/)).toBe(false);
    });

    it('accepts a pure-$fn interpolation slot', () => {
      const r = validateFormDefinition({
        formDefinition: {
          form: [
            {
              kind: 'display',
              type: 'markdownText',
              props: { md: '**Total:** {{$fn.grandTotal($form.lineItems)}}' },
            },
          ],
        },
      });
      expect(r.interpolationWarnings.some((w) => /does not reference/.test(w.message))).toBe(false);
    });

    it('accepts a pure-$fn `states` expression', () => {
      const r = validateFormDefinition({
        formDefinition: {
          states: { promo: '$fn.isWeekendPromo()' },
          form: [{ kind: 'input', type: 'textinput', path: 'x' }],
        },
      });
      expect(has(r, /does not reference/)).toBe(false);
    });

    it('still flags a bare identifier without any scope root', () => {
      const r = validateFormDefinition(formWith('isWeekendPromo()'));
      expect(has(r, /does not reference/)).toBe(true);
    });
  });

  it('leaves existing idiomatic safe expressions unflagged', () => {
    // Composite safe expression touching all four new rules.
    const r = validateFormDefinition({
      formDefinition: {
        states: {
          systemMessage: '$meta.systemMessage !== undefined',
          remote: '$form.details?.isRemote === true',
        },
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'name',
            include: { when: '$form.terms === true && $form.user?.name !== undefined' },
          },
        ],
      },
    });
    expect(r.expressionWarnings).toEqual([]);
  });

  describe('card regions', () => {
    const text = { uid: 'text', kind: 'display', type: 'typography', props: { text: 'Seats' } };
    const choose = {
      uid: 'choose',
      kind: 'action',
      type: 'link',
      label: 'Choose',
      props: { href: '/checkout', variant: 'button' },
    };
    const card = (props: Record<string, unknown>, children: unknown[]) => ({
      formDefinition: { form: [{ uid: 'plan', kind: 'layout', type: 'card', props, children }] },
    });
    const cardErrors = (r: ReturnType<typeof validateFormDefinition>) =>
      r.errors.filter((e) => e.keyword === 'cardRegion');

    it('accepts a card whose regions each name a different child', () => {
      const r = validateFormDefinition(card({ body: 'text', footer: 'choose' }, [text, choose]));

      expect(r.errors).toEqual([]);
      expect(r.valid).toBe(true);
    });

    it('rejects a region that names no child, which the schema alone accepts', () => {
      const r = validateFormDefinition(card({ body: 'text', footer: 'buy' }, [text]));

      expect(r.valid).toBe(false);
      expect(cardErrors(r)).toEqual([
        expect.objectContaining({ path: '/form/0/props/footer', keyword: 'cardRegion' }),
      ]);
    });

    it('rejects two regions that name the same child', () => {
      const r = validateFormDefinition(card({ body: 'text', footer: 'text' }, [text]));

      expect(r.valid).toBe(false);
      expect(cardErrors(r).map((e) => e.path)).toEqual(['/form/0/props/footer']);
    });

    it('rejects a child that no region names', () => {
      const r = validateFormDefinition(card({ body: 'text' }, [text, choose]));

      expect(r.valid).toBe(false);
      expect(cardErrors(r)).toEqual([
        expect.objectContaining({
          path: '/form/0/children/1',
          message:
            'The card "plan" has a child "choose" that no region names, so it does not render.',
        }),
      ]);
    });
  });

  describe('chart keys', () => {
    const chart = (props: Record<string, unknown>) => ({
      formDefinition: {
        form: [
          {
            uid: 'revenue',
            kind: 'display',
            type: 'chart',
            props: {
              chartType: 'bar',
              caption: 'Revenue',
              rows: [{ quarter: 'Q1', y2025: 12 }],
              x: 'quarter',
              series: [{ key: 'y2025', name: '2025' }],
              ...props,
            },
          },
        ],
      },
    });
    const chartErrors = (r: ReturnType<typeof validateFormDefinition>) =>
      r.errors.filter((e) => e.keyword === 'chartKey');

    it('accepts a chart whose x and series keys are keys of its rows', () => {
      const r = validateFormDefinition(chart({}));

      expect(r.errors).toEqual([]);
      expect(r.valid).toBe(true);
    });

    it('rejects an x and a series key that no row has, which the schema alone accepts', () => {
      const r = validateFormDefinition(
        chart({ x: 'month', series: [{ key: 'y2024', name: '2024' }] }),
      );

      expect(r.valid).toBe(false);
      expect(chartErrors(r).map((e) => e.path)).toEqual([
        '/form/0/props/x',
        '/form/0/props/series/0/key',
      ]);
    });

    it('accepts any keys when the rows come from the data', () => {
      const r = validateFormDefinition(chart({ rows: '{{ $form.sales }}', x: 'month' }));

      expect(chartErrors(r)).toEqual([]);
      expect(r.valid).toBe(true);
    });

    it('warns about a pie with more than one series, which still draws', () => {
      const r = validateFormDefinition(
        chart({
          chartType: 'pie',
          rows: [{ quarter: 'Q1', y2025: 12, y2026: 14 }],
          series: [
            { key: 'y2025', name: '2025' },
            { key: 'y2026', name: '2026' },
          ],
        }),
      );

      expect(r.valid).toBe(true);
      expect(r.errors).toEqual([]);
      expect(r.warnings).toEqual([
        expect.objectContaining({ path: '/form/0/props/series', keyword: 'pieSeries' }),
      ]);
    });
  });

  describe('boolean validator semantics (the mandatory-checkbox trap)', () => {
    const booleanWarnings = (r: ReturnType<typeof validateFormDefinition>) =>
      r.warnings.filter((w) => w.keyword === 'booleanValidator');

    it('warns on `required: true` without `const` - it does not force the box checked', () => {
      const r = validateFormDefinition({
        formDefinition: {
          form: [
            {
              kind: 'input',
              type: 'checkbox',
              path: 'terms',
              label: 'Accept terms',
              validator: { type: 'boolean', required: true },
            },
          ],
        },
      });
      // Advisory - half a recipe is legal, just rarely intended.
      expect(r.valid).toBe(true);
      const warnings = booleanWarnings(r);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].path).toBe('/form/0/validator');
      expect(warnings[0].message).toMatch(/`false` is a valid boolean/);
      expect(warnings[0].suggestion).toMatch(/`const: true`/);
    });

    it('warns on `const: true` without `required` - the pristine undefined passes', () => {
      const r = validateFormDefinition({
        formDefinition: {
          form: [
            {
              kind: 'input',
              type: 'checkbox',
              path: 'terms',
              validator: { type: 'boolean', const: true },
            },
          ],
        },
      });
      expect(r.valid).toBe(true);
      const warnings = booleanWarnings(r);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].message).toMatch(/pristine value passes/);
      expect(warnings[0].suggestion).toMatch(/`required: true`/);
    });

    it('stays quiet on the full recipe and on non-boolean validators', () => {
      const r = validateFormDefinition({
        formDefinition: {
          form: [
            {
              kind: 'input',
              type: 'checkbox',
              path: 'terms',
              validator: { type: 'boolean', required: true, const: true },
            },
            {
              kind: 'input',
              type: 'textinput',
              path: 'name',
              validator: { type: 'string', required: true },
            },
          ],
        },
      });
      expect(r.valid).toBe(true);
      expect(booleanWarnings(r)).toEqual([]);
    });

    it('finds the trap on widgets nested inside layouts', () => {
      const r = validateFormDefinition({
        formDefinition: {
          form: [
            {
              kind: 'layout',
              type: 'grid',
              props: { direction: 'column' },
              children: [
                {
                  kind: 'input',
                  type: 'checkbox',
                  path: 'terms',
                  validator: { type: 'boolean', required: true },
                },
              ],
            },
          ],
        },
      });
      expect(r.valid).toBe(true);
      const warnings = booleanWarnings(r);
      expect(warnings).toHaveLength(1);
      expect(warnings[0].path).toBe('/form/0/children/0/validator');
    });
  });
  describe('runtime expression check', () => {
    const heading = (fields: Record<string, unknown>) => ({
      kind: 'display',
      type: 'heading',
      props: { text: 'Title' },
      ...fields,
    });

    it.each([
      [
        'a when rule',
        heading({ include: { when: "(x => x).constructor('return 1')()" } }),
        'reactiveExpression',
        '/form/0/include/when',
      ],
      [
        'a {{ }} slot',
        heading({ props: { text: "{{ $form.tags.push('x') }}" } }),
        'stringInterpolation',
        '/form/0/props/text',
      ],
      [
        'an i18n param',
        heading({
          props: {
            text: { key: 'greeting', params: { name: "$formX || ($form.injected = 'yes')" } },
          },
        }),
        'stringInterpolation',
        '/form/0/props/text/params/name',
      ],
    ])('reports %s that the runtime rejects as an error', (_site, widget, keyword, errorPath) => {
      const result = validateFormDefinition({ formDefinition: { form: [widget] } });

      expect(result.valid).toBe(false);
      const rejection = result.errors.find((error) => error.keyword === keyword);
      expect(rejection?.message).toMatch(/^EXPRESSION_REJECTED: /);
      expect(rejection?.path).toBe(errorPath);
    });

    it('rejects a states expression that writes into the data', () => {
      const result = validateFormDefinition({
        formDefinition: { states: { active: '($form.a = 1) === 1' }, form: [heading({})] },
      });

      expect(result.valid).toBe(false);
      expect(result.errors.some((error) => error.path === '/states/active')).toBe(true);
    });

    it('keeps an issue that fails only with the strict policy in expressionWarnings', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [heading({ include: { when: "$form.name?.startsWith('A') === true" } })],
        },
      });

      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
      const warning = result.expressionWarnings.find((w) => w.message.includes('"startsWith"'));
      expect(warning?.failsAtRuntime).toBe(false);
    });

    it('names the allowed methods only in the suggestion of a method outside the list', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [
            heading({ include: { when: "$form.name?.startsWith('A') === true" } }),
            heading({ include: { when: '$form.items.map(({ id }) => id).length > 0' } }),
            heading({ include: { when: '$fn.total(...$form.items) > 0' } }),
            heading({ include: { when: '$form.items.map(item => { id: item.id }).length > 0' } }),
          ],
        },
      });

      expect(result.valid).toBe(true);
      const suggestionOf = (messagePart: string) =>
        result.expressionWarnings.find((warning) => warning.message.includes(messagePart))
          ?.suggestion;
      const policies =
        'The default `expressionPolicy: "warn"` runs this expression and prints a dev warning, `expressionPolicy: "strict"` rejects it.';
      expect(suggestionOf('"startsWith"')).toContain('Use one of the allowed methods (map, ');
      expect(suggestionOf('"startsWith"')).toContain(
        `called with \`$fn.<name>(...)\`. ${policies}`,
      );
      for (const messagePart of [
        'A destructured parameter',
        'A spread in call arguments',
        'An arrow function body in braces',
      ]) {
        expect(suggestionOf(messagePart)).toBe(
          `Change the expression as the message says. ${policies}`,
        );
      }
    });
  });

  describe('repeated uids', () => {
    const textInput = (path: string, uid?: string) => ({
      kind: 'input',
      type: 'textinput',
      path,
      ...(uid === undefined ? {} : { uid }),
    });
    const heading = (uid?: string) => ({
      kind: 'display',
      type: 'heading',
      props: { text: 'Title' },
      ...(uid === undefined ? {} : { uid }),
    });
    const grid = (children: unknown[]) => ({ kind: 'layout', type: 'grid', children });
    const repeaterWith = (path: string, children: unknown[]) => ({
      kind: 'input',
      type: 'repeater',
      path,
      props: { template: grid(children) },
    });
    const chunkReference = { $ref: './contact.form-chunk.json' };
    const duplicateUidErrors = (result: ReturnType<typeof validateFormDefinition>) =>
      result.errors.filter((error) => error.keyword === 'duplicateUid');
    const effect = 'The form reports error code 21 when it starts.';

    it('names the concrete row uid and both owners when an implicit uid can overlap it', () => {
      const form = [
        { ...textInput('a'), type: 'x-b[3]' },
        repeaterWith('list', [heading('a-x-b')]),
      ];
      const result = validateFormDefinition({ formDefinition: { form } });
      expect(result.valid).toBe(false);
      expect(duplicateUidErrors(result)).toMatchObject([
        {
          path: '/form/1/props/template/children/0',
          params: { uid: 'a-x-b[3]', firstWidgetPath: '/form/0' },
          message: expect.stringContaining(
            'The uid `a-x-b[3]` can also identify the widget at `/form/0`',
          ),
        },
      ]);
      expect(
        validateFormDefinition({
          formDefinition: { form: [{ ...form[0], uid: 'other' }, form[1]] },
        }).valid,
      ).toBe(true);
    });

    it.each([
      {
        name: 'two widgets with the same written uid at the top level',
        form: [textInput('home', 'phone'), textInput('mobile', 'phone')],
        errorPaths: ['/form/1'],
        firstPath: '/form/0',
        messageParts: ['The uid `phone` is already the uid of the widget at `/form/0`.', effect],
      },
      {
        name: 'two inputs with no uid and the same derived uid at the top level',
        form: [textInput('email'), textInput('email')],
        errorPaths: ['/form/1'],
        firstPath: '/form/0',
        messageParts: ['`email-textinput`', 'from `path` and `type`', effect],
      },
      {
        name: 'two widgets with the same written uid in a repeater template',
        form: [
          repeaterWith('contacts', [
            textInput('contacts.items.home', 'phone'),
            textInput('contacts.items.mobile', 'phone'),
          ]),
        ],
        errorPaths: ['/form/0/props/template/children/1'],
        firstPath: '/form/0/props/template/children/0',
        messageParts: ['`phone`', effect],
      },
      {
        name: 'two inputs with no uid and the same derived uid in a repeater template',
        form: [
          repeaterWith('contacts', [
            textInput('contacts.items.email'),
            textInput('contacts.items.email'),
          ]),
        ],
        errorPaths: ['/form/0/props/template/children/1'],
        firstPath: '/form/0/props/template/children/0',
        messageParts: ['`contacts.items.email-textinput`', effect],
      },
      {
        name: 'the same template uid in two repeaters next to each other',
        form: [
          repeaterWith('home', [textInput('home.items.street', 'street')]),
          repeaterWith('work', [textInput('work.items.street', 'street')]),
        ],
        errorPaths: ['/form/1/props/template/children/0'],
        firstPath: '/form/0/props/template/children/0',
        messageParts: ['`street`', effect],
      },
      {
        name: 'a repeated uid inside a layout inside a layout',
        form: [grid([grid([textInput('email')])]), textInput('email')],
        errorPaths: ['/form/1'],
        firstPath: '/form/0/children/0/children/0',
        messageParts: ['`email-textinput`', effect],
      },
      {
        name: 'the same uid in the templates of two repeaters inside repeaters',
        form: [
          repeaterWith('teams', [
            repeaterWith('teams.items.devs', [textInput('teams.items.devs.items.name', 'name')]),
          ]),
          repeaterWith('groups', [
            repeaterWith('groups.items.members', [
              textInput('groups.items.members.items.name', 'name'),
            ]),
          ]),
        ],
        errorPaths: ['/form/1/props/template/children/0/props/template/children/0'],
        firstPath: '/form/0/props/template/children/0/props/template/children/0',
        messageParts: ['`name`', effect],
      },
      {
        name: 'a written uid that is the derived uid of another input',
        form: [textInput('email'), textInput('other', 'email-textinput')],
        errorPaths: ['/form/1'],
        firstPath: '/form/0',
        messageParts: ['`email-textinput`', effect],
      },
      {
        name: 'a written uid that is the position uid of another widget',
        form: [heading('#0.1'), heading()],
        errorPaths: ['/form/1'],
        firstPath: '/form/0',
        messageParts: ['`#0.1`', 'from its position', effect],
      },
      {
        name: 'a repeated uid with a chunk reference between the widgets',
        form: [textInput('email'), chunkReference, textInput('email')],
        errorPaths: ['/form/2'],
        firstPath: '/form/0',
        messageParts: ['`email-textinput`', effect],
      },
      {
        name: 'three widgets with the same uid',
        form: [textInput('a', 'name'), textInput('b', 'name'), textInput('c', 'name')],
        errorPaths: ['/form/1', '/form/2'],
        firstPath: '/form/0',
        messageParts: ['`name`', effect],
      },
      {
        name: 'the same uid at the top level and in a repeater template',
        form: [
          textInput('home', 'phone'),
          repeaterWith('contacts', [textInput('contacts.items.phone', 'phone')]),
        ],
        errorPaths: ['/form/1/props/template/children/0'],
        firstPath: '/form/0',
        messageParts: ['`phone`', effect],
      },
      {
        name: 'the same uid in a repeater template and in the template of a repeater inside it',
        form: [
          repeaterWith('teams', [
            textInput('teams.items.name', 'name'),
            repeaterWith('teams.items.devs', [textInput('teams.items.devs.items.name', 'name')]),
          ]),
        ],
        errorPaths: ['/form/0/props/template/children/1/props/template/children/0'],
        firstPath: '/form/0/props/template/children/0',
        messageParts: ['`name`', effect],
      },
    ])(
      'reports $name as an error on each later widget',
      ({ form, errorPaths, firstPath, messageParts }) => {
        const result = validateFormDefinition({ formDefinition: { form } });

        expect(result.valid).toBe(false);
        const errors = duplicateUidErrors(result);
        expect(errors.map((error) => error.path)).toEqual(errorPaths);
        for (const error of errors) {
          expect(error.message).toContain(`\`${firstPath}\``);
          for (const part of messageParts) {
            expect(error.message).toContain(part);
          }
          expect(error.suggestion).toBe('Give one of the two widgets another `uid`.');
        }
      },
    );

    it('names the root layout of the form for the uid #0', () => {
      const result = validateFormDefinition({ formDefinition: { form: [heading('#0')] } });

      expect(result.valid).toBe(false);
      const errors = duplicateUidErrors(result);
      expect(errors).toHaveLength(1);
      expect(errors[0]?.path).toBe('/form/0');
      expect(errors[0]?.message).toContain('the root layout that the form creates');
      expect(errors[0]?.suggestion).toBe('Give this widget another `uid`.');
    });

    it.each([
      {
        name: 'widgets whose written and derived uids are all different',
        form: [
          textInput('email'),
          { kind: 'input', type: 'number', path: 'email' },
          textInput('phone', 'phone'),
          grid([textInput('street')]),
          grid([textInput('city')]),
          repeaterWith('contacts', [
            textInput('contacts.items.email'),
            textInput('contacts.items.phone'),
          ]),
        ],
      },
    ])('accepts $name', ({ form }) => {
      const result = validateFormDefinition({ formDefinition: { form } });

      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('reports no repeated uid for inputs whose path or type is not a string', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [
            { kind: 'input', type: 'textinput' },
            { kind: 'input', type: 'textinput' },
            { kind: 'input', type: 'textinput', path: 5 },
            { kind: 'input', type: 'textinput', path: 5 },
            { kind: 'input', type: 5, path: 'email' },
            { kind: 'input', type: 5, path: 'email' },
          ],
        },
      });

      expect(result.valid).toBe(false);
      expect(duplicateUidErrors(result)).toEqual([]);
    });
  });

  describe('written uids that the form rejects', () => {
    const textInput = (path: string, uid?: string) => ({
      kind: 'input',
      type: 'textinput',
      path,
      ...(uid === undefined ? {} : { uid }),
    });
    const repeaterWith = (path: string, children: unknown[]) => ({
      kind: 'input',
      type: 'repeater',
      path,
      props: { template: { kind: 'layout', type: 'grid', children } },
    });
    const invalidUidErrors = (result: ReturnType<typeof validateFormDefinition>) =>
      result.errors.filter((error) => error.keyword === 'invalidUid');

    it.each([
      {
        name: 'a name that every JavaScript object has',
        form: [textInput('name', 'toString')],
        errorPath: '/form/0',
        uid: 'toString',
        rule: 'is a name that every JavaScript object has.',
      },
      {
        name: 'the name __proto__ in a repeater template',
        form: [repeaterWith('contacts', [textInput('contacts.items.phone', '__proto__')])],
        errorPath: '/form/0/props/template/children/0',
        uid: '__proto__',
        rule: 'is a name that every JavaScript object has.',
      },
      {
        name: 'a uid that ends with an index in brackets',
        form: [
          repeaterWith('contacts', [textInput('contacts.items.phone', 'phone')]),
          textInput('outside', 'phone[0]'),
        ],
        errorPath: '/form/1',
        uid: 'phone[0]',
        rule: 'ends with an index in brackets.',
      },
      {
        name: 'a uid with two indexes in a repeater template',
        form: [repeaterWith('rows', [textInput('rows.items.cell', 'cell[0][1]')])],
        errorPath: '/form/0/props/template/children/0',
        uid: 'cell[0][1]',
        rule: 'ends with an index in brackets.',
      },
    ])('reports $name as an error on that widget', ({ form, errorPath, uid, rule }) => {
      const result = validateFormDefinition({ formDefinition: { form } });

      expect(result.valid).toBe(false);
      const errors = invalidUidErrors(result);
      expect(errors.map((error) => error.path)).toEqual([errorPath]);
      expect(errors[0]?.message).toContain(`Uid "${uid}" ${rule}`);
      expect(errors[0]?.message).toContain('The form reports error code 22 when it starts.');
      expect(errors[0]?.suggestion).toBe('Give this widget another `uid`.');
      expect(errors[0]?.params).toEqual({ uid });
    });

    it('gives the message of the form for the uid', () => {
      const result = validateFormDefinition({
        formDefinition: { form: [textInput('outside', 'phone[0]')] },
      });

      expect(invalidUidErrors(result)[0]?.message).toBe(
        'Uid "phone[0]" ends with an index in brackets. The form adds the row indexes to the uids of the widgets of a repeater row, so a written uid cannot end with one. The form reports error code 22 when it starts.',
      );
    });

    it.each(['toStringField', 'name[x]', 'a[0]b', 'item0'])('accepts the uid %s', (uid) => {
      const result = validateFormDefinition({
        formDefinition: { form: [textInput('name', uid)] },
      });

      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('checks no derived uid, as the form', () => {
      // The derived uid `name-textinput[0]` ends with an index, and only a written uid is checked.
      const result = validateFormDefinition({
        formDefinition: { form: [{ kind: 'input', type: 'textinput[0]', path: 'name' }] },
      });

      expect(invalidUidErrors(result)).toEqual([]);
    });
  });

  // The form gives the result of a value that is exactly one `{{ }}` with its type, in every prop
  // and in `validator`. Any other text with `{{ }}` gives a text.
  describe('a value that is exactly one {{ }}', () => {
    const validateWidget = (widget: Record<string, unknown>, states?: Record<string, string>) =>
      validateFormDefinition({
        formDefinition: { ...(states ? { states } : {}), form: [widget] },
      });
    const slider = (fields: Record<string, unknown>) => ({
      kind: 'input',
      type: 'slider',
      path: 'volume',
      ...fields,
    });
    const textInput = (fields: Record<string, unknown>) => ({
      kind: 'input',
      type: 'textinput',
      path: 'name',
      ...fields,
    });
    const messages = (result: ReturnType<typeof validateFormDefinition>) =>
      result.errors.map((error) => error.message);

    it('accepts it in a number, a boolean, a list and an object prop', () => {
      const result = validateFormDefinition({
        formDefinition: {
          form: [
            slider({ props: { maximum: '{{ $form.limit }}', format: '{{ $meta.volumeFormat }}' } }),
            {
              kind: 'input',
              type: 'textarea',
              path: 'notes',
              props: { autoGrow: '{{ $form.volume > 5 }}' },
            },
            {
              kind: 'input',
              type: 'dropdown',
              path: 'city',
              props: { items: '{{ $fn.citiesOf($form.country) }}' },
            },
            {
              kind: 'display',
              type: 'progress',
              props: { label: 'Done', value: '{{ $form.done / $form.total * 100 }}' },
            },
          ],
        },
      });

      expect(result.errors).toEqual([]);
      expect(result.interpolationWarnings).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it('accepts it in a prop key with a state suffix', () => {
      const result = validateWidget(
        slider({ props: { maximum: 10, 'maximum.vip': '{{ $form.limit }}' } }),
        { vip: '$form.plan === "vip"' },
      );

      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it('accepts it as the validator, also with a state suffix', () => {
      const result = validateWidget(
        textInput({
          label: '{{ $meta.nameLabel }}',
          validator: "{{ $form.isCompany ? { type: 'string', required: true } : null }}",
          'validator.vip': '{{ $meta.vipValidator }}',
        }),
        { vip: '$form.plan === "vip"' },
      );

      expect(result.errors).toEqual([]);
      expect(result.interpolationWarnings).toEqual([]);
      expect(result.valid).toBe(true);
    });

    const inputWidgetTypes = listWidgetTypes().filter(
      (widgetType) => getWidgetSpec({ widgetType }).kind === 'input',
    );

    it.each(inputWidgetTypes)(
      'accepts it as the validator of %s, also with a state suffix',
      (widgetType) => {
        const example = getWidgetSpec({ widgetType }).example as Record<string, unknown>;
        const result = validateWidget(
          { ...example, validator: '{{ $meta.rules }}', 'validator.vip': '{{ $meta.vipRules }}' },
          { vip: '$form.plan === "vip"' },
        );

        expect(result.errors).toEqual([]);
        expect(result.valid).toBe(true);
      },
    );

    it('accepts it as the validator of a custom input', () => {
      const result = validateWidget({
        kind: 'input',
        type: 'acme-picker',
        path: 'pick',
        validator: '{{ $meta.pickValidator }}',
      });

      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it('accepts an empty {{ }} in a number prop and warns about the empty slot', () => {
      const result = validateWidget(slider({ props: { maximum: '{{}}' } }));

      expect(result.valid).toBe(true);
      expect(result.interpolationWarnings.map((warning) => warning.message)).toEqual([
        'String interpolation slot is empty.',
      ]);
    });

    it('reports a plain text in a number prop with one error', () => {
      const result = validateWidget(slider({ props: { maximum: 'ten' } }));

      expect(result.valid).toBe(false);
      expect(messages(result)).toEqual([
        'Expected type number at `/form/0/props/maximum`, got "ten"',
      ]);
    });

    it('reports a boolean in a number prop with one error', () => {
      const result = validateWidget(slider({ props: { maximum: true } }));

      expect(result.valid).toBe(false);
      expect(messages(result)).toEqual([
        'Expected type number at `/form/0/props/maximum`, got true',
      ]);
    });

    it('reports a wrong item of a list prop with the error of the item only', () => {
      const result = validateWidget({
        kind: 'input',
        type: 'dropdown',
        path: 'city',
        props: { items: [true] },
      });

      expect(result.valid).toBe(false);
      expect(messages(result)).toEqual([
        'Expected type string|number|object at `/form/0/props/items/0`, got true',
      ]);
    });

    it('reports two equal errors of a wrong item of a list one time', () => {
      const result = validateWidget({
        kind: 'action',
        type: 'menuButton',
        props: { items: [true] },
      });

      expect(result.valid).toBe(false);
      expect(messages(result)).toEqual([
        'Expected type object at `/form/0/props/items/0`, got true',
        'Value at `/form/0/props/items/0` does not match any allowed variant',
      ]);
    });

    const REMOVE_THE_SPACE = /^Remove the space or the line break outside the `{{ }}`\./;
    const BUILD_ONE_TEMPLATE = /^This value gives a text\./;
    const END_THE_TEMPLATE_LATER = /^The first `}}` ends the `{{ }}`\./;
    const suggestionsAboutTheTemplate = (result: ReturnType<typeof validateFormDefinition>) =>
      result.errors
        .map((error) => error.suggestion ?? '')
        .filter(
          (suggestion) =>
            REMOVE_THE_SPACE.test(suggestion) ||
            BUILD_ONE_TEMPLATE.test(suggestion) ||
            END_THE_TEMPLATE_LATER.test(suggestion),
        );

    it.each([
      ['a space before the {{', ' {{ $form.limit }}', REMOVE_THE_SPACE],
      ['a line break after the }}', '{{ $form.limit }}\n', REMOVE_THE_SPACE],
      ['a text around the {{ }}', 'Limit: {{ $form.limit }}', BUILD_ONE_TEMPLATE],
      ['two {{ }}', '{{ $form.a }}{{ $form.b }}', BUILD_ONE_TEMPLATE],
      ['a {{ with no }}', '{{ $form.limit', BUILD_ONE_TEMPLATE],
    ])(
      'rejects %s in a number prop, and the suggestion names the cause',
      (_case, value, suggestion) => {
        const result = validateWidget(slider({ props: { maximum: value } }));

        expect(result.valid).toBe(false);
        expect(messages(result)).toEqual([
          `Expected type number at \`/form/0/props/maximum\`, got ${JSON.stringify(value)}`,
        ]);
        expect(result.errors[0]?.suggestion).toMatch(suggestion);
      },
    );

    it('gives no suggestion for a text with no {{ in a number prop', () => {
      const result = validateWidget(slider({ props: { maximum: 'ten' } }));

      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]?.suggestion).toBeUndefined();
    });

    it('gives the suggestion with every error of a prop that takes more than one type', () => {
      const result = validateWidget(slider({ props: { marks: ' {{ $form.marks }}' } }));

      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(1);
      for (const error of result.errors) {
        expect(error.path).toBe('/form/0/props/marks');
        expect(error.suggestion).toMatch(REMOVE_THE_SPACE);
      }
    });

    it('accepts it in a prop with a fixed list of texts, also with a state suffix', () => {
      const result = validateWidget(
        {
          kind: 'display',
          type: 'alert',
          props: {
            text: 'Disk usage',
            level: "{{ $form.usage > 90 ? 'error' : 'info' }}",
            'level.critical': '{{ $meta.criticalLevel }}',
          },
        },
        { critical: '$form.usage > 95' },
      );

      expect(result.errors).toEqual([]);
      expect(result.interpolationWarnings).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it('rejects a text outside the fixed list of a prop as before', () => {
      const result = validateWidget({
        kind: 'display',
        type: 'alert',
        props: { text: 'Disk usage', level: 'superbad' },
      });

      expect(result.valid).toBe(false);
      expect(messages(result)).toEqual([
        'Value "superbad" at `/form/0/props/level` is not one of the allowed values',
      ]);
      expect(result.errors[0]?.suggestion).not.toMatch(/\{\{/);
    });

    it('rejects a text around the {{ }} in a prop with a fixed list of texts, and the suggestion names the cause', () => {
      const result = validateWidget({
        kind: 'display',
        type: 'alert',
        props: { text: 'Disk usage', level: 'level-{{ $form.level }}' },
      });

      expect(result.valid).toBe(false);
      expect(messages(result)).toEqual([
        'Value "level-{{ $form.level }}" at `/form/0/props/level` is not one of the allowed values',
      ]);
      expect(result.errors[0]?.suggestion).toMatch(BUILD_ONE_TEMPLATE);
    });

    it.each([
      ['required', undefined],
      [' {{ $meta.rule }}', REMOVE_THE_SPACE],
      ['Rule: {{ $meta.rule }}', BUILD_ONE_TEMPLATE],
    ])('rejects the text %j as the validator', (validator, suggestion) => {
      const result = validateWidget(textInput({ validator }));

      expect(result.valid).toBe(false);
      expect(messages(result)).toEqual([
        `Expected type object at \`/form/0/validator\`, got ${JSON.stringify(validator)}`,
      ]);
      if (suggestion === undefined) {
        expect(result.errors[0]?.suggestion).toBeUndefined();
      } else {
        expect(result.errors[0]?.suggestion).toMatch(suggestion);
      }
    });

    it('rejects a text with a space before the {{ as the validator with a state suffix', () => {
      const result = validateWidget(textInput({ 'validator.vip': ' {{ $meta.vipRules }}' }), {
        vip: '$form.plan === "vip"',
      });

      expect(result.valid).toBe(false);
      expect(messages(result)).toEqual([
        'Expected type object at `/form/0/validator.vip`, got " {{ $meta.vipRules }}"',
      ]);
      expect(result.errors[0]?.suggestion).toMatch(REMOVE_THE_SPACE);
    });

    it('rejects a text with a space before the {{ as the validator of a custom input', () => {
      const result = validateWidget({
        kind: 'input',
        type: 'acme-picker',
        path: 'pick',
        validator: ' {{ $meta.pickValidator }}',
      });

      expect(result.valid).toBe(false);
      expect(messages(result)).toEqual([
        'Expected type object at `/form/0/validator`, got " {{ $meta.pickValidator }}"',
      ]);
      expect(result.errors[0]?.suggestion).toMatch(REMOVE_THE_SPACE);
    });

    it('reports an unknown field of a custom input whose validator is exactly one {{ }}', () => {
      const result = validateWidget({
        kind: 'input',
        type: 'acme-picker',
        path: 'pick',
        validator: '{{ $meta.pickValidator }}',
        'validator.vip': '{{ $meta.vipValidator }}',
        colour: 'red',
      });

      expect(messages(result)).toEqual(['Unknown property `colour` at `/form/0`']);
    });

    it('reports a validator that is exactly one {{ }} as an unknown field in a widget that is no input', () => {
      const result = validateWidget({
        kind: 'display',
        type: 'alert',
        props: { text: 'Saved' },
        validator: '{{ $meta.rules }}',
      });

      expect(messages(result)).toEqual(['Unknown property `validator` at `/form/0`']);
    });

    it.each(['size', 'disabled', 'readonly', 'include', 'exclude'])(
      'rejects it in the field %s, where the form evaluates no {{ }}, with no suggestion about the {{ }}',
      (field) => {
        const result = validateWidget(textInput({ [field]: '{{ $form.value }}' }));

        expect(result.valid).toBe(false);
        expect(suggestionsAboutTheTemplate(result)).toEqual([]);
      },
    );

    it('rejects it as the action type of a button', () => {
      const result = validateWidget({
        kind: 'action',
        type: 'button',
        label: 'Save',
        actionType: '{{ $form.action }}',
      });

      expect(result.valid).toBe(false);
      expect(suggestionsAboutTheTemplate(result)).toEqual([]);
    });

    it('rejects it as the row template of a repeater', () => {
      const result = validateWidget({
        kind: 'input',
        type: 'repeater',
        path: 'rows',
        props: { template: '{{ $meta.rowTemplate }}' },
      });

      expect(result.valid).toBe(false);
      expect(messages(result)).toContain(
        'Expected type object at `/form/0/props/template`, got "{{ $meta.rowTemplate }}"',
      );
      expect(suggestionsAboutTheTemplate(result)).toEqual([]);
    });

    it('accepts it as the value of each rule of a validator object, also with a state suffix', () => {
      const result = validateWidget(
        textInput({
          validator: {
            type: 'string',
            required: '{{ $form.isCompany }}',
            minLength: '{{ $meta.codeLength }}',
            pattern: '{{ $meta.codePattern }}',
            format: '{{ $meta.codeFormat }}',
            enum: '{{ $meta.codes }}',
            const: '{{ $meta.onlyCode }}',
            messages: '{{ $meta.codeMessages }}',
          },
          'validator.vip': {
            type: 'number',
            minimum: '{{ $form.vipLowest }}',
            maximum: 100,
          },
        }),
        { vip: '$form.plan === "vip"' },
      );

      expect(result.errors).toEqual([]);
      expect(result.interpolationWarnings).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it('accepts it as a rule of the validator of a custom input', () => {
      const result = validateWidget({
        kind: 'input',
        type: 'acme-picker',
        path: 'pick',
        validator: { type: 'number', minimum: '{{ $form.lowest }}' },
      });

      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it('accepts it as a rule of the validator of an input in the row template of a repeater', () => {
      const result = validateWidget({
        kind: 'input',
        type: 'repeater',
        path: 'rows',
        props: {
          template: {
            kind: 'layout',
            type: 'grid',
            children: [textInput({ validator: { type: 'number', maximum: '{{ $item.limit }}' } })],
          },
        },
      });

      expect(result.errors).toEqual([]);
      expect(result.interpolationWarnings).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it.each([
      ['a space before the {{', ' {{ $form.lowest }}', REMOVE_THE_SPACE],
      ['a line break after the }}', '{{ $form.lowest }}\n', REMOVE_THE_SPACE],
      ['a text around the {{ }}', 'At least {{ $form.lowest }}', BUILD_ONE_TEMPLATE],
      ['two {{ }}', '{{ $form.a }}{{ $form.b }}', BUILD_ONE_TEMPLATE],
      ['a {{ with no }}', '{{ $form.lowest', BUILD_ONE_TEMPLATE],
    ])(
      'rejects %s in a number rule of a validator object, and the suggestion names the cause',
      (_case, value, suggestion) => {
        const result = validateWidget(textInput({ validator: { type: 'number', minimum: value } }));

        expect(result.valid).toBe(false);
        expect(messages(result)).toEqual([
          `Expected type number at \`/form/0/validator/minimum\`, got ${JSON.stringify(value)}`,
        ]);
        expect(result.errors[0]?.suggestion).toMatch(suggestion);
      },
    );

    it('rejects a space before the {{ in a rule of a validator with a state suffix', () => {
      const result = validateWidget(
        textInput({ 'validator.vip': { type: 'number', minimum: ' {{ $form.vipLowest }}' } }),
        { vip: '$form.plan === "vip"' },
      );

      expect(result.valid).toBe(false);
      expect(messages(result)).toEqual([
        'Expected type number at `/form/0/validator.vip/minimum`, got " {{ $form.vipLowest }}"',
      ]);
      expect(result.errors[0]?.suggestion).toMatch(REMOVE_THE_SPACE);
    });

    it('rejects a text around the {{ }} in a rule with a fixed list of texts, and the suggestion names the cause', () => {
      const result = validateWidget(
        textInput({ validator: { type: 'string', format: 'date-{{ $meta.part }}' } }),
      );

      expect(result.valid).toBe(false);
      expect(result.errors.map((error) => error.path)).toEqual(['/form/0/validator/format']);
      expect(result.errors[0]?.suggestion).toMatch(BUILD_ONE_TEMPLATE);
    });

    it('gives no suggestion for a text with no {{ in a number rule', () => {
      const result = validateWidget(textInput({ validator: { type: 'number', minimum: 'five' } }));

      expect(messages(result)).toEqual([
        'Expected type number at `/form/0/validator/minimum`, got "five"',
      ]);
      expect(result.errors[0]?.suggestion).toBeUndefined();
    });

    it.each([
      ['a prop', slider({ props: { maximum: '{{ {limit: 10}}}' } }), '/form/0/props/maximum'],
      [
        'the validator',
        textInput({ validator: "{{ {type: 'string', required: true}}}" }),
        '/form/0/validator',
      ],
      [
        'a rule of a validator object',
        textInput({ validator: { type: 'number', messages: '{{ {minimum: $meta.text}}}' } }),
        '/form/0/validator/messages',
      ],
      [
        'a prop, with a space after the }}',
        slider({ props: { maximum: '{{ {limit: 10}}} ' } }),
        '/form/0/props/maximum',
      ],
      [
        'a prop, with no space after the {{',
        slider({ props: { maximum: '{{{limit: 10}}}' } }),
        '/form/0/props/maximum',
      ],
      [
        'a prop, with an object inside an object and a space before the last }}',
        slider({ props: { maximum: '{{ {range: {limit: 10}} }}' } }),
        '/form/0/props/maximum',
      ],
    ])(
      'names the first }} as the cause for one {{ }} whose expression has a }}, in %s',
      (_case, widget, path) => {
        const result = validateWidget(widget);
        // The check of the expressions reports, at the same path, the expression that ends at the
        // first `}}`, with its own suggestion.
        const errors = result.errors.filter(
          (error) => error.path === path && error.keyword !== 'stringInterpolation',
        );

        expect(result.valid).toBe(false);
        expect(errors.length).toBeGreaterThan(0);
        for (const error of errors) {
          expect(error.suggestion).toBe(
            'The first `}}` ends the `{{ }}`. Put a space between two closing braces of the expression, and before the closing `}}`: `{{ { a: 1 } }}`.',
          );
        }
      },
    );

    it.each([
      ['a second {{ after the first }}', '{{ $form.a }} and {{ {b: 1}}}'],
      ['a text before the {{', 'Limit: {{ {limit: 10}}}'],
      ['a text after the last }}', '{{ {limit: 10}}} items'],
    ])('keeps the suggestion to build one {{ }} for %s', (_case, value) => {
      const result = validateWidget(slider({ props: { maximum: value } }));

      expect(result.errors[0]?.suggestion).toMatch(BUILD_ONE_TEMPLATE);
    });

    it.each([
      [
        'one } too many, in a prop',
        slider({ props: { maximum: '{{ $form.lowest }}}' } }),
        '/form/0/props/maximum',
      ],
      [
        'one } too many, as the validator',
        textInput({ validator: '{{ $meta.rules }}}' }),
        '/form/0/validator',
      ],
      [
        'one } too many, in a rule of a validator object',
        textInput({ validator: { type: 'number', minimum: '{{ $form.lowest }}}' } }),
        '/form/0/validator/minimum',
      ],
      [
        'one }} too many, in a prop',
        slider({ props: { maximum: '{{ $form.lowest }} }}' } }),
        '/form/0/props/maximum',
      ],
      [
        'one } too many, where the expression is an object literal',
        textInput({ validator: "{{ {type: 'string', required: true} }}}" }),
        '/form/0/validator',
      ],
    ])(
      'gives the suggestion to build one {{ }} for a whole {{ }} and then %s',
      (_case, widget, path) => {
        const result = validateWidget(widget);
        // The expression parses, so the path has only the error of the schema.
        const errors = result.errors.filter((error) => error.path === path);

        expect(result.valid).toBe(false);
        expect(errors.length).toBeGreaterThan(0);
        for (const error of errors) {
          expect(error.suggestion).toMatch(BUILD_ONE_TEMPLATE);
        }
      },
    );

    it('rejects it as the type of a validator object, with no suggestion about the {{ }}', () => {
      const result = validateWidget(textInput({ validator: { type: '{{ $meta.type }}' } }));

      expect(result.valid).toBe(false);
      expect(result.errors.map((error) => error.path)).toEqual(['/form/0/validator/type']);
      expect(suggestionsAboutTheTemplate(result)).toEqual([]);
    });

    it.each(['{{file}}', '{{range}}'])(
      'rejects %s as the type of a validator object, where the expression is the name of a type',
      (type) => {
        const result = validateWidget(textInput({ validator: { type } }));

        expect(result.valid).toBe(false);
        expect(result.errors.map((error) => error.path)).toEqual(['/form/0/validator/type']);
        expect(suggestionsAboutTheTemplate(result)).toEqual([]);
      },
    );

    it.each([
      ['a boolean', { type: 'number', minimum: true }, 'minimum'],
      ['a list', { type: 'number', minimum: [1] }, 'minimum'],
      ['an object', { type: 'number', minimum: { a: 1 } }, 'minimum'],
      ['a boolean in a rule of a text', { type: 'string', minLength: true }, 'minLength'],
    ])(
      'reports a rule value of a wrong type that is no text as before: %s',
      (_case, validator, rule) => {
        const result = validateWidget(textInput({ validator }));

        expect(result.valid).toBe(false);
        expect(result.errors.map((error) => error.path)).toEqual([`/form/0/validator/${rule}`]);
        expect(suggestionsAboutTheTemplate(result)).toEqual([]);
      },
    );

    it('names the expected type of a rule whose value is a boolean', () => {
      const result = validateWidget(textInput({ validator: { type: 'number', minimum: true } }));

      expect(messages(result)).toEqual([
        'Expected type number at `/form/0/validator/minimum`, got true',
      ]);
    });

    it('reports a rule that the validator type does not have, also when its value is exactly one {{ }}', () => {
      const result = validateWidget(
        textInput({ validator: { type: 'number', minimun: '{{ $form.lowest }}' } }),
      );

      expect(result.valid).toBe(false);
      expect(messages(result)).toEqual(['Unknown property `minimun` at `/form/0/validator`']);
    });

    it('accepts a text with {{ }} in a message of a validator object, which stays a text', () => {
      const result = validateWidget(
        textInput({
          validator: {
            type: 'number',
            minimum: '{{ $form.lowest }}',
            messages: { minimum: 'At least {{ $form.lowest }}' },
          },
        }),
      );

      expect(result.errors).toEqual([]);
      expect(result.valid).toBe(true);
    });

    it('keeps the error of a text that is exactly one {{ }} in a deeper level, which the form does not evaluate', () => {
      const result = validateWidget(
        textInput({
          validator: {
            type: 'number',
            messages: { minimum: { key: 'limit', params: '{{ $form.params }}' } },
          },
        }),
      );

      expect(result.valid).toBe(false);
      expect(messages(result)).toContain(
        'Expected type object at `/form/0/validator/messages/minimum/params`, got "{{ $form.params }}"',
      );
      expect(suggestionsAboutTheTemplate(result)).toEqual([]);
    });

    it('reports a value of another type in a message of a validator object as before', () => {
      const result = validateWidget(
        textInput({ validator: { type: 'number', messages: { minimum: 5 } } }),
      );

      expect(result.valid).toBe(false);
      expect(
        result.errors.every((error) => error.path === '/form/0/validator/messages/minimum'),
      ).toBe(true);
      expect(suggestionsAboutTheTemplate(result)).toEqual([]);
    });
  });
});
