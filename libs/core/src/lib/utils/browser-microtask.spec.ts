import { afterEach, describe, expect, it, vi } from 'vitest';
import { queueBrowserMicrotask } from './browser-microtask';

describe('queueBrowserMicrotask', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('runs the function after the script', async () => {
    const calls: string[] = [];

    queueBrowserMicrotask(() => calls.push('microtask'));
    calls.push('script');
    await Promise.resolve();

    expect(calls).toEqual(['script', 'microtask']);
  });

  it('uses the function of the browser that zone.js kept, and not the one of zone.js', () => {
    const ofBrowser = vi.fn();
    const ofZone = vi.fn();
    const callback = () => undefined;
    vi.stubGlobal('Zone', { __symbol__: (name: string) => `__zone_symbol__${name}` });
    vi.stubGlobal('__zone_symbol__queueMicrotask', ofBrowser);
    vi.stubGlobal('queueMicrotask', ofZone);

    queueBrowserMicrotask(callback);

    expect(ofBrowser).toHaveBeenCalledExactlyOnceWith(callback);
    expect(ofZone).not.toHaveBeenCalled();
  });

  it('uses the global function with a zone.js that does not replace it', () => {
    const ofBrowser = vi.fn();
    vi.stubGlobal('Zone', { __symbol__: (name: string) => `__zone_symbol__${name}` });
    vi.stubGlobal('queueMicrotask', ofBrowser);

    queueBrowserMicrotask(() => undefined);

    expect(ofBrowser).toHaveBeenCalledOnce();
  });
});
