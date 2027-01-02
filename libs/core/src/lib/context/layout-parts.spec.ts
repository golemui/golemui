import { afterEach, describe, expect, it } from 'vitest';
import { type ValidatorFn } from '../form-validator';
import { FormContext } from './form.context';
import { addLayoutParts, forEachInstanceOnScreen, type LayoutParts } from './layout-parts';

/** Fails an empty value when the validator descriptor has `required: true`. */
const requiredValidators: ValidatorFn<{ required?: boolean }> = (validator) => ({
  '~standard': {
    version: 1,
    vendor: 'test',
    validate: (value) =>
      validator?.required && value === undefined
        ? { issues: [{ message: 'required' }] }
        : { value },
  },
});

type Widget = Record<string, unknown>;

const input = (uid: string, isRequired = false): Widget => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path: uid,
  validator: { type: 'string', required: isRequired },
});

const layout = (uid: string, children: Widget[]): Widget => ({
  uid,
  kind: 'layout',
  type: 'tabs',
  children,
});

function createForm(
  form: Widget[],
  formName = 'test',
  widgetLoaders: Record<string, () => Promise<unknown>> = {},
) {
  const context = new FormContext<unknown>();
  context.initialize(widgetLoaders, [], requiredValidators, 'submit', {}, undefined, {});
  context.store.dispatch({ type: 'INITIALIZE', payload: { formName, formDef: { form } } });
  context.store.dispatch({ type: 'SET_DATA', payload: { data: {} } });
  return context;
}

const removers: (() => void)[] = [];

/** Adds tabs with one open child, and writes each part that the form opens into `opened`. */
function addTabs(layoutDomId: string, openChild: string, opened: string[] = []) {
  const state = { openChild };
  const tabs: LayoutParts = {
    isOpen: (childUid) => childUid === state.openChild,
    open: (childUid) => {
      opened.push(childUid);
      state.openChild = childUid;
    },
  };
  const remove = addLayoutParts(layoutDomId, tabs);
  removers.push(remove);
  return { state, opened, remove };
}

/** Adds tabs, and waits until the form had the time to open a part of them. */
async function addNewTabs(layoutDomId: string, openChild: string) {
  const tabs = addTabs(layoutDomId, openChild);
  await Promise.resolve();
  return tabs;
}

describe('forEachInstanceOnScreen', () => {
  afterEach(() => {
    removers.forEach((remove) => remove());
    removers.length = 0;
  });

  const uidsOnScreen = ({ store }: ReturnType<typeof createForm>) => {
    const uids: string[] = [];
    forEachInstanceOnScreen(store.getState(), ({ uid }) => uids.push(uid));
    return uids.filter((uid) => !uid.startsWith('#'));
  };

  it('leaves out the widgets in a closed part, also in an open part inside it', () => {
    const inner = layout('inner', [input('deep')]);
    const context = createForm([
      input('outside'),
      layout('outer', [layout('one', [input('first')]), layout('two', [inner])]),
    ]);
    addTabs('test-outer', 'one');
    addTabs('test-inner', 'deep');

    expect(uidsOnScreen(context)).toEqual(['outside', 'outer', 'one', 'first']);
  });

  it('leaves out the widgets in a layout that can hide them and is not on the page yet', () => {
    const { store } = createForm([
      layout('new', [input('inNew')]),
      { ...layout('grid', [input('inGrid')]), type: 'grid' },
    ]);
    const uids: string[] = [];
    forEachInstanceOnScreen(
      store.getState(),
      ({ uid }) => uids.push(uid),
      (type) => type === 'tabs',
    );

    expect(uids.filter((uid) => !uid.startsWith('#'))).toEqual(['new', 'grid', 'inGrid']);
  });

  it('leaves out a hidden widget and everything in a hidden layout', () => {
    const context = createForm([
      { ...input('secret'), include: { when: 'false' } },
      { ...layout('box', [input('inside')]), exclude: { when: 'true' } },
      input('visible'),
    ]);

    expect(uidsOnScreen(context)).toEqual(['visible']);
  });

  it('leaves out a layout with a fallback in its place, and keeps a widget with older values', () => {
    const text = '{{ $form.city.toUpperCase() }}';
    const context = createForm([
      { ...layout('broken', [input('inBroken')]), props: { label: '{{ $form.none.deep }}' } },
      { uid: 'city', kind: 'display', type: 'text', props: { text } },
    ]);
    expect(uidsOnScreen(context)).toEqual([]);

    context.store.dispatch({ type: 'SET_DATA', payload: { data: { city: 'Rome' } } });
    context.store.dispatch({ type: 'SET_DATA', payload: { data: { city: 7 } } });

    expect(uidsOnScreen(context)).toEqual(['city']);
  });

  it('visits the widgets of each row of a repeater', () => {
    const template = { ...layout('row', [input('rows.items.name')]), type: 'flex' };
    const context = createForm([
      { uid: 'rows', kind: 'input', type: 'repeater', path: 'rows', props: { template } },
    ]);
    context.store.dispatch({ type: 'SET_DATA', payload: { data: { rows: [{}, {}] } } });

    expect(uidsOnScreen(context)).toEqual([
      'rows',
      'row[0]',
      'rows.items.name[0]',
      'row[1]',
      'rows.items.name[1]',
    ]);
  });
});

describe('the parts of the layouts after a submit', () => {
  afterEach(() => removers.splice(0).forEach((remove) => remove()));

  it('opens each closed part around the first wrong input, the outermost first', () => {
    const context = createForm([
      layout('outer', [
        input('one'),
        layout('two', [layout('inner', [input('three'), input('four', true)])]),
        input('five', true),
      ]),
    ]);
    const opened: string[] = [];
    addTabs('test-inner', 'three', opened);
    addTabs('test-outer', 'one', opened);

    context.emitSubmitEvent();

    expect(opened).toEqual(['two', 'four']);
  });

  it('opens nothing while a wrong input is in an open part', () => {
    const context = createForm([
      layout('parts', [input('one', true), input('two'), input('three', true)]),
    ]);
    const { opened } = addTabs('test-parts', 'three');

    context.emitSubmitEvent();

    expect(opened).toEqual([]);
  });

  it('opens nothing while a wrong input is outside the layouts that hide their children', () => {
    const context = createForm([
      layout('parts', [input('one'), input('two', true)]),
      layout('grid', [input('three', true)]),
    ]);
    const { opened } = addTabs('test-parts', 'one');

    context.emitSubmitEvent();

    expect(opened).toEqual([]);
  });

  it('opens nothing for a submit that the form sends', () => {
    const context = createForm([layout('parts', [input('one'), input('two')])]);
    const { opened } = addTabs('test-parts', 'one');
    let submits = 0;
    context.submit$.subscribe(() => (submits += 1));

    context.emitSubmitEvent();

    expect(submits).toBe(1);
    expect(opened).toEqual([]);
  });

  it('opens nothing while the health of the form is not ok', () => {
    const context = createForm([layout('parts', [input('one'), input('two', true)])]);
    const { opened } = addTabs('test-parts', 'one');
    context.store.dispatch({
      type: 'SET_FORM_HEALTH',
      payload: { formHealth: { status: 'errored', code: 10_001, message: 'Offline' } },
    });

    context.emitSubmitEvent();

    expect(opened).toEqual([]);
  });

  it('opens the part of an input whose values cannot be computed', () => {
    const context = createForm([
      layout('parts', [input('one'), { ...input('two'), label: '{{ $form.missing.name }}' }]),
    ]);
    const { opened } = addTabs('test-parts', 'one');

    context.emitSubmitEvent();

    expect(context.store.getState().isFormValid).toBe(false);
    expect(opened).toEqual(['two']);
  });

  it('opens the part of an input with a message of the app only after the next submit', () => {
    const context = createForm([layout('parts', [input('one'), input('two')])]);
    const { opened } = addTabs('test-parts', 'one');
    context.store.dispatch({
      type: 'INJECT_VALIDATION_ISSUES',
      payload: { path: 'two', issues: ['Taken'] },
    });
    expect(opened).toEqual([]);

    context.emitSubmitEvent();

    expect(opened).toEqual(['two']);
  });

  it('opens a layout of the form that got the submit, and of no other form', () => {
    const form = [layout('parts', [input('one'), input('two', true)])];
    const first = createForm(form, 'first');
    createForm(form, 'second');
    const { opened: openedInFirst } = addTabs('first-parts', 'one');
    const { opened: openedInSecond } = addTabs('second-parts', 'one');

    first.emitSubmitEvent();

    expect(openedInFirst).toEqual(['two']);
    expect(openedInSecond).toEqual([]);
  });

  describe('of a layout that comes to the page after the submit', () => {
    const nestedForm = [
      layout('outer', [
        input('one'),
        layout('two', [layout('inner', [input('three'), input('four', true)])]),
      ]),
    ];

    it('opens the part of the wrong input one time', async () => {
      const context = createForm(nestedForm);
      addTabs('test-outer', 'one');
      context.emitSubmitEvent();

      const first = await addNewTabs('test-inner', 'three');
      expect(first.opened).toEqual(['four']);

      first.remove();
      expect((await addNewTabs('test-inner', 'three')).opened).toEqual([]);
    });

    it('opens the part when the layout is removed and added again at once', async () => {
      const context = createForm(nestedForm);
      const outer = addTabs('test-outer', 'one');
      context.emitSubmitEvent();
      outer.remove();
      addTabs('test-outer', 'two');
      const first = addTabs('test-inner', 'three');
      first.remove();

      expect((await addNewTabs('test-inner', 'three')).opened).toEqual(['four']);
      expect(first.opened).toEqual([]);
    });

    it('opens the part when another form gets a submit before', async () => {
      const context = createForm(nestedForm);
      const otherContext = createForm([input('name', true)], 'other');
      addTabs('test-outer', 'one');
      context.emitSubmitEvent();
      otherContext.emitSubmitEvent();

      expect((await addNewTabs('test-inner', 'three')).opened).toEqual(['four']);
    });

    it('opens the part of a layout whose code still loads', async () => {
      let endLoad!: () => void;
      const loadTabs = () => new Promise<unknown>((resolve) => (endLoad = () => resolve('tabs')));
      const context = createForm([layout('parts', [input('one'), input('two', true)])], 'test', {
        tabs: loadTabs,
      });
      const load = context.widgetRegistry.loadWidget('tabs');
      context.emitSubmitEvent();
      endLoad();
      await load;

      const first = await addNewTabs('test-parts', 'one');
      expect(first.opened).toEqual(['two']);

      // The code is here now, so the layout is on the page and the input is visible.
      first.opened.splice(0);
      context.emitSubmitEvent();
      expect(first.opened).toEqual([]);
    });

    it('opens nothing after the user opened another part around it', async () => {
      const context = createForm(nestedForm);
      const outer = addTabs('test-outer', 'one');
      context.emitSubmitEvent();
      outer.state.openChild = 'one';

      expect((await addNewTabs('test-inner', 'three')).opened).toEqual([]);
    });

    it('opens nothing when the input is not wrong any more', async () => {
      const inner = { ...layout('inner', [input('three'), input('four')]) };
      inner['props'] = { title: '{{ $form.customer.name }}' };
      const context = createForm([layout('outer', [input('one'), layout('two', [inner])])]);
      const outer = addTabs('test-outer', 'one');
      context.emitSubmitEvent();
      expect(outer.opened).toEqual(['two']);
      // The app loads the record, so the inner tabs show in the place of their fallback.
      const data = { customer: { name: 'Ada' } };
      context.store.dispatch({ type: 'SET_DATA', payload: { data } });

      expect((await addNewTabs('test-inner', 'four')).opened).toEqual([]);
    });

    it('opens nothing after the form sent a later submit', async () => {
      const context = createForm(nestedForm);
      addTabs('test-outer', 'one');
      context.emitSubmitEvent();
      context.store.dispatch({ type: 'SET_DATA', payload: { data: { four: 'x' } } });
      context.emitSubmitEvent();
      context.store.dispatch({
        type: 'INJECT_VALIDATION_ISSUES',
        payload: { path: 'four', issues: ['Taken'] },
      });

      expect((await addNewTabs('test-inner', 'three')).opened).toEqual([]);
    });

    it('opens nothing in a new form with the same name', async () => {
      const loaders = { tabs: () => Promise.resolve('tabs') };
      const context = createForm(nestedForm, 'test', loaders);
      // The code of the tabs still loads, so the form has no layout on the page.
      context.emitSubmitEvent();
      context.isFormGone = true;
      createForm(nestedForm, 'test', loaders);

      expect((await addNewTabs('test-outer', 'one')).opened).toEqual([]);
    });

    it('opens nothing after the form started again with another store', async () => {
      const context = createForm(nestedForm);
      addTabs('test-outer', 'one');
      context.emitSubmitEvent();
      context.initialize({}, [], requiredValidators, 'submit', {}, undefined, {});

      expect((await addNewTabs('test-inner', 'three')).opened).toEqual([]);
    });
  });

  it('keeps the new layout when the old one with the same DOM id is removed after it', () => {
    const context = createForm([layout('parts', [input('one'), input('two', true)])]);
    const old = addTabs('test-parts', 'one');
    const { opened } = addTabs('test-parts', 'one');
    old.remove();

    context.emitSubmitEvent();

    expect(opened).toEqual(['two']);
    expect(old.opened).toEqual([]);
  });

  it('uses the old layout again when a new one with the same DOM id is removed', () => {
    const context = createForm([layout('parts', [input('one'), input('two', true)])]);
    const { opened } = addTabs('test-parts', 'one');
    addTabs('test-parts', 'one').remove();

    context.emitSubmitEvent();

    expect(opened).toEqual(['two']);
  });
});
