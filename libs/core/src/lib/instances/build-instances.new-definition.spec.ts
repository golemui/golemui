import { describe, expect, it } from 'vitest';
import { compileForm } from '../compile/compile-form';
import { type CompiledForm, type CompiledWidget } from '../compile/compiled-form';
import { formDefDecoder } from '../form';
import { type FormWidget } from '../form-widget';
import { buildWidgetInstances } from './build-instances';
import { NO_WIDGET_ERRORS } from './widget-error';
import {
  emptyWidgetInstanceTree,
  forEachInstance,
  type WidgetInstance,
  type WidgetInstanceTree,
} from './widget-instance';

/**
 * The widget instances of a form that got a new definition: which instances of the tree before
 * are used again, and which are created again.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/instances/build-instances.new-definition.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

/**
 * Compiles the widgets of a form as the form does, with the root layout around them. The
 * definition goes through JSON text first, so two calls with equal widgets share no object.
 *
 * @param previous - The compiled form of the definition before.
 */
const compile = (form: unknown[], previous?: CompiledForm): CompiledForm => {
  const formDef = formDefDecoder.parse(
    JSON.parse(JSON.stringify({ form: { uid: '', kind: 'layout', type: 'grid', children: form } })),
  );
  return compileForm(formDef, 'warn', previous);
};

/** Compiles a definition whose `form` is the root layout itself, as a host can write it. */
const compileRoot = (root: unknown, previous?: CompiledForm): CompiledForm =>
  compileForm(formDefDecoder.parse(JSON.parse(JSON.stringify({ form: root }))), 'warn', previous);

const build = (
  compiled: CompiledForm,
  data: Record<string, unknown>,
  previous: WidgetInstanceTree = emptyWidgetInstanceTree(),
  older?: WidgetInstanceTree,
): WidgetInstanceTree => buildWidgetInstances(compiled.root, data, previous, older);

const instancesOf = (tree: WidgetInstanceTree): WidgetInstance[] => {
  const instances: WidgetInstance[] = [];
  forEachInstance(tree.root, (instance) => instances.push(instance));
  return instances;
};

const uidsOf = (tree: WidgetInstanceTree): string[] =>
  instancesOf(tree).map((instance) => instance.uid);

const instanceOf = (tree: WidgetInstanceTree, uid: string): WidgetInstance => {
  const instance = instancesOf(tree).find((candidate) => candidate.uid === uid);
  if (instance === undefined) {
    throw new Error(`The tree has no instance with the uid ${uid}`);
  }
  return instance;
};

/** The uids of the instances of `next` that are not instances of `previous`. */
const uidsCreatedAgain = (previous: WidgetInstanceTree, next: WidgetInstanceTree): string[] => {
  const instancesBefore = new Set(instancesOf(previous));
  return instancesOf(next)
    .filter((instance) => !instancesBefore.has(instance))
    .map((instance) => instance.uid);
};

const compiledWidgetOf = (compiled: CompiledForm, uid: string): CompiledWidget => {
  const find = (widget: CompiledWidget | undefined): CompiledWidget | undefined => {
    if (widget === undefined || widget.source.uid === uid) {
      return widget;
    }
    for (const child of widget.children) {
      const found = find(child);
      if (found !== undefined) {
        return found;
      }
    }
    return find(widget.repeater?.rowLayout);
  };
  const widget = find(compiled.root);
  if (widget === undefined) {
    throw new Error(`The compiled form has no widget with the uid ${uid}`);
  }
  return widget;
};

/**
 * Gives every instance of a tree the two results of a derive: flags and a computed widget. A
 * build never computes them, so a test of a build writes them here. An empty list of children or
 * rows stays the same list, as after a derive.
 */
const withResultsOfADerive = (tree: WidgetInstanceTree): WidgetInstanceTree => {
  const listWithResults = (instances: readonly WidgetInstance[]): readonly WidgetInstance[] =>
    instances.length === 0 ? instances : instances.map(withResults);
  const withResults = (instance: WidgetInstance): WidgetInstance => ({
    ...instance,
    flags: { hidden: false },
    calculated: { source: instance.source, current: { ...instance.source } as FormWidget<string> },
    children: listWithResults(instance.children),
    rows: listWithResults(instance.rows),
  });
  return {
    root: tree.root === undefined ? undefined : withResults(tree.root),
    errors: NO_WIDGET_ERRORS,
  };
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

const layout = (uid: string, children: unknown[]) => ({
  uid,
  kind: 'layout',
  type: 'grid',
  children,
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
const contactForm = (nameLabel: string): unknown[] => [
  heading('title'),
  layout('section', [textInput('name', 'name', { label: nameLabel }), textInput('email', 'email')]),
  button('save'),
];

/** A title and a list of users. Each row has a name and a button. */
const usersForm = (nameLabel: string, titleSize = 12): unknown[] => [
  heading('title', { size: titleSize }),
  repeater('users', 'users', [
    textInput('name', 'users.items.name', { label: nameLabel }),
    button('remove'),
  ]),
];

const twoUsers = { users: [{ name: 'Ada' }, { name: 'Grace' }] };

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('buildWidgetInstances for a form with a new definition', () => {
  describe('the revision of an instance', () => {
    it('is the revision of the compiled widget that the instance was built from', () => {
      const first = compile(contactForm('Name'));
      const second = compile(contactForm('Full name'), first);

      const tree = build(second, {}, build(first, {}));

      expect(
        Object.fromEntries(
          instancesOf(tree).map((instance) => [instance.uid, instance.compiledRevision]),
        ),
      ).toEqual({ '#0': 2, title: 1, section: 2, name: 2, email: 1, save: 1 });
    });
  });

  describe('a changed widget', () => {
    it('keeps the instance of each widget that the new definition does not change', () => {
      const first = compile(contactForm('Name'));
      const before = withResultsOfADerive(build(first, {}));

      const tree = build(compile(contactForm('Full name'), first), {}, before);

      for (const uid of ['title', 'email', 'save']) {
        expect(instanceOf(tree, uid)).toBe(instanceOf(before, uid));
      }
      expect(uidsCreatedAgain(before, tree)).toEqual(['#0', 'section', 'name']);
    });

    it('creates the instance of a changed widget again, with no flags and no computed widget of before', () => {
      const first = compile(contactForm('Name'));
      const second = compile(contactForm('Full name'), first);
      const before = withResultsOfADerive(build(first, {}));

      const name = instanceOf(build(second, {}, before), 'name');

      expect(name).toEqual({
        uid: 'name',
        source: compiledWidgetOf(second, 'name').source,
        compiledRevision: 2,
        path: 'name',
        rowIndexes: [],
        itemPath: undefined,
        children: [],
        rows: [],
        flags: undefined,
        calculated: undefined,
      });
      expect(name.source).toBe(compiledWidgetOf(second, 'name').source);
      // The one empty list that every instance without children or rows has.
      expect(name.children).toBe(instanceOf(before, 'email').children);
      expect(name.rows).toBe(instanceOf(before, 'email').rows);
    });

    it('creates the instance of each layout above a changed widget again, with the instances of its other widgets', () => {
      const first = compile(contactForm('Name'));
      const second = compile(contactForm('Full name'), first);
      const before = withResultsOfADerive(build(first, {}));

      const tree = build(second, {}, before);

      const section = instanceOf(tree, 'section');
      expect(section.source).toBe(compiledWidgetOf(second, 'section').source);
      expect(section.flags).toBeUndefined();
      expect(section.calculated).toBeUndefined();
      expect(section.children).toEqual([instanceOf(tree, 'name'), instanceOf(before, 'email')]);
      expect(section.children[1]).toBe(instanceOf(before, 'email'));
    });

    it('returns the tree of the new definition again when the data has the same rows', () => {
      const first = compile(usersForm('Name'));
      const second = compile(usersForm('Full name'), first);
      const treeOfSecond = build(second, twoUsers, build(first, twoUsers));

      expect(treeOfSecond.root?.compiledRevision).toBe(2);
      expect(build(second, { users: [{ name: 'Linus' }, {}] }, treeOfSecond)).toBe(treeOfSecond);
    });
  });

  describe('a widget that is added, removed or moved', () => {
    it('keeps the instances of the widgets after a new widget', () => {
      const first = compile(contactForm('Name'));
      const before = withResultsOfADerive(build(first, {}));
      const withPhone = [
        heading('title'),
        layout('section', [
          textInput('phone', 'phone'),
          textInput('name', 'name', { label: 'Name' }),
          textInput('email', 'email'),
        ]),
        button('save'),
      ];

      const tree = build(compile(withPhone, first), {}, before);

      expect(uidsCreatedAgain(before, tree)).toEqual(['#0', 'section', 'phone']);
      expect(instanceOf(tree, 'section').children).toEqual([
        instanceOf(tree, 'phone'),
        instanceOf(before, 'name'),
        instanceOf(before, 'email'),
      ]);
    });

    it('has no instance for a widget that the new definition does not have', () => {
      const first = compile(contactForm('Name'));
      const before = withResultsOfADerive(build(first, {}));
      const withoutName = [
        heading('title'),
        layout('section', [textInput('email', 'email')]),
        button('save'),
      ];

      const tree = build(compile(withoutName, first), {}, before);

      expect(uidsOf(tree)).toEqual(['#0', 'title', 'section', 'email', 'save']);
      expect(instanceOf(tree, 'email')).toBe(instanceOf(before, 'email'));
    });

    it('gives each widget its own instance when two widgets change their places', () => {
      const first = compile([heading('title'), textInput('name', 'name'), button('save')]);
      const before = withResultsOfADerive(build(first, {}));

      const tree = build(
        compile([button('save'), textInput('name', 'name'), heading('title')], first),
        {},
        before,
      );

      expect(tree.root?.children).toEqual([
        instanceOf(before, 'save'),
        instanceOf(before, 'name'),
        instanceOf(before, 'title'),
      ]);
      expect(uidsCreatedAgain(before, tree)).toEqual(['#0']);
    });

    it('does not give a new widget the instance of the widget that had its place', () => {
      const first = compile([textInput('name', 'name'), button('save')]);
      const second = compile([textInput('email', 'email'), button('save')], first);
      const before = withResultsOfADerive(build(first, {}));

      const tree = build(second, {}, before);

      expect(uidsOf(tree)).toEqual(['#0', 'email', 'save']);
      expect(instanceOf(tree, 'email').source).toBe(compiledWidgetOf(second, 'email').source);
      expect(instanceOf(tree, 'email').calculated).toBeUndefined();
      expect(instanceOf(tree, 'save')).toBe(instanceOf(before, 'save'));
    });

    it('keeps a widget that moved to another layout, with every instance below it', () => {
      const address = layout('address', [textInput('city', 'city'), textInput('street', 'street')]);
      const first = compile([layout('left', [address]), layout('right', [])]);
      const before = withResultsOfADerive(build(first, {}));

      const tree = build(
        compile([layout('left', []), layout('right', [address])], first),
        {},
        before,
      );

      expect(uidsCreatedAgain(before, tree)).toEqual(['#0', 'left', 'right']);
      expect(instanceOf(tree, 'right').children).toEqual([instanceOf(before, 'address')]);
    });

    it('builds the instances of a root layout that was below the root before', () => {
      const main = layout('main', [textInput('name', 'name'), textInput('email', 'email')]);
      const first = compile([main]);
      const before = withResultsOfADerive(build(first, {}));

      const tree = build(compileRoot(main, first), {}, before);

      expect(uidsOf(tree)).toEqual(['main', 'name', 'email']);
      expect(instanceOf(tree, 'name')).toBe(instanceOf(before, 'name'));
      expect(instanceOf(tree, 'email')).toBe(instanceOf(before, 'email'));
    });

    it('does not give an input whose uid ends with an index the instance of a row widget with that uid', () => {
      // An input without a uid gets `<path>-<type>`, so its type can end its uid with an index.
      const form = (titleSize: number): unknown[] => [
        heading('title', { size: titleSize }),
        { kind: 'input', type: 'b[0]', path: 'a' },
        repeater('list', 'list', [heading('a-b')]),
      ];
      const data = { list: [{}] };
      const first = compile(form(12));
      const before = withResultsOfADerive(build(first, data));
      expect(uidsOf(before)).toEqual(['#0', 'title', 'a-b[0]', 'list', 'listRow[0]', 'a-b[0]']);

      const tree = build(compile(form(6), first), data, before);

      expect(tree.root?.children[1]).toMatchObject({
        uid: 'a-b[0]',
        path: 'a',
        rowIndexes: [],
        source: { kind: 'input', type: 'b[0]' },
      });
    });
  });

  describe('the rows of a repeater', () => {
    it('keeps the repeater and its rows when another widget changed', () => {
      const first = compile(usersForm('Name'));
      const before = withResultsOfADerive(build(first, twoUsers));

      const tree = build(compile(usersForm('Name', 6), first), twoUsers, before);

      expect(uidsCreatedAgain(before, tree)).toEqual(['#0', 'title']);
      expect(instanceOf(tree, 'users')).toBe(instanceOf(before, 'users'));
    });

    it('keeps the row instances of the widgets that stay when a widget of the row layout changed', () => {
      const first = compile(usersForm('Name'));
      const second = compile(usersForm('Full name'), first);
      const before = withResultsOfADerive(build(first, twoUsers));

      const tree = build(second, twoUsers, before);

      expect(uidsCreatedAgain(before, tree)).toEqual([
        '#0',
        'users',
        'usersRow[0]',
        'name[0]',
        'usersRow[1]',
        'name[1]',
      ]);
      expect(instanceOf(tree, 'usersRow[1]').children).toEqual([
        instanceOf(tree, 'name[1]'),
        instanceOf(before, 'remove[1]'),
      ]);
      expect(instanceOf(tree, 'usersRow[1]').children[1]).toBe(instanceOf(before, 'remove[1]'));
    });

    it('gives a row instance that is created again the uid, the path and the indexes of its row', () => {
      const first = compile(usersForm('Name'));
      const second = compile(usersForm('Full name'), first);
      const before = withResultsOfADerive(build(first, twoUsers));

      const tree = build(second, twoUsers, before);

      const nameOfRow = compiledWidgetOf(second, 'name').source;
      expect(instanceOf(tree, 'name[1]')).toEqual({
        uid: 'name[1]',
        source: { ...nameOfRow, uid: 'name[1]', path: 'users.1.name' },
        compiledRevision: 2,
        path: 'users.1.name',
        rowIndexes: [1],
        itemPath: 'users.1',
        children: [],
        rows: [],
        flags: undefined,
        calculated: undefined,
      });
      expect(instanceOf(tree, 'usersRow[1]')).toMatchObject({
        uid: 'usersRow[1]',
        rowIndexes: [1],
        itemPath: 'users.1',
        flags: undefined,
        calculated: undefined,
      });
    });

    it('keeps the rows of before and builds the row that the data adds, in one build', () => {
      const first = compile(usersForm('Name'));
      const before = withResultsOfADerive(build(first, { users: [{ name: 'Ada' }] }));

      const tree = build(compile(usersForm('Name', 6), first), twoUsers, before);

      expect(uidsOf(tree)).toEqual([
        '#0',
        'title',
        'users',
        'usersRow[0]',
        'name[0]',
        'remove[0]',
        'usersRow[1]',
        'name[1]',
        'remove[1]',
      ]);
      expect(instanceOf(tree, 'title').source).toMatchObject({ size: 6 });
      expect(instanceOf(tree, 'usersRow[0]')).toBe(instanceOf(before, 'usersRow[0]'));
      expect(instanceOf(tree, 'users').calculated).toBe(instanceOf(before, 'users').calculated);
    });

    it('has no row for an empty place of the array in a row layout that changed', () => {
      const first = compile(usersForm('Name'));
      const second = compile(usersForm('Full name'), first);
      const usersWithEmptyPlace: unknown[] = [];
      usersWithEmptyPlace[1] = { name: 'Grace' };
      const before = withResultsOfADerive(build(first, { users: usersWithEmptyPlace }));

      const tree = build(second, { users: usersWithEmptyPlace }, before);

      expect(uidsOf(tree)).toEqual(['#0', 'title', 'users', 'usersRow[1]', 'name[1]', 'remove[1]']);
      expect(instanceOf(tree, 'name[1]').source).toMatchObject({ label: 'Full name' });
      expect(instanceOf(tree, 'remove[1]')).toBe(instanceOf(before, 'remove[1]'));
    });

    it('creates every row instance again when the path of the repeater changed', () => {
      const first = compile([repeater('users', 'users', [button('remove')])]);
      const second = compile([repeater('users', 'people', [button('remove')])], first);
      const data = { users: [{}, {}], people: [{}] };
      const before = withResultsOfADerive(build(first, data));

      const tree = build(second, data, before);

      expect(uidsOf(tree)).toEqual(['#0', 'users', 'usersRow[0]', 'remove[0]']);
      expect(uidsCreatedAgain(before, tree)).toEqual(['#0', 'users', 'usersRow[0]', 'remove[0]']);
      expect(instanceOf(tree, 'usersRow[0]').itemPath).toBe('people.0');
    });

    it('keeps the instances of a repeater in a row when another widget of that row changed', () => {
      const teams = (teamLabel: string): unknown[] => [
        repeater('teams', 'teams', [
          textInput('teamName', 'teams.items.name', { label: teamLabel }),
          repeater('devs', 'teams.items.devs', [
            textInput('devName', 'teams.items.devs.items.name'),
          ]),
        ]),
      ];
      const data = { teams: [{ devs: [{}, {}] }, { devs: [{}] }] };
      const first = compile(teams('Team'));
      const before = withResultsOfADerive(build(first, data));

      const tree = build(compile(teams('Team name'), first), data, before);

      expect(uidsCreatedAgain(before, tree)).toEqual([
        '#0',
        'teams',
        'teamsRow[0]',
        'teamName[0]',
        'teamsRow[1]',
        'teamName[1]',
      ]);
      expect(instanceOf(tree, 'devs[0]')).toBe(instanceOf(before, 'devs[0]'));
      expect(instanceOf(tree, 'devName[0][1]')).toBe(instanceOf(before, 'devName[0][1]'));
    });

    it('gives a changed input that is no repeater no rows when its value is a list', () => {
      const tags = (label: string): unknown[] => [
        { uid: 'tags', kind: 'input', type: 'multiselect', path: 'tags', label },
      ];
      const first = compile(tags('Tags'));
      const before = withResultsOfADerive(build(first, { tags: ['a', 'b'] }));

      const tree = build(compile(tags('Labels'), first), { tags: ['a', 'b'] }, before);

      expect(uidsOf(tree)).toEqual(['#0', 'tags']);
      expect(instanceOf(tree, 'tags')).toMatchObject({ compiledRevision: 2, rows: [] });
    });

    it('gives a changed repeater with an empty list the shared empty list of rows', () => {
      const first = compile(usersForm('Name'));
      const before = withResultsOfADerive(build(first, { users: [] }));
      const withLabel = usersForm('Name');
      withLabel[1] = { ...(withLabel[1] as object), label: 'Team members' };

      const tree = build(compile(withLabel, first), { users: [] }, before);

      expect(instanceOf(tree, 'users').compiledRevision).toBe(2);
      expect(instanceOf(tree, 'users').rows).toBe(instanceOf(before, 'title').rows);
    });

    it('gives a changed repeater with rows the shared empty list of children', () => {
      const first = compile(usersForm('Name'));
      const before = withResultsOfADerive(build(first, twoUsers));
      const withLabel = usersForm('Name');
      withLabel[1] = { ...(withLabel[1] as object), label: 'Team members' };

      const tree = build(compile(withLabel, first), twoUsers, before);

      expect(instanceOf(tree, 'users').compiledRevision).toBe(2);
      expect(instanceOf(tree, 'users').children).toBe(instanceOf(before, 'title').children);
    });

    it('builds the rows of a new repeater from the data', () => {
      const first = compile([heading('title', { size: 12 })]);
      const before = withResultsOfADerive(build(first, twoUsers));

      const tree = build(compile(usersForm('Name'), first), twoUsers, before);

      expect(uidsOf(tree)).toEqual([
        '#0',
        'title',
        'users',
        'usersRow[0]',
        'name[0]',
        'remove[0]',
        'usersRow[1]',
        'name[1]',
        'remove[1]',
      ]);
      expect(instanceOf(tree, 'title')).toBe(instanceOf(before, 'title'));
      expect(instanceOf(tree, 'name[1]')).toMatchObject({
        compiledRevision: 2,
        path: 'users.1.name',
        rowIndexes: [1],
        itemPath: 'users.1',
      });
    });
  });

  describe('a tree that is older than the definition before', () => {
    it('finds the instances of a tree that is two definitions old', () => {
      const first = compile(contactForm('Name'));
      const second = compile(contactForm('Full name'), first);
      const withoutSave = contactForm('Full name').slice(0, 2);
      const third = compile(withoutSave, second);
      const treeOfFirst = withResultsOfADerive(build(first, {}));

      const tree = build(third, {}, treeOfFirst);

      expect(uidsOf(tree)).toEqual(['#0', 'title', 'section', 'name', 'email']);
      expect(uidsCreatedAgain(treeOfFirst, tree)).toEqual(['#0', 'section', 'name']);
    });

    it('creates the instance of a widget again when a later definition gives it the value of before again', () => {
      const first = compile(contactForm('Name'));
      const second = compile(contactForm('Full name'), first);
      const third = compile(contactForm('Name'), second);
      const treeOfFirst = withResultsOfADerive(build(first, {}));

      const tree = build(third, {}, treeOfFirst);

      // The widget was compiled again two times, and its instance was built from the first one.
      expect(uidsCreatedAgain(treeOfFirst, tree)).toEqual(['#0', 'section', 'name']);
      expect(instanceOf(tree, 'name').compiledRevision).toBe(3);
    });

    it('creates the instance of a widget again after a definition whose root was a layout below the root before', () => {
      const city = (type: string, label: string) => ({
        uid: 'city',
        kind: 'input',
        type,
        path: 'city',
        label,
      });
      const main = layout('main', [heading('title')]);
      const first = compile([main, city('textinput', 'City')]);
      const second = compile([main, city('textinput', 'Town')], first);
      const treeOfSecond = withResultsOfADerive(build(second, {}, build(first, {})));
      // No derive runs for the next three definitions, as when the form has a health error.
      const third = compileRoot(main, second);
      const fourth = compileRoot(layout('main', [heading('title'), city('select', 'Town')]), third);
      const fifth = compileRoot(
        layout('main', [heading('title'), city('select', 'Town'), heading('note')]),
        fourth,
      );

      const tree = build(fifth, {}, treeOfSecond);

      expect(instanceOf(tree, 'city').source).toBe(compiledWidgetOf(fifth, 'city').source);
      expect(instanceOf(tree, 'city').source).toMatchObject({ type: 'select' });
    });
  });

  describe('an older tree', () => {
    it('does not use an older tree that was built for another definition', () => {
      const first = compile(usersForm('Name'));
      const second = compile(usersForm('Full name'), first);
      const treeOfFirst = withResultsOfADerive(build(first, twoUsers));
      const withoutRows = build(second, {}, treeOfFirst);

      const tree = build(second, twoUsers, withoutRows, treeOfFirst);

      expect(tree).toEqual(build(second, twoUsers, withoutRows));
      const instancesOfFirst = new Set(instancesOf(treeOfFirst));
      const rowInstances = instancesOf(tree).filter((instance) => instance.rowIndexes.length > 0);
      expect(rowInstances.map((instance) => instance.uid)).toEqual([
        'usersRow[0]',
        'name[0]',
        'remove[0]',
        'usersRow[1]',
        'name[1]',
        'remove[1]',
      ]);
      expect(rowInstances.filter((instance) => instancesOfFirst.has(instance))).toEqual([]);
      expect(instanceOf(tree, 'name[0]').source).toMatchObject({ label: 'Full name' });
    });

    it('uses an older tree that was built for the same definition', () => {
      const first = compile(usersForm('Name'));
      const second = compile(usersForm('Full name'), first);
      const treeOfSecond = withResultsOfADerive(build(second, twoUsers, build(first, twoUsers)));
      const withoutRows = build(second, {}, treeOfSecond);

      const tree = build(second, twoUsers, withoutRows, treeOfSecond);

      expect(tree).toBe(treeOfSecond);
      expect(instanceOf(tree, 'name[1]').compiledRevision).toBe(2);
    });
  });
});
