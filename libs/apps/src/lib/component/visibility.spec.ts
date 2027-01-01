// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followVisibility, isHidden } from './visibility';

const panel = document.createElement('div');
const root = document.createElement('div');
panel.append(root);

/** The elements that nobody sees. jsdom has no layout, so it has no `checkVisibility`. */
const hiddenElements = new Set<Element>();

beforeEach(() => {
  document.body.append(panel);
  root.style.display = '';
  hiddenElements.clear();
  Element.prototype.checkVisibility = function () {
    return !hiddenElements.has(this);
  };
});

afterEach(() => {
  panel.remove();
  vi.unstubAllGlobals();
  delete (Element.prototype as Partial<Element>).checkVisibility;
});

describe('isHidden', () => {
  it('asks the browser about the root', () => {
    expect(isHidden(root)).toBe(false);

    hiddenElements.add(root);
    expect(isHidden(root)).toBe(true);
  });

  it('asks about the next parent with a box when the root has `display: contents`', () => {
    root.style.display = 'contents';
    // The browser says this about each element with no box.
    hiddenElements.add(root);
    expect(isHidden(root)).toBe(false);

    hiddenElements.add(panel);
    expect(isHidden(root)).toBe(true);
  });

  it('is `false` in an older browser that does not know the method', () => {
    delete (Element.prototype as Partial<Element>).checkVisibility;

    expect(isHidden(root)).toBe(false);
  });
});

describe('followVisibility', () => {
  it('gives the state after each change of the size, until its end', () => {
    const observed = new Map<Element, () => void>();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly onResize: () => void) {}
        observe = (element: Element) => observed.set(element, this.onResize);
        disconnect = () => observed.clear();
      },
    );
    const listener = vi.fn();
    root.style.display = 'contents';
    const end = followVisibility(root, listener);
    expect([...observed.keys()]).toEqual([panel]);

    hiddenElements.add(panel);
    observed.get(panel)?.();
    hiddenElements.clear();
    observed.get(panel)?.();
    expect(listener.mock.calls).toEqual([[true], [false]]);

    end();
    expect(observed.size).toBe(0);
  });

  it('observes the outermost element while the root is out of the document', () => {
    const observe = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      vi.fn(function () {
        return { observe, disconnect: () => undefined };
      }),
    );
    panel.remove();

    followVisibility(root, vi.fn())();

    expect(observe.mock.calls).toEqual([[panel]]);
  });

  it('does nothing in a browser with no ResizeObserver', () => {
    vi.stubGlobal('ResizeObserver', undefined);

    expect(() => followVisibility(root, vi.fn())()).not.toThrow();
  });
});
