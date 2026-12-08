import { describe, expect, it } from 'vitest';
import { type SET_DATA } from '../actions';
import { createInitialState, type State } from '../model';
import { setData } from './set-data';

const setDataAction = (data: Record<string, unknown>): SET_DATA => ({
  type: 'SET_DATA',
  payload: { data },
});

describe('setData', () => {
  it('replaces the data with a copy of the root object of the new data', () => {
    const row = { name: 'Ada' };
    const data = { users: [row] };

    const next = setData(createInitialState('en-US'), setDataAction(data));

    expect(next.data).toEqual(data);
    expect(next.data === data).toBe(false);
    // Only the root is copied, so a row of the state is the row object of the app.
    expect(next.data['users'][0] === row).toBe(true);
  });

  it('counts each action', () => {
    const initial = createInitialState('en-US');
    const first = setData(initial, setDataAction({}));
    const second = setData(first, setDataAction({}));

    expect(initial.setDataCount).toBe(0);
    expect(first.setDataCount).toBe(1);
    expect(second.setDataCount).toBe(2);
  });

  it('records the new data in a definition that waits, and counts the action', () => {
    const initial = createInitialState('en-US');
    const waiting: State = {
      ...initial,
      pendingDefinition: { formDef: initial.formDef, compiled: initial.compiled },
    };

    const next = setData(waiting, setDataAction({ name: 'Ada' }));

    expect(next.pendingDefinition?.dataSetWhileWaiting === next.data).toBe(true);
    expect(next.setDataCount).toBe(1);
  });
});
