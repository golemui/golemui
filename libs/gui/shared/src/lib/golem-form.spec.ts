import type { DisplayWidget, FormWidget, InputWidget, OneTemplate } from '@golemui/core';
import { defineForm } from '@golemui/core';
import { describe, expect, it } from 'vitest';
import { golemForm } from './golem-form';

// This file is also typechecked by vitest (see `typecheck.include` in vite.config.ts), so a
// definition that stops compiling fails the run.
describe('golemForm typed JSON API', () => {
  it('accepts a translation config as an accordion section label and as a tab label', () => {
    const formDef = golemForm().create({
      form: [
        {
          uid: 'sections',
          kind: 'layout',
          type: 'accordion',
          props: {
            sections: [{ uid: 'billing', label: { key: 'sections.billing', default: 'Billing' } }],
          },
          children: [{ uid: 'billing', kind: 'input', type: 'textinput', path: 'iban' }],
        },
        {
          uid: 'tabs',
          kind: 'layout',
          type: 'tabs',
          props: {
            tabs: [
              { uid: 'profile', label: { key: 'tabs.profile' } },
              { uid: 'notes', label: 'Notes' },
            ],
          },
          children: [
            { uid: 'profile', kind: 'input', type: 'textinput', path: 'name' },
            { uid: 'notes', kind: 'input', type: 'textinput', path: 'notes' },
          ],
        },
      ],
    });

    // The typed `create` call above is the check. The assertions only read the result back.
    const propsOf = (index: number): Record<string, any> =>
      (formDef.form.children[index] as unknown as { props: Record<string, any> }).props;
    expect(propsOf(0)['sections'][0].label).toEqual({
      key: 'sections.billing',
      default: 'Billing',
    });
    expect(propsOf(1)['tabs'].map((tab: { label: unknown }) => tab.label)).toEqual([
      { key: 'tabs.profile' },
      'Notes',
    ]);
  });

  it('does not compile with a function inside the definition', () => {
    const formDef = golemForm().create({
      form: [
        // @ts-expect-error A widget is an object, not a function.
        () => ({ uid: 'title', kind: 'display', type: 'alert', props: { text: 'Title' } }),
        {
          uid: 'name',
          kind: 'input',
          type: 'textinput',
          path: 'name',
          // @ts-expect-error A label is a text or a translation config, not a function.
          label: () => 'Name',
        },
        {
          uid: 'email',
          kind: 'input',
          type: 'textinput',
          path: 'email',
          // @ts-expect-error A validator is an object, not a function.
          validator: () => ({ type: 'string', required: true }),
        },
        {
          uid: 'city',
          kind: 'input',
          type: 'textinput',
          path: 'city',
          on: {
            // @ts-expect-error An event handler is an event name, not a function.
            change: () => 'cityChanged',
          },
        },
        {
          uid: 'phone',
          kind: 'input',
          type: 'textinput',
          path: 'phone',
          props: {
            // @ts-expect-error A prop is a value, not a function.
            placeholder: () => 'Your phone',
          },
        },
      ],
    });

    // The `@ts-expect-error` lines above are the check: one that finds no error fails the run.
    expect(formDef.form.children).toHaveLength(5);
  });

  it('does not compile with a text outside the fixed list of a prop', () => {
    const formDef = golemForm().create({
      form: [
        {
          uid: 'saved',
          kind: 'display',
          type: 'alert',
          props: {
            text: 'Saved',
            // @ts-expect-error The level is one text of a fixed list.
            level: 'superbad',
          },
        },
        {
          uid: 'save',
          kind: 'action',
          type: 'button',
          label: 'Save',
          // @ts-expect-error The action type is `button` or `submit`.
          actionType: 'reset',
        },
      ],
    });

    expect(formDef.form.children).toHaveLength(2);
  });

  it('accepts a text that is exactly one {{ }} in a prop that is no text', () => {
    const formDef = golemForm().create({
      states: { vip: '$form.plan === "vip"' },
      form: [
        {
          uid: 'volume',
          kind: 'input',
          type: 'slider',
          path: 'volume',
          props: {
            maximum: '{{ $form.limit }}',
            'maximum.vip': '{{ $form.limit * 2 }}',
            format: '{{ $meta.volumeFormat }}',
          },
        },
        {
          uid: 'notes',
          kind: 'input',
          type: 'textarea',
          path: 'notes',
          props: { autoGrow: '{{ $form.volume > 5 }}' },
        },
        {
          uid: 'city',
          kind: 'input',
          type: 'select',
          path: 'city',
          props: { options: '{{ $fn.citiesOf($form.country) }}' },
        },
      ],
    });

    expect(formDef.form.children).toHaveLength(3);
  });

  it('does not compile with another text in a prop that is no text', () => {
    const formDef = golemForm().create({
      states: { vip: '$form.plan === "vip"' },
      form: [
        {
          uid: 'plain',
          kind: 'input',
          type: 'slider',
          path: 'plain',
          props: {
            // @ts-expect-error A plain text is no number.
            maximum: 'ten',
          },
        },
        {
          uid: 'before',
          kind: 'input',
          type: 'slider',
          path: 'before',
          props: {
            // @ts-expect-error A space before the `{{` makes the value a text.
            maximum: ' {{ $form.limit }}',
          },
        },
        {
          uid: 'after',
          kind: 'input',
          type: 'slider',
          path: 'after',
          props: {
            // @ts-expect-error A text after the `}}` makes the value a text.
            maximum: '{{ $form.limit }} units',
          },
        },
        {
          uid: 'suffix',
          kind: 'input',
          type: 'slider',
          path: 'suffix',
          props: {
            // @ts-expect-error A key with a state suffix takes the same values as the prop.
            'maximum.vip': 'Limit: {{ $form.limit }}',
          },
        },
      ],
    });

    expect(formDef.form.children).toHaveLength(4);
  });

  it('accepts a text that is exactly one {{ }} in a prop with a fixed list of texts', () => {
    const formDef = golemForm().create({
      states: { critical: '$form.usage > 90' },
      form: [
        {
          uid: 'usage',
          kind: 'display',
          type: 'alert',
          props: {
            text: 'Disk usage',
            level: "{{ $form.usage > 90 ? 'error' : 'info' }}",
            'level.critical': '{{ $meta.criticalLevel }}',
          },
        },
      ],
    });

    expect(formDef.form.children).toHaveLength(1);
  });

  it('does not compile with another text with {{ }} in a prop with a fixed list of texts', () => {
    const formDef = golemForm().create({
      states: { critical: '$form.usage > 90' },
      form: [
        {
          uid: 'around',
          kind: 'display',
          type: 'alert',
          props: {
            text: 'Disk usage',
            // @ts-expect-error A text around the `{{ }}` makes the value a text outside the list.
            level: 'level-{{ $form.level }}',
          },
        },
        {
          uid: 'suffix',
          kind: 'display',
          type: 'alert',
          props: {
            text: 'Disk usage',
            // @ts-expect-error A key with a state suffix takes the same values as the prop.
            'level.critical': ' {{ $meta.criticalLevel }}',
          },
        },
      ],
    });

    expect(formDef.form.children).toHaveLength(2);
  });

  it('accepts a text that is exactly one {{ }} as the validator', () => {
    const formDef = golemForm().create({
      states: { vip: '$form.plan === "vip"' },
      form: [
        {
          uid: 'taxId',
          kind: 'input',
          type: 'textinput',
          path: 'taxId',
          validator: "{{ $form.isCompany ? { type: 'string', required: true } : null }}",
          'validator.vip': '{{ $meta.vipRules }}',
        },
      ],
    });

    expect(formDef.form.children).toHaveLength(1);
  });

  it('does not compile with another text as the validator', () => {
    const formDef = golemForm().create({
      states: { vip: '$form.plan === "vip"' },
      form: [
        {
          uid: 'plain',
          kind: 'input',
          type: 'textinput',
          path: 'plain',
          // @ts-expect-error A validator is an object, or a text that is exactly one `{{ }}`.
          validator: 'required',
        },
        {
          uid: 'before',
          kind: 'input',
          type: 'textinput',
          path: 'before',
          // @ts-expect-error A space before the `{{` makes the value a text.
          validator: ' {{ $meta.rules }}',
        },
        {
          uid: 'suffix',
          kind: 'input',
          type: 'textinput',
          path: 'suffix',
          // @ts-expect-error A key with a state suffix takes the same values as the validator.
          'validator.vip': 'Rules: {{ $meta.vipRules }}',
        },
      ],
    });

    expect(formDef.form.children).toHaveLength(3);
  });

  it('accepts a text that is exactly one {{ }} as the value of a rule of a validator object', () => {
    const limitOf = (field: string): OneTemplate => `{{ $form.${field} }}`;
    const formDef = golemForm().create({
      states: { vip: '$form.plan === "vip"' },
      form: [
        {
          uid: 'amount',
          kind: 'input',
          type: 'textinput',
          path: 'amount',
          validator: {
            type: 'number',
            minimum: '{{ $form.lowest }}',
            maximum: limitOf('highest'),
            exclusiveMaximum: 100,
            multipleOf: '{{ $meta.step }}',
            required: '{{ $form.isCompany }}',
            enum: '{{ $meta.allowedAmounts }}',
            const: '{{ $meta.onlyAmount }}',
            messages: '{{ $meta.amountMessages }}',
          },
          'validator.vip': { type: 'number', minimum: '{{ $form.vipLowest }}' },
        },
        {
          uid: 'code',
          kind: 'input',
          type: 'textinput',
          path: 'code',
          validator: {
            type: 'string',
            minLength: '{{ $meta.codeLength }}',
            pattern: '{{ $meta.codePattern }}',
            format: '{{ $meta.codeFormat }}',
          },
        },
        {
          uid: 'tags',
          kind: 'input',
          type: 'textinput',
          path: 'tags',
          validator: {
            type: 'array',
            maxItems: '{{ $meta.maxTags }}',
            uniqueItems: '{{ $meta.uniqueTags }}',
          },
        },
        {
          uid: 'iban',
          kind: 'input',
          type: 'textinput',
          path: 'iban',
          validator: {
            type: 'custom',
            required: '{{ $form.isCompany }}',
            iban: '{{ $meta.ibanCountry }}',
          },
        },
      ],
    });

    expect(formDef.form.children).toHaveLength(4);
  });

  it('accepts a variable of type string as the validator with a cast to OneTemplate', () => {
    const rules: string = ['{{', '$meta.rules', '}}'].join(' ');
    const formDef = golemForm().create({
      form: [
        {
          uid: 'email',
          kind: 'input',
          type: 'textinput',
          path: 'email',
          validator: rules as OneTemplate,
        },
        {
          uid: 'other',
          kind: 'input',
          type: 'textinput',
          path: 'other',
          // @ts-expect-error A text of type `string` can be any text, so it needs the cast.
          validator: rules,
        },
      ],
    });

    expect(formDef.form.children).toHaveLength(2);
  });

  it('does not compile with another text as the value of a rule, and with {{ }} as the type', () => {
    const formDef = golemForm().create({
      states: { vip: '$form.plan === "vip"' },
      form: [
        {
          uid: 'around',
          kind: 'input',
          type: 'textinput',
          path: 'around',
          validator: {
            type: 'number',
            // @ts-expect-error A text around the `{{ }}` gives a text, and `minimum` is a number.
            minimum: 'At least {{ $form.lowest }}',
          },
        },
        {
          uid: 'before',
          kind: 'input',
          type: 'textinput',
          path: 'before',
          validator: {
            type: 'number',
            // @ts-expect-error A space before the `{{` makes the value a text.
            minimum: ' {{ $form.lowest }}',
          },
        },
        {
          uid: 'type',
          kind: 'input',
          type: 'textinput',
          path: 'type',
          validator: {
            // @ts-expect-error The `type` chooses the rules, so it takes no `{{ }}`.
            type: '{{ $meta.type }}',
          },
        },
        {
          uid: 'name',
          kind: 'input',
          type: 'textinput',
          path: 'name',
          validator: {
            type: 'number',
            // @ts-expect-error A wrong rule name is an error, also when its value is one `{{ }}`.
            minimun: '{{ $form.lowest }}',
          },
        },
        {
          uid: 'format',
          kind: 'input',
          type: 'textinput',
          path: 'format',
          validator: {
            type: 'string',
            // @ts-expect-error A format is one of the fixed names, or a text that is one `{{ }}`.
            format: 'phone',
          },
        },
        {
          uid: 'suffix',
          kind: 'input',
          type: 'textinput',
          path: 'suffix',
          'validator.vip': {
            type: 'string',
            // @ts-expect-error A key with a state suffix takes the same values as the validator.
            minLength: 'long',
          },
        },
      ],
    });

    expect(formDef.form.children).toHaveLength(6);
  });

  it('accepts a value of a type parameter as the validator of an input', () => {
    // Generic code of a widget set gives an input a validator of its own type parameter.
    const inputOf = <V>(
      path: string,
      validator: V,
    ): InputWidget<string, never, Record<string, unknown>, Record<string, unknown>, V> => ({
      uid: path,
      kind: 'input',
      type: 'textinput',
      path,
      validator,
    });

    expect(inputOf('amount', { type: 'number', minimum: 5 }).validator).toEqual({
      type: 'number',
      minimum: 5,
    });
  });

  it('does not compile with a text as the row template of a repeater', () => {
    const formDef = golemForm().create({
      states: { vip: '$form.plan === "vip"' },
      form: [
        {
          uid: 'rows',
          kind: 'input',
          type: 'repeater',
          path: 'rows',
          props: {
            // @ts-expect-error The row template is a widget. The form evaluates no `{{ }}` there.
            template: '{{ $meta.rowTemplate }}',
          },
        },
        {
          uid: 'vipRows',
          kind: 'input',
          type: 'repeater',
          path: 'vipRows',
          props: {
            template: {
              uid: 'row',
              kind: 'layout',
              type: 'grid',
              children: [{ uid: 'name', kind: 'input', type: 'textinput', path: 'name' }],
            },
            // @ts-expect-error A key with a state suffix takes the same values as the prop.
            'template.vip': '{{ $meta.vipRowTemplate }}',
          },
        },
      ],
    });

    expect(formDef.form.children).toHaveLength(2);
  });

  it('accepts a text that is exactly one {{ }} in an object prop with the fields kind and type', () => {
    // A data object of a custom widget, not a widget: its `kind` is any text.
    type ChartSeries = { kind: string; type: string };
    type AcmeChart = DisplayWidget<never, Record<string, any>, { series?: ChartSeries }> & {
      type: 'acme-chart';
    };
    const formDef = golemForm<Record<string, any>, AcmeChart>().create({
      form: [{ kind: 'display', type: 'acme-chart', props: { series: '{{ $meta.series }}' } }],
    });

    expect(formDef.form.children).toHaveLength(1);
  });
});

// A case that must not compile has the directive above the key that gives the error. While a
// display has no `on`, the error is on the line of `on`, so each directive is unused.
describe('on of a display widget', () => {
  it('accepts click and the click of a declared state in on of a display widget', () => {
    const list: DisplayWidget<'vip'> = {
      uid: 'list',
      kind: 'display',
      type: 'my-list',
      on: { click: 'open', 'click.vip': 'openVip' },
    };

    expect(list.on).toEqual({ click: 'open', 'click.vip': 'openVip' });
  });

  it('does not compile with another event name in on of a display widget', () => {
    const lists: DisplayWidget<'vip'>[] = [
      {
        uid: 'a',
        kind: 'display',
        type: 'my-list',
        on: {
          // @ts-expect-error A display sends only click.
          load: 'x',
        },
      },
      {
        uid: 'b',
        kind: 'display',
        type: 'my-list',
        on: {
          // @ts-expect-error A display sends only click.
          change: 'x',
        },
      },
      {
        uid: 'c',
        kind: 'display',
        type: 'my-list',
        on: {
          // @ts-expect-error A display sends only click.
          filter: 'x',
        },
      },
      {
        uid: 'd',
        kind: 'display',
        type: 'my-list',
        on: {
          // @ts-expect-error A display sends only click.
          blur: 'x',
        },
      },
      {
        uid: 'e',
        kind: 'display',
        type: 'my-list',
        on: {
          // @ts-expect-error A display sends only click.
          rowClick: 'x',
        },
      },
      {
        uid: 'f',
        kind: 'display',
        type: 'my-list',
        on: {
          // @ts-expect-error A display sends only click, also with a state suffix.
          'load.vip': 'x',
        },
      },
    ];

    expect(lists).toHaveLength(6);
  });

  it('does not compile with the click of a state that the display type does not declare', () => {
    const withOtherState: DisplayWidget<'vip'> = {
      uid: 'a',
      kind: 'display',
      type: 'my-list',
      on: {
        // @ts-expect-error The state other is not a state of the type.
        'click.other': 'x',
      },
    };
    const withNoState: DisplayWidget = {
      uid: 'b',
      kind: 'display',
      type: 'my-list',
      on: {
        // @ts-expect-error The type declares no state.
        'click.vip': 'x',
      },
    };

    expect([withOtherState, withNoState]).toHaveLength(2);
  });

  it('does not compile with a click name that is no text in on of a display widget', () => {
    const withFunction: DisplayWidget = {
      uid: 'a',
      kind: 'display',
      type: 'my-list',
      on: {
        // @ts-expect-error An event name is a text, not a function.
        click: () => 'open',
      },
    };
    const withNumber: DisplayWidget = {
      uid: 'b',
      kind: 'display',
      type: 'my-list',
      on: {
        // @ts-expect-error An event name is a text, not a number.
        click: 42,
      },
    };

    expect([withFunction, withNumber]).toHaveLength(2);
  });

  it('accepts a display with a click name as a FormWidget and in defineForm', () => {
    const widget: FormWidget<'vip'> = {
      uid: 'list',
      kind: 'display',
      type: 'my-list',
      on: { click: 'open', 'click.vip': 'openVip' },
    };
    const formDef = defineForm({
      form: [{ uid: 'list', kind: 'display', type: 'my-list', on: { click: 'open' } }],
    });

    expect(widget.kind).toBe('display');
    expect(formDef).toBeDefined();
  });

  type AcmeList = DisplayWidget<never, Record<string, any>, { caption?: string }> & {
    type: 'acme-list';
  };

  it('accepts a click name in on of a custom display widget', () => {
    const formDef = golemForm<Record<string, any>, AcmeList>().create({
      form: [{ kind: 'display', type: 'acme-list', on: { click: 'openCustomer' } }],
    });

    expect(formDef.form.children).toHaveLength(1);
  });

  it('does not compile with another event name in on of a custom display widget', () => {
    const formDef = golemForm<Record<string, any>, AcmeList>().create({
      form: [
        {
          kind: 'display',
          type: 'acme-list',
          on: {
            // @ts-expect-error A display sends only click.
            load: 'loaded',
          },
        },
      ],
    });

    expect(formDef.form.children).toHaveLength(1);
  });

  it('does not compile with on in a gui display widget', () => {
    const formDef = golemForm<Record<string, any>>().create({
      form: [
        {
          kind: 'display',
          type: 'alert',
          props: { text: 'Saved' },
          // @ts-expect-error A gui display widget sends no event.
          on: { click: 'open' },
        },
        {
          kind: 'display',
          type: 'badge',
          props: { text: 'New' },
          // @ts-expect-error A gui display widget sends no event.
          on: { click: 'open' },
        },
        {
          kind: 'display',
          type: 'progress',
          props: { label: 'Loading' },
          // @ts-expect-error A gui display widget sends no event.
          on: { click: 'open' },
        },
        {
          kind: 'display',
          type: 'spinner',
          // @ts-expect-error A gui display widget sends no event.
          on: { click: 'open' },
        },
        {
          kind: 'display',
          type: 'typography',
          props: { text: 'Hi' },
          // @ts-expect-error A gui display widget sends no event.
          on: { click: 'open' },
        },
        {
          kind: 'display',
          type: 'image',
          props: { src: 'a.png', alt: 'A' },
          // @ts-expect-error A gui display widget sends no event.
          on: { click: 'open' },
        },
        {
          kind: 'display',
          type: 'table',
          props: {
            caption: 'Customers',
            columns: [{ key: 'name', label: 'Name' }],
            rows: [{ name: 'Ada' }],
          },
          // @ts-expect-error A gui display widget sends no event.
          on: { click: 'open' },
        },
        {
          kind: 'display',
          type: 'markdownText',
          props: { md: '# Hi' },
          // @ts-expect-error A gui display widget sends no event.
          on: { click: 'open' },
        },
      ],
    });

    expect(formDef.form.children).toHaveLength(8);
  });
});
