// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { handWrittenRuntime, type HandWrittenRuntime } from './hand-written-view.spec.utils';
import { followLinks } from './links';
import type { RootPart } from './root-part';

const ADDRESS = '/customers/42';

describe('followLinks', () => {
  let root: HTMLElement;
  let runtime: HandWrittenRuntime;
  let part: RootPart;

  /** Clicks as a user does it, and says if the browser would follow the link. */
  function click(selector: string, options: MouseEventInit = {}): boolean {
    let isLeftToBrowser = true;
    const stopBrowser = (event: Event) => {
      isLeftToBrowser = !event.defaultPrevented;
      // jsdom cannot open another page.
      event.preventDefault();
    };
    document.addEventListener('click', stopBrowser, { once: true });
    root
      .querySelector(selector)
      ?.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, ...options }),
      );
    return isLeftToBrowser;
  }

  const draw = (html: string) => {
    root.innerHTML = html;
  };

  beforeEach(() => {
    root = document.createElement('div');
    document.body.append(root);
    runtime = handWrittenRuntime({ addresses: [ADDRESS] });
    part = followLinks(root, runtime.view);
  });

  afterEach(() => {
    part.end();
    root.remove();
  });

  it('gives a click on a link to the runtime and stops the browser', () => {
    draw(`<a href="${ADDRESS}">Ada</a>`);

    expect(click('a')).toBe(false);
    expect(runtime.calls).toEqual([`open ${ADDRESS}`]);
  });

  it('gives the text of the attribute and not the complete address', () => {
    draw('<a href="orders?tab=1#top">Orders</a>');

    click('a');

    expect(runtime.calls).toEqual(['open orders?tab=1#top']);
  });

  it('leaves the click to the browser when the address is no page of the app', () => {
    draw('<a href="https://example.com">Example</a>');

    expect(click('a')).toBe(true);
    expect(runtime.calls).toEqual(['open https://example.com']);
  });

  it('finds the link of a click on an element inside it', () => {
    draw(`<a href="${ADDRESS}"><b><i>Ada</i></b></a>`);

    expect(click('i')).toBe(false);
  });

  it('finds a link of an SVG, also with the older attribute', () => {
    draw(
      `<svg><a href="${ADDRESS}"><text>1</text></a>` +
        `<a xlink:href="${ADDRESS}"><circle /></a><a><path /></a></svg>`,
    );

    expect(click('text')).toBe(false);
    expect(click('circle')).toBe(false);
    expect(click('path')).toBe(true);
    expect(runtime.calls).toEqual([`open ${ADDRESS}`, `open ${ADDRESS}`]);
  });

  it('finds a link inside the shadow root of an own widget', () => {
    draw('<div class="widget"></div>');
    const shadow = root.querySelector('.widget')?.attachShadow({ mode: 'open' });
    const link = document.createElement('a');
    link.setAttribute('href', ADDRESS);
    shadow?.append(link);
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true });

    link.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
  });

  it.each([
    ['the key Ctrl', { ctrlKey: true }],
    ['the key Command', { metaKey: true }],
    ['the key Shift', { shiftKey: true }],
    ['the key Alt', { altKey: true }],
    ['the middle button', { button: 1 }],
  ])('leaves a click with %s to the browser', (_name, options) => {
    draw(`<a href="${ADDRESS}">Ada</a>`);

    expect(click('a', options)).toBe(true);
    expect(runtime.calls).toEqual([]);
  });

  it.each(['target="_blank"', 'target="details"', 'download', 'download="ada.pdf"'])(
    'leaves a link with %s to the browser',
    (attribute) => {
      draw(`<a href="${ADDRESS}" ${attribute}>Ada</a>`);

      expect(click('a')).toBe(true);
      expect(runtime.calls).toEqual([]);
    },
  );

  it.each(['target="_self"', 'target="_SELF"', 'target=""'])(
    'opens a link with %s in the app',
    (attribute) => {
      draw(`<a href="${ADDRESS}" ${attribute}>Ada</a>`);

      expect(click('a')).toBe(false);
    },
  );

  it('does nothing when a widget stopped the browser before', () => {
    draw(`<a href="${ADDRESS}">Ada</a>`);
    root.querySelector('a')?.addEventListener('click', (event) => event.preventDefault());

    click('a');

    expect(runtime.calls).toEqual([]);
  });

  it('ignores a click beside a link and a link with no address', () => {
    draw('<p>Text</p><a>No address</a>');

    expect(click('p')).toBe(true);
    expect(click('a')).toBe(true);
    expect(runtime.calls).toEqual([]);
  });

  it('ignores a link around the component', () => {
    const outside = document.createElement('a');
    outside.setAttribute('href', ADDRESS);
    root.replaceWith(outside);
    outside.append(root);
    draw('<p>Text</p>');

    expect(click('p')).toBe(true);
    expect(runtime.calls).toEqual([]);
    outside.remove();
  });

  it('does nothing after the end', () => {
    draw(`<a href="${ADDRESS}">Ada</a>`);
    part.end();

    expect(click('a')).toBe(true);
    expect(runtime.calls).toEqual([]);
  });
});
