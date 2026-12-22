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

  describe('an issue that a widget reported itself', () => {
    const issue = ['Incomplete date'];
    /** The widget at `path` rejected the text of its user, and `app` has an issue of the app. */
    const stateWithIssue = (path: string, data: Record<string, unknown>): State => ({
      ...createInitialState('en-US'),
      data,
      injectedValidations: { [path]: issue, app: ['Taken'] },
      widgetReportedIssuePaths: { [path]: true },
    });

    it.each([
      ['a value for an empty input', 'birth', { birth: null }, { birth: '2000-01-01' }],
      ['no value for an input with a value', 'birth', { birth: '2030-01-01' }, {}],
      [
        'another value in a row',
        'users.1.birth',
        { users: [{}, { birth: '2030-01-01' }] },
        { users: [{}, { birth: '2000-01-01' }] },
      ],
      [
        'another range',
        'trip',
        { trip: { start: '2030-01-01', end: '2030-01-02' } },
        { trip: { start: '2030-01-01', end: '2030-01-09' } },
      ],
    ])('is removed when the new data has %s', (_name, path, dataBefore, data) => {
      const next = setData(stateWithIssue(path, dataBefore), setDataAction(data));

      expect(next.injectedValidations).toEqual({ app: ['Taken'] });
      expect(next.widgetReportedIssuePaths).toEqual({});
    });

    it.each([
      ['the same value', 'birth', { birth: '2030-01-01' }, { birth: '2030-01-01', name: 'Ada' }],
      ['no key for an empty input', 'birth', { birth: null }, { name: 'Ada' }],
      ['null for an input with no key', 'birth', {}, { birth: null }],
      [
        'an equal range in another object',
        'trip',
        { trip: { start: '2030-01-01', end: '2030-01-02' } },
        { trip: { start: '2030-01-01', end: '2030-01-02' } },
      ],
    ])('stays when the new data has %s', (_name, path, dataBefore, data) => {
      const state = stateWithIssue(path, dataBefore);
      const next = setData(state, setDataAction(data));

      expect(next.injectedValidations === state.injectedValidations).toBe(true);
      expect(next.widgetReportedIssuePaths === state.widgetReportedIssuePaths).toBe(true);
    });

    it('is removed alone, without a change of the rest of the state', () => {
      const state: State = {
        ...stateWithIssue('birth', { birth: null, start: null }),
        injectedValidations: { birth: issue, start: issue },
        widgetReportedIssuePaths: { birth: true, start: true },
        touched: true,
      };
      const data = { birth: '2000-01-01', start: null };

      expect(setData(state, setDataAction(data))).toEqual({
        ...state,
        data,
        setDataCount: 1,
        injectedValidations: { start: issue },
        widgetReportedIssuePaths: { start: true },
      });
    });

    it('is the only kind of issue that new data removes', () => {
      const state: State = {
        ...createInitialState('en-US'),
        data: { email: 'ada@example.com' },
        injectedValidations: { email: ['Taken'] },
      };

      const next = setData(state, setDataAction({ email: 'grace@example.com' }));

      expect(next.injectedValidations).toEqual({ email: ['Taken'] });
    });
  });
});
