import { describe, expect, it } from 'vitest';
import { compileForm } from '../compile/compile-form';
import { formDefDecoder } from '../form';
import { type ValidatorFn } from '../form-validator';
import { identityTranslator } from '../i18n';
import { type Action } from '../store/actions';
import { createInitialState, type State } from '../store/model';
import { reducer } from '../store/reducer';
import { buildWidgetInstances } from './build-instances';
import { instancesByUid } from './instances-by-uid';
import { NO_WIDGET_ERRORS } from './widget-error';
import { emptyWidgetInstanceTree, forEachInstance, type WidgetInstance } from './widget-instance';

/**
 * The lookup of the widget instances of a tree by their uid.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/instances/instances-by-uid.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

const validators: ValidatorFn<unknown> = () => ({
  '~standard': { version: 1, vendor: 'instances-by-uid-spec', validate: (value) => ({ value }) },
});

const reduce = reducer({
  validators,
  validateOn: 'eager',
  localization: identityTranslator('en-US'),
  functions: {},
});

const drive = (actions: Action[], from: State = createInitialState('en-US')): State =>
  actions.reduce(reduce, from);

const init = (form: unknown[]): Action => ({
  type: 'INITIALIZE',
  payload: { formName: 'instances-by-uid-form', formDef: { form } },
});

const setData = (data: Record<string, unknown>): Action => ({
  type: 'SET_DATA',
  payload: { data },
});

const instancesOf = (state: State): WidgetInstance[] => {
  const instances: WidgetInstance[] = [];
  forEachInstance(state.instances.root, (instance) => instances.push(instance));
  return instances;
};

const textInput = (uid: string, path: string) => ({ uid, kind: 'input', type: 'textinput', path });

const heading = (uid: string, more: Record<string, unknown> = {}) => ({
  uid,
  kind: 'display',
  type: 'heading',
  ...more,
});

const usersRepeater = () => ({
  uid: 'users',
  kind: 'input',
  type: 'repeater',
  path: 'users',
  props: {
    template: {
      uid: 'row',
      kind: 'layout',
      type: 'flex',
      children: [textInput('name', 'users.items.name')],
    },
  },
});

// -----------------------------------------------------------------------------
// Tests
// -----------------------------------------------------------------------------

describe('instancesByUid', () => {
  it('gives every instance of the tree by its uid', () => {
    const state = drive([
      init([
        { uid: 'box', kind: 'layout', type: 'flex', children: [textInput('email', 'email')] },
        usersRepeater(),
      ]),
      setData({ users: [{}, {}] }),
    ]);

    const instances = instancesByUid(state.instances);

    const inTree = instancesOf(state);
    expect([...instances.keys()]).toEqual(inTree.map((instance) => instance.uid));
    expect([...instances.keys()]).toEqual(
      expect.arrayContaining(['box', 'email', 'users', 'row[1]', 'name[1]']),
    );
    for (const instance of inTree) {
      expect(instances.get(instance.uid)).toBe(instance);
    }
  });

  it('gives a hidden instance too', () => {
    const state = drive([
      init([heading('note', { include: { when: '$form.showNote === true' } })]),
      setData({}),
    ]);

    const note = instancesByUid(state.instances).get('note');

    expect(note?.flags).toEqual({ hidden: true });
    expect(note?.calculated).toBeUndefined();
    expect(note).toBe(instancesOf(state).find((instance) => instance.uid === 'note'));
  });

  it('gives the same map for the same tree', () => {
    const state = drive([init([textInput('email', 'email')]), setData({})]);

    expect(instancesByUid(state.instances)).toBe(instancesByUid(state.instances));
    expect(instancesByUid({ root: state.instances.root, errors: NO_WIDGET_ERRORS })).toBe(
      instancesByUid(state.instances),
    );
  });

  it('gives the instances of the new tree after a derive that changed one', () => {
    const before = drive([
      init([heading('title', { props: { text: '{{ $form.title }}' } }), heading('after')]),
      setData({ title: 'A' }),
    ]);
    const titleBefore = instancesByUid(before.instances).get('title');

    const after = drive([setData({ title: 'B' })], before);

    const titleAfter = instancesByUid(after.instances).get('title');
    expect(after.instances).not.toBe(before.instances);
    expect(titleAfter).not.toBe(titleBefore);
    expect(titleAfter?.calculated?.current.props?.['text']).toBe('B');
    expect(instancesByUid(before.instances).get('title')).toBe(titleBefore);
    expect(titleBefore?.calculated?.current.props?.['text']).toBe('A');
    expect(instancesByUid(after.instances).get('after')).toBe(
      instancesByUid(before.instances).get('after'),
    );
  });

  it('gives an empty map for a tree without a root', () => {
    expect(instancesByUid(emptyWidgetInstanceTree()).size).toBe(0);
  });

  it('gives the last instance in the order of the document when two instances have one uid', () => {
    // INITIALIZE rejects a repeated uid, so the tree is built from the compiled form.
    const formDef = formDefDecoder.parse({
      form: {
        uid: '',
        kind: 'layout',
        type: 'grid',
        children: [textInput('name', 'first'), textInput('name', 'second')],
      },
    });
    const tree = buildWidgetInstances(
      compileForm(formDef, 'warn').root,
      {},
      emptyWidgetInstanceTree(),
    );
    const withUid: WidgetInstance[] = [];
    forEachInstance(tree.root, (instance) => {
      if (instance.uid === 'name') {
        withUid.push(instance);
      }
    });
    expect(withUid.map((instance) => instance.path)).toEqual(['first', 'second']);

    expect(instancesByUid(tree).get('name')).toBe(withUid[1]);
  });
});
