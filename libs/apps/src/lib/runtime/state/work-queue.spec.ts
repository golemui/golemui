import { describe, expect, it, vi } from 'vitest';
import { MOST_ROUNDS } from '../runtime-limits.js';
import { createWorkQueue } from './work-queue.js';

/** A queue that writes down what it does. */
function queueWithLog(afterTask: () => void = () => undefined) {
  const log: string[] = [];
  const onTooMuchWork = vi.fn((): void => {
    log.push('too much work');
  });
  const queue = createWorkQueue({
    afterTask() {
      log.push('after');
      afterTask();
    },
    onTooMuchWork,
  });
  return { queue, log, onTooMuchWork };
}

describe('the work queue', () => {
  it('does the following work after each task, before the call returns', () => {
    const { queue, log } = queueWithLog();

    queue.run(() => log.push('first'));
    queue.run(() => log.push('second'));

    expect(log).toEqual(['first', 'after', 'second', 'after']);
  });

  it('does a call inside a task after the work of that task, and keeps the order of the calls', () => {
    const { queue, log } = queueWithLog();

    queue.run(() => {
      queue.run(() => {
        log.push('second');
        queue.run(() => log.push('fourth'));
      });
      queue.run(() => log.push('third'));
      log.push('first');
    });

    expect(log).toEqual(['first', 'after', 'second', 'after', 'third', 'after', 'fourth', 'after']);
  });

  it('does the following work one time more for changes during the work', () => {
    let rounds = 0;
    const { queue, log } = queueWithLog(() => {
      rounds += 1;
      if (rounds === 1) {
        queue.changed();
        queue.changed();
      }
    });

    queue.changed();

    expect(log).toEqual(['after', 'after']);
  });

  it('works again after a task that throws', () => {
    const { queue, log } = queueWithLog();

    expect(() =>
      queue.run(() => {
        throw new Error('wrong');
      }),
    ).toThrow('wrong');
    queue.run(() => log.push('next'));

    expect(log).toEqual(['next', 'after']);
  });

  it('stops a task that adds itself each time, drops what is left and works again', () => {
    const { queue, onTooMuchWork } = queueWithLog();
    const dropped = vi.fn();
    let calls = 0;
    const again = () => {
      calls += 1;
      queue.run(again);
      queue.run(dropped);
    };

    queue.run(again);

    // Only a call of `again` causes more work.
    expect(calls).toBe(MOST_ROUNDS);
    expect(dropped.mock.calls.length).toBeLessThan(MOST_ROUNDS);
    expect(onTooMuchWork).toHaveBeenCalledTimes(1);
    const next = vi.fn();
    queue.run(next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(onTooMuchWork).toHaveBeenCalledTimes(1);
  });

  it('does all of the many calls inside one task', () => {
    const { queue, log, onTooMuchWork } = queueWithLog();
    const calls = Array.from({ length: 2 * MOST_ROUNDS }, (_, index) => String(index));

    queue.run(() => calls.forEach((call) => queue.run(() => log.push(call))));

    expect(log.filter((entry) => entry !== 'after')).toEqual(calls);
    expect(onTooMuchWork).not.toHaveBeenCalled();
  });

  it('does the calls that answer too much work one time, and drops what they cause', () => {
    const { queue, log, onTooMuchWork } = queueWithLog(() => {
      queue.run(() => log.push('no end'));
    });
    onTooMuchWork.mockImplementation(() => {
      queue.run(() => log.push('answer 1'));
      queue.run(() => log.push('answer 2'));
      log.length = 0;
    });

    queue.run(() => undefined);

    expect(onTooMuchWork).toHaveBeenCalledTimes(1);
    expect(log).toEqual(['answer 1', 'answer 2', 'after']);
  });

  it('stops changes with no end', () => {
    const { queue, log, onTooMuchWork } = queueWithLog(() => queue.changed());

    queue.changed();

    expect(onTooMuchWork).toHaveBeenCalledTimes(1);
    expect(log.filter((entry) => entry === 'after')).toHaveLength(MOST_ROUNDS);
  });

  it('does nothing after it is closed, also with the calls that wait', () => {
    const { queue, log } = queueWithLog();

    queue.run(() => {
      queue.run(() => log.push('waiting'));
      queue.close();
    });
    expect(log).toEqual(['after']);
    log.length = 0;
    queue.run(() => log.push('late'));
    queue.changed();

    expect(log).toEqual([]);
  });
});
