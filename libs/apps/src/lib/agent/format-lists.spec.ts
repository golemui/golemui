import { describe, expect, it } from 'vitest';
import {
  appEffectNames,
  appFormatVersion,
  appReferencePrefixes,
  decodeAppDocument,
} from '../../index';
import { applyOperations } from '../operations/apply-operations';
import { lateAnswer, refusal, runApp } from '../runtime/testing/run-app';
import { validateAppDocument } from '../validate/validate-app-document';
import { validatePageBody } from '../validate/validate-page-body';
import { describeAppFormat, describePageFormat } from './describe-format';
import { partOf, WIDGET_SET } from './describe-format.spec.utils';

/** A document that a spec changes freely. */
type Json = any;

const APP_TEXT = describeAppFormat({ catalog: WIDGET_SET });
const PAGE_TEXT = describePageFormat({ catalog: WIDGET_SET });

/** Gives the names in backquotes of the one sentence with this start. */
function namesIn(text: string, title: string, start: string): string[] {
  const sentences = partOf(text, title)
    .map((line) => line.replace(/^- (NO CHECK: )?/, ''))
    .flatMap((line) => line.split(/(?<=[.:]) (?=[A-Z`])/));
  const found = sentences.filter((sentence) => sentence.startsWith(start));
  if (found.length !== 1) {
    throw new Error(`${found.length} sentences start with "${start}".`);
  }
  return [...found[0].matchAll(/`(\$?\w+)`/g)].map(([, name]) => name);
}

/** Gives the list after the words "Allowed keys" in the message about the wrong key `zz`. */
function allowedKeysIn(issues: readonly { message: string }[]): string[] {
  const message = issues.map((issue) => issue.message).find((text) => text.includes('"zz"')) ?? '';
  return /Allowed keys: ([^.]*)\./.exec(message)?.[1].split(', ') ?? [];
}

function newDocument(change: (document: Json) => void): Json {
  const press = { kind: 'action', type: 'press', uid: 'open', on: { click: 'handlers.open' } };
  const document = {
    formatVersion: 1,
    start: 'pages.home',
    handlers: { open: [{ effect: 'openDialog', dialog: 'dialogs.a' }] },
    pages: { home: { path: '/', body: [press] } },
    dialogs: { a: { body: [] } },
  };
  change(document);
  return document;
}
function keysOf(change: (document: Json) => void): string[] {
  const decoded = decodeAppDocument(newDocument(change));
  return decoded.ok ? [] : allowedKeysIn(decoded.issues);
}
const sorted = (names: Iterable<string>): string[] => [...new Set(names)].sort();

/** The names that the text leaves out on purpose, with the reason. */
const LEFT_OUT = {
  $schema: 'It is for the editor of a person, and it changes nothing.',
  ssr: 'It is for a host that renders on a server, and a model cannot know that.',
  $log: 'It prints a value in the console of the browser, and no user of an app sees it.',
};
const withoutLeftOut = (names: Iterable<string>): string[] => {
  return sorted(names).filter((name) => !Object.hasOwn(LEFT_OUT, name));
};

describe('the keys in the text are the ones that the decoder accepts', () => {
  it('for the document', () => {
    const required = namesIn(APP_TEXT, 'The document', 'The document has ');
    const optional = namesIn(APP_TEXT, 'The document', 'It can also have ');
    const keys = keysOf((document) => (document.zz = 1));

    expect(sorted([...required, ...optional])).toEqual(withoutLeftOut(keys));
    // The decoder needs exactly the keys of the first sentence.
    const decoded = decodeAppDocument({}) as Json;
    const missing = decoded.issues.map(({ message }: Json) => /"(\w+)"/.exec(message)?.[1]);
    expect(sorted(missing)).toEqual(sorted(required));
  });

  it('for a page, its events, a draft and a dialog', () => {
    const part = 'Pages and dialogs';
    const page = [
      ...namesIn(APP_TEXT, part, 'A page has `path`'),
      ...namesIn(APP_TEXT, part, 'It can also have '),
    ];
    const dialog = namesIn(APP_TEXT, part, 'A dialog has ');
    const lines = partOf(APP_TEXT, part).join('\n');

    expect(sorted(page)).toEqual(sorted(keysOf((document) => (document.pages.home.zz = 1))));
    expect(sorted(dialog)).toEqual(sorted(keysOf((document) => (document.dialogs.a.zz = 1))));
    expect(keysOf((document) => (document.pages.home.on = { zz: 'handlers.open' }))).toEqual([
      'submit',
    ]);
    expect(lines).toContain('`"on": { "submit": "handlers.save" }`');
    expect(keysOf((document) => (document.pages.home.draft = { from: 'sources.a', zz: 1 }))) //
      .toEqual(['from', 'leave']);
    expect(lines).toContain('`"draft": { "from": "sources.customer" }`');
    expect(lines).toContain('The key `leave` of a `draft`');
  });

  it('for the values of `leave` and of `level`', () => {
    const valuesFor = (change: (document: Json) => void): string[] => {
      const { issues } = decodeAppDocument(newDocument(change)) as Json;
      return [...issues[0].message.matchAll(/"(\w+)"/g)].map(([, name]) => name).slice(1, -1);
    };
    const leave = valuesFor(({ pages }) => {
      pages.home.draft = { from: 'sources.a', leave: 'zz' };
    });
    const level = valuesFor(({ handlers }) => {
      handlers.open = [{ effect: 'toast', level: 'zz', text: 'Saved' }];
    });

    expect(leave).toEqual(['confirm', 'keep', 'discard']);
    // The words after a colon count as a sentence of their own.
    expect(namesIn(APP_TEXT, 'Pages and dialogs', '`confirm` asks')).toEqual(leave);
    // The message starts with the effect of the step.
    expect(level).toEqual(['toast', 'info', 'success', 'warning', 'error']);
    expect(namesIn(APP_TEXT, 'Handlers', '`level` is')).toEqual(['level', ...level.slice(1)]);
  });

  it('for a source', () => {
    const names = namesIn(APP_TEXT, 'Sources', 'A source has ');
    const keys = keysOf((document) => (document.sources = { a: { request: 'requests.a', zz: 1 } }));

    expect(sorted(names)).toEqual(withoutLeftOut(keys));
  });

  it('for each step, with the keys that every step has', () => {
    const everyStep = namesIn(APP_TEXT, 'Handlers', 'Each step has ');
    const effects = partOf(APP_TEXT, 'Handlers').flatMap((line): [string, string[]][] => {
      const [, effect, keys = ''] = /^- `(\w+)`(?: \(([^)]*)\))? [a-z]+s /.exec(line) ?? [];
      return effect === undefined
        ? []
        : [[effect, [...keys.matchAll(/`(\w+)`/g)].map(([, name]) => name)]];
    });

    expect(effects.map(([effect]) => effect)).toEqual([...appEffectNames]);
    for (const [effect, names] of effects) {
      const keys = keysOf((document) => document.handlers.open.push({ effect, zz: 1 }));
      expect([effect, ...sorted([...everyStep, ...names])]).toEqual([effect, ...sorted(keys)]);
    }
  });

  it('for each kind of a widget', () => {
    const every = [
      ...namesIn(APP_TEXT, 'Widgets', 'Each widget has '),
      ...namesIn(APP_TEXT, 'Widgets', 'Every widget can have '),
    ];
    const kinds = [
      ['input', 'line', namesIn(APP_TEXT, 'Widgets', 'An input also has ')],
      ['action', 'press', namesIn(APP_TEXT, 'Widgets', 'An action also has ')],
      ['display', 'words', []],
      ['layout', 'stack', namesIn(APP_TEXT, 'Widgets', 'A layout has ')],
    ] as const;

    for (const [kind, type, names] of kinds) {
      const widget = { kind, type, uid: 'a', zz: 1 };
      const keys = keysOf((document) => document.pages.home.body.push(widget));
      expect([kind, ...sorted([...every, ...names])]).toEqual([kind, ...sorted(keys)]);
    }
    expect(partOf(PAGE_TEXT, 'Widgets').join()).toContain('Every widget can have ');
  });

  it('for the keys of a widget that can have the suffix of a state', () => {
    const issuesWith = (more: Json): readonly Json[] => {
      const widget = { kind: 'input', type: 'line', path: 'a', ...more };
      const body = { states: { a: 'true' }, body: [widget] };
      return validatePageBody(body, { catalog: WIDGET_SET }).issues;
    };
    const [{ message }] = issuesWith({ 'zz.a': 1 });
    const keys = / is allowed only on (.*), with one state name\./.exec(message)?.[1].split(', ');

    for (const [text, title] of [
      [APP_TEXT, 'Pages and dialogs'],
      [PAGE_TEXT, 'The page body'],
    ]) {
      const names = namesIn(text, title, 'It can be a `label`');
      expect(names).toEqual(['label', 'size', 'disabled', 'readonly', 'validator']);
      expect(sorted(names)).toEqual(sorted(keys ?? []));
    }
    // The sentence also names a prop and an event.
    expect(issuesWith({ props: { 'hint.a': 'x' }, on: { 'change.a': 'save' } })).toEqual([]);
  });

  it('for a page body', () => {
    const result = validatePageBody({ body: [], zz: 1 }, { catalog: WIDGET_SET });
    const names = namesIn(PAGE_TEXT, 'The page body', 'A page body is an object with ');

    expect(sorted(names)).toEqual(sorted(allowedKeysIn(result.ok ? [] : result.issues)));
  });
});

describe('a fact in the text is the one of the decoder', () => {
  it('for the version of the format', () => {
    expect(partOf(APP_TEXT, 'The document').join()).toContain(
      `- \`formatVersion\` is ${appFormatVersion}. `,
    );
  });

  it('for the size of a widget', () => {
    const widget = { kind: 'display', type: 'words', size: 0 };
    const { issues } = decodeAppDocument(
      newDocument(({ pages }) => pages.home.body.push(widget)),
    ) as Json;
    const [limits] = /a number from \d+ to \d+/.exec(issues[0].message) ?? [];

    expect(limits).toBeDefined();
    expect(APP_TEXT).toContain(`can have \`size\`, ${limits}.`);
    expect(PAGE_TEXT).toContain(`can have \`size\`, ${limits}.`);
  });

  it('for a dialog: it has no `on`, so its buttons start the handlers', () => {
    const dialog = partOf(APP_TEXT, 'Pages and dialogs').find((line) =>
      line.startsWith('- A dialog has '),
    );
    const withClick = newDocument(({ dialogs }) => {
      const on = { click: 'handlers.open' };
      dialogs.a.body = [{ kind: 'action', type: 'press', uid: 'yes', on }];
    });
    const withSubmit = newDocument(({ dialogs }) => {
      dialogs.a.on = { submit: 'handlers.open' };
    });

    expect(dialog).toContain('no `on.submit`, so its buttons name handlers in `on.click`');
    expect(validateAppDocument(withClick, { catalog: WIDGET_SET }).issues).toEqual([]);
    expect(decodeAppDocument(withSubmit).ok).toBe(false);
  });

  it('for the name of the widget in the step `formProp`', () => {
    const issuesWith = (name: string): readonly unknown[] => {
      const document = newDocument(({ handlers, pages }) => {
        pages.home.body.push({ kind: 'display', type: 'words', uid: 'a' });
        handlers.open = [{ effect: 'formProp', [name]: 'a', prop: 'text', value: 'A' }];
      });
      return validateAppDocument(document, { catalog: WIDGET_SET }).issues;
    };

    expect(partOf(APP_TEXT, 'Names').join()).toContain('the `uid` of `formProp`');
    expect(issuesWith('uid')).toEqual([]);
    expect(issuesWith('path')).not.toEqual([]);
  });
});

describe('the operations in the text are the ones of applyOperations', () => {
  const start = newDocument(() => undefined);
  const issuesOf = (operation: Json) => {
    return applyOperations(start, [operation], { catalog: WIDGET_SET }).issues;
  };
  const part = partOf(APP_TEXT, 'Operations').join('\n');

  it('refuse `after` and `before` together, as the text says', () => {
    const widget = { kind: 'display', type: 'words', uid: 'new' };
    const upsert = { op: 'upsertWidget', page: 'pages.home', widget };

    expect(part).toContain('Never send both');
    expect(issuesOf({ ...upsert, after: 'open' })).toEqual([]);
    expect(issuesOf({ ...upsert, after: 'open', before: 'open' })).toHaveLength(1);
  });

  it('by their names', () => {
    const [{ message }] = issuesOf({ op: 'zz' });
    const names = [...message.matchAll(/"(\w+)"/g)].map(([, name]) => name).slice(1, -1);

    const withPath = namesIn(APP_TEXT, 'Operations', '`add`, `replace`, `remove`, ');
    const forWidgets = [...part.matchAll(/`(\w+)` \(`page` or `dialog`/g)].map(([, name]) => name);
    expect([...withPath, ...forWidgets]).toEqual(names);
  });

  it('by their keys', () => {
    const keysInText = (op: string): string[] => {
      const inBrackets = new RegExp(`\`${op}\` \\((\`page\` or \`dialog\`[^)]*)\\)`).exec(part);
      if (inBrackets !== null) {
        return [...inBrackets[1].matchAll(/`(\w+)`/g)].map(([, name]) => name);
      }
      const hasKey = (sentence: string) => {
        return namesIn(APP_TEXT, 'Operations', sentence).includes(op);
      };
      return [
        'path',
        ...(hasKey('`add`, `replace` and `test` have ') ? ['value'] : []),
        ...(hasKey('`move` and `copy` have ') ? ['from'] : []),
      ];
    };

    const [{ message }] = issuesOf({ op: 'zz' });
    const names = [...message.matchAll(/"(\w+)"/g)].map(([, name]) => name).slice(1, -1);
    expect(names).toHaveLength(9);
    for (const op of names) {
      const keys = allowedKeysIn(issuesOf({ op, zz: 1 }));
      expect([op, ...sorted(['op', ...keysInText(op)])]).toEqual([op, ...sorted(keys)]);
    }
  });
});

describe('the prefixes of a name', () => {
  it('are the ones of the package', () => {
    const line = partOf(APP_TEXT, 'Names')[0].split('. ')[0];
    const prefixes = [...line.matchAll(/`(\w+)\.<\w+>`/g)].map(([, name]) => name);

    expect(sorted(prefixes)).toEqual(sorted(appReferencePrefixes));
  });
});

describe('the names that an expression reads are the ones of the validator', () => {
  const words = (text: string) => ({ kind: 'display', type: 'words', uid: 'a', props: { text } });
  const toast = { effect: 'toast', level: 'info', text: '{{ $zz.a }}' };
  /** Gives the names in the message about the unknown name `$zz`. */
  const namesOf = (issues: readonly { message: string }[]): string[] => {
    const message = issues.map((issue) => issue.message).find((text) => text.includes('$zz')) ?? '';
    const list = / cannot read it\. (.* reads? [^.]*)\./.exec(message)?.[1] ?? '';
    return withoutLeftOut([...list.matchAll(/\$\w+/g)].map(([name]) => name));
  };
  const namesAt = (change: (document: Json) => void): string[] => {
    return namesOf(validateAppDocument(newDocument(change), { catalog: WIDGET_SET }).issues);
  };
  const inText = (start: string): string[] => {
    return namesIn(APP_TEXT, 'Expressions', start).filter((name) => name.startsWith('$'));
  };
  const page = inText('The widgets and `states` of a page read ');
  const title = inText('A `title` reads ');
  const args = inText('The args of a source and the `data` of a page read ');
  const [step, inOnError] = [
    inText('A step reads ').filter((name) => name !== '$error'),
    inText('A step reads '),
  ];
  const row = inText('Inside the `template` of a repeater, a widget also reads ');

  it('in a page', () => {
    expect(namesAt(({ pages }) => pages.home.body.push(words('{{ $zz.a }}')))).toEqual(
      sorted(page),
    );
    expect(namesAt(({ pages }) => (pages.home.states = { a: '$zz.a' }))).toEqual(sorted(page));
    expect(namesAt(({ pages }) => (pages.home.title = '{{ $zz.a }}'))).toEqual(sorted(title));
    expect(namesAt(({ pages }) => (pages.home.data = { a: '{{ $zz.a }}' }))).toEqual(sorted(args));
  });

  it('in a row of a repeater', () => {
    const template = { kind: 'layout', type: 'stack', uid: 'r', children: [words('{{ $zz.a }}')] };
    const repeater = { kind: 'input', type: 'repeater', path: 'lines', props: { template } };

    expect(row).toEqual(['$item', '$index']);
    expect(namesAt(({ pages }) => pages.home.body.push(repeater))).toEqual(
      sorted([...page, ...row]),
    );
  });

  it('in a source and in a step', () => {
    const source = { request: 'requests.a', args: { a: '{{ $zz.a }}' } };

    expect(namesAt((document) => (document.sources = { a: source }))).toEqual(sorted(args));
    expect(namesAt(({ handlers }) => handlers.open.push(toast))).toEqual(sorted(step));
    expect(namesAt(({ handlers }) => (handlers.open[0].onError = [toast]))).toEqual(
      sorted(inOnError),
    );
  });

  it('in a dialog', () => {
    expect(inText('A dialog, its `title` and a step of its handlers also read ')).toEqual([
      '$dialog',
    ]);
    expect(namesAt(({ dialogs }) => dialogs.a.body.push(words('{{ $zz.a }}')))).toEqual(
      sorted([...page, '$dialog']),
    );
    expect(namesAt(({ dialogs }) => (dialogs.a.title = '{{ $zz.a }}'))).toEqual(
      sorted([...title, '$dialog']),
    );
    const button = { kind: 'action', type: 'press', uid: 'b', on: { click: 'handlers.save' } };
    const change = ({ handlers, dialogs }: Json) => {
      handlers.save = [toast];
      dialogs.a.body.push(button);
    };
    expect(namesAt(change)).toEqual(sorted([...step, '$dialog']));
  });

  it('in a page body', () => {
    // The validator checks these names only for a host that gives its own names.
    const options = { catalog: WIDGET_SET, scopeRoots: [] };
    const { issues } = validatePageBody({ body: [words('{{ $zz.a }}')] }, options);
    const names = namesIn(PAGE_TEXT, 'Expressions', 'An expression reads `$form`');

    expect(sorted(names)).toEqual(namesOf(issues));
  });
});

describe('the places of an expression', () => {
  const issuesOf = (more: Json): readonly unknown[] => {
    const widget = { kind: 'input', type: 'line', path: 'a', ...more };
    return validatePageBody({ body: [widget] }, { catalog: WIDGET_SET }).issues;
  };
  const template = '{{ $form.b }}';

  it('are a complete value of a validator, and no part of one', () => {
    const sentence = 'In a `validator`, a complete value can be one `{{ }}`.';

    expect(APP_TEXT).toContain(sentence);
    expect(PAGE_TEXT).toContain(sentence);
    expect(issuesOf({ validator: { type: 'string', required: template } })).toEqual([]);
    expect(issuesOf({ validator: { type: 'string', message: `At least ${template}` } })) //
      .toHaveLength(1);
  });

  it('are not `defaultValue` and not a translation', () => {
    expect(APP_TEXT).toContain(
      'It is not possible in `defaultValue`, in `app` and in a translation.',
    );
    expect(PAGE_TEXT).toContain('It is not possible in `defaultValue` and in a translation.');
    expect(issuesOf({ label: template })).toEqual([]);
    expect(issuesOf({ label: { key: 'a', default: template } })).toHaveLength(1);
    expect(issuesOf({ defaultValue: template })).toHaveLength(1);
  });
});

describe('the language of the expressions', () => {
  const issuesOf = (expression: string) => {
    const props = { text: `{{ ${expression} }}` };
    const body = [{ kind: 'display', type: 'words', uid: 'a', props }];
    return validatePageBody({ body }, { catalog: WIDGET_SET }).issues;
  };
  const textOf = (text: string): string => partOf(text, 'Expressions').join('\n');

  it('has the methods of the check', () => {
    const [{ message }] = issuesOf('$form.a.zz()');
    const methods = /allowed methods: ([^.]*)\./.exec(message)?.[1];

    expect(methods?.split(', ')).toHaveLength(15);
    for (const text of [APP_TEXT, PAGE_TEXT]) {
      expect(textOf(text)).toContain(`these methods: ${methods}.`);
    }
  });

  it('has the limit of the characters', () => {
    const [{ message }] = issuesOf(`$form.a + '${'x'.repeat(500)}'`);
    const limit = /The limit is (\d+)\./.exec(message)?.[1];

    expect(textOf(APP_TEXT)).toContain(`It has at most ${limit} characters.`);
    expect(textOf(PAGE_TEXT)).toContain(`It has at most ${limit} characters.`);
  });

  it.each([
    '$form.a?.b ?? 1',
    "$form.a ? 'x' : 'y'",
    '$form.a && $form.b || !$form.c',
    '$form.a >= 1',
    '($form.a + 1) * 2 / 3 - 1',
    '[$form.a, 1]',
    '{ a: $form.a }',
    '$form.rows.map((row) => row.id)',
    '$form.a.length',
  ])('accepts %s, as the text says', (expression) => {
    expect(issuesOf(expression)).toEqual([]);
  });

  it.each([
    '$form.a = 1',
    'new Date()',
    '$form.a.sort()',
    'Math.max(1, 2)',
    'Date.now()',
    'Object.keys($form)',
  ])('refuses %s, as the text says', (expression) => {
    expect(issuesOf(expression)).toHaveLength(1);
  });
});

describe('the states in the text are the ones of a running app', () => {
  it('for a source and for a handler', async () => {
    const answer = lateAnswer();
    const status = "{{ $sources.list.status + ' ' + ($handlers.load.status ?? '') }}";
    const { page } = runApp(
      {
        formatVersion: 1,
        start: 'pages.home',
        sources: { list: { request: 'requests.list' } },
        handlers: { load: [{ effect: 'reload', source: 'sources.list' }] },
        pages: {
          home: {
            path: '/',
            uses: ['sources.list'],
            body: [
              { kind: 'display', type: 'text', uid: 'status', props: { value: status } },
              { kind: 'action', type: 'button', uid: 'load', on: { click: 'handlers.load' } },
            ],
          },
        },
      },
      {
        answers: { list: [answer.answer, refusal({ message: 'Closed' })] },
        requests: { list: { readOnly: true } },
      },
    );
    const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
    const states = [page.widget('status').props?.value];
    page.send('load', 'click');
    await settle();
    states.push(page.widget('status').props?.value);
    answer.give([]);
    await settle();
    states.push(page.widget('status').props?.value);
    page.send('load', 'click');
    await settle();
    states.push(page.widget('status').props?.value);

    const statesOfSource = states.map((state) => String(state).split(' ')[0]);
    expect(states[1]).toBe('loading running');
    expect(namesIn(APP_TEXT, 'Sources', '`$sources.<id>.status` is')).toEqual(statesOfSource);
    expect(namesIn(APP_TEXT, 'Expressions', '`$handlers.<id>.status` is')).toEqual(['running']);
  });
});
