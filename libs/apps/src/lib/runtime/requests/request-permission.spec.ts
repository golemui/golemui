import { describe, expect, it } from 'vitest';
import type { CheckedRequest } from '../checked-runtime-options.js';
import type { Cause } from '../runtime-core.js';
import {
  isClickOrSubmit,
  isUserGesture,
  refusalOfLoad,
  refusalOfStep,
} from './request-permission.js';

const EVENTS: Cause['by'][] = ['click', 'submit', 'change', 'filter', 'blur', 'source'];

function request(other: Partial<CheckedRequest> = {}): CheckedRequest {
  return {
    run: () => undefined,
    args: undefined,
    callers: new Set(['user']),
    readOnly: false,
    userGesture: false,
    invalidates: [],
    ...other,
  };
}

/** The events with which a step of the caller starts the request. */
function allowedEvents(checked: CheckedRequest, caller: Cause['caller'] = 'user'): string[] {
  return EVENTS.filter((by) => refusalOfStep(checked, { caller, by }) === undefined);
}

describe('refusalOfStep', () => {
  it('allows a request that changes data only after a click, a submit or a changed input', () => {
    expect(allowedEvents(request())).toEqual(['click', 'submit', 'change']);
  });

  it('allows a request with `readOnly` for each event', () => {
    expect(allowedEvents(request({ readOnly: true }))).toEqual(EVENTS);
  });

  it('allows a request with `userGesture` only after a click or a submit', () => {
    expect(allowedEvents(request({ userGesture: true }))).toEqual(['click', 'submit']);
  });

  it('allows an agent only when the host opened the request for it', () => {
    const forBoth = request({ callers: new Set(['user', 'agent']) });

    expect(allowedEvents(request(), 'agent')).toEqual([]);
    expect(allowedEvents(request({ readOnly: true }), 'agent')).toEqual([]);
    expect(allowedEvents(forBoth, 'agent')).toEqual(['click', 'submit', 'change']);
  });

  it('allows no agent for a request with `userGesture`', () => {
    const checked = request({ callers: new Set(['user', 'agent']), userGesture: true });

    expect(allowedEvents(checked, 'agent')).toEqual([]);
  });

  it('refuses the user when the host opened the request only for an agent', () => {
    expect(allowedEvents(request({ callers: new Set(['agent']) }))).toEqual([]);
  });

  it('says the reason in words', () => {
    const click: Cause = { caller: 'agent', by: 'click' };
    const blur: Cause = { caller: 'user', by: 'blur' };

    expect([
      refusalOfStep(request(), click),
      refusalOfStep(request({ userGesture: true }), blur),
      refusalOfStep(request(), blur),
    ]).toEqual([
      'The request is not open for the caller "agent".',
      'The request needs a click or a submit of the user.',
      'The request needs a click, a submit or a changed input.',
    ]);
  });
});

describe('refusalOfLoad', () => {
  const LOAD: Cause = { caller: 'user', by: 'source' };

  it('refuses each request that is not `readOnly`, also after a click', () => {
    const reason = 'A source needs a request with "readOnly: true".';

    expect(refusalOfLoad(request(), LOAD)).toBe(reason);
    expect(refusalOfLoad(request(), { caller: 'user', by: 'click' })).toBe(reason);
  });

  it('allows a request with `readOnly`', () => {
    expect(refusalOfLoad(request({ readOnly: true }), LOAD)).toBeUndefined();
  });

  it('allows the load after allowed work of an agent, also with no `agent` in `callers`', () => {
    const cause: Cause = { caller: 'agent', by: 'source' };

    expect(refusalOfLoad(request({ readOnly: true }), cause)).toBeUndefined();
    expect(refusalOfLoad(request(), cause)).toBeDefined();
  });

  it('refuses the step of an agent with no `agent` in `callers`', () => {
    const cause: Cause = { caller: 'agent', by: 'click' };

    expect(refusalOfLoad(request({ readOnly: true }), cause)).toBeDefined();
  });
});

describe('isClickOrSubmit', () => {
  it('is true for a click and a submit, also of an agent', () => {
    for (const caller of ['user', 'agent'] as const) {
      expect(EVENTS.filter((by) => isClickOrSubmit({ caller, by }))).toEqual(['click', 'submit']);
    }
  });
});

describe('isUserGesture', () => {
  it('is true for a click and a submit of the user, and for no event of an agent', () => {
    expect(EVENTS.filter((by) => isUserGesture({ caller: 'user', by }))).toEqual([
      'click',
      'submit',
    ]);
    expect(EVENTS.filter((by) => isUserGesture({ caller: 'agent', by }))).toEqual([]);
  });
});
