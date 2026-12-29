import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppMessage } from '../runtime/app-runtime-view';
import { handWrittenRuntime } from './hand-written-view.spec.utils';
import { followMessages } from './messages';

const message = (id: string): AppMessage => ({ id, level: 'info', text: `Text ${id}` });

describe('followMessages', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  type Show = Parameters<typeof followMessages>[1];

  function followedMessages(
    first: readonly AppMessage[] = [],
    runtime = handWrittenRuntime({ messages: first }),
  ) {
    const show = vi.fn<Show>((_message, take) => take());
    const part = followMessages(runtime.view, show);
    runtime.view.subscribe(() => part.update());
    part.update();
    const shownIds = () => show.mock.calls.map(([{ id }]) => id);
    return { runtime, show, shownIds, part };
  }

  it('shows the messages that wait already and each later one, the oldest first', () => {
    const { runtime, show, shownIds } = followedMessages([message('1'), message('2')]);
    expect(shownIds()).toEqual(['1', '2']);
    expect(show.mock.calls[0][0]).toEqual({ id: '1', level: 'info', text: 'Text 1' });

    runtime.change({ messages: [message('3')] });

    expect(shownIds()).toEqual(['1', '2', '3']);
  });

  it('says that it took the messages, and does not call the runtime with no message', () => {
    const { runtime } = followedMessages([message('1'), message('2')]);
    runtime.change({ documentTitle: 'Orders' });

    expect(runtime.calls).toEqual(['subscribe', 'taken 1', 'taken 2']);
    expect(runtime.view.messages()).toEqual([]);
  });

  it('shows a message one time while the runtime still has it', () => {
    const { runtime, shownIds } = followedMessages();
    // The runtime is at work, so it does the call later.
    const taken = vi.spyOn(runtime.view, 'messagesTaken').mockImplementation(() => undefined);

    runtime.change({ messages: [message('1')] });
    runtime.change({ messages: [message('1'), message('2')] });

    expect(shownIds()).toEqual(['1', '2']);
    expect(taken.mock.calls).toEqual([[['1']], [['2']]]);
  });

  it('leaves a message in the runtime until its code is there, and asks one time', () => {
    const { runtime, show, shownIds } = followedMessages();
    show.mockImplementation(() => undefined);

    runtime.change({ messages: [message('1')] });
    runtime.change({ documentTitle: 'Orders' });

    expect(shownIds()).toEqual(['1']);
    expect(runtime.view.messages()).toEqual([message('1')]);
    const take = show.mock.calls[0][1];
    expect(take()).toBe(true);
    expect(runtime.view.messages()).toEqual([]);
    // Another component of the runtime took it, or this one did.
    expect(take()).toBe(false);
  });

  it('gives a message that comes during the end to the next component and not to this one', () => {
    const old = followedMessages();
    old.show.mockImplementation(() => undefined);
    old.runtime.change({ messages: [message('1')] });
    const takeOfOld = old.show.mock.calls[0][1];

    old.part.end();
    expect(takeOfOld()).toBe(false);
    const next = followedMessages([], old.runtime);

    expect(next.shownIds()).toEqual(['1']);
    expect(old.runtime.view.messages()).toEqual([]);
  });

  it('shows the next message after one that cannot be shown', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { runtime, show, shownIds } = followedMessages();
    const error = new Error('No toaster');
    show.mockImplementationOnce(() => {
      throw error;
    });

    runtime.change({ messages: [message('1'), message('2')] });

    expect(shownIds()).toEqual(['1', '2']);
    expect(consoleError).toHaveBeenCalledWith(error);
  });
});
