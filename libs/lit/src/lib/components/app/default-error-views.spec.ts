// @vitest-environment jsdom
import { render } from 'lit';
import { describe, expect, it } from 'vitest';
import { defaultErrorView, defaultWidgetErrorView } from './default-error-views';

function rootOf(view: unknown): HTMLElement {
  const host = document.createElement('div');
  render(view, host);
  return host.firstElementChild as HTMLElement;
}

const views = [
  {
    name: 'a page',
    view: (text: string, detail?: string) => defaultErrorView({ text, detail, page: 'hidden' }),
    className: 'gui-app-error',
    role: 'alert',
  },
  {
    name: 'a widget',
    view: (text: string, detail?: string) => defaultWidgetErrorView({ text, detail }),
    className: 'gui-app-widget-error',
    role: null,
  },
];

describe('the direction of the default error view of a page', () => {
  it.each([
    { lang: 'ar', dir: 'rtl' },
    { lang: 'es', dir: 'ltr' },
    { lang: undefined, dir: null },
  ])('is $dir for the language $lang', ({ lang, dir }) => {
    const root = rootOf(defaultErrorView({ text: 'Offline', page: 'inert' }, lang));

    expect(root.getAttribute('dir')).toBe(dir);
  });
});

describe.each(views)('the default error view of $name', ({ view, className, role }) => {
  it('has its class and role, the text and the detail', () => {
    const root = rootOf(view('Offline', '[30] No code'));

    expect(root.className).toBe(className);
    expect(root.getAttribute('role')).toBe(role);
    expect(root.querySelector('p')?.textContent).toBe('Offline');
    expect(root.querySelector('pre')?.textContent).toBe('[30] No code');
  });

  it('has no element for a missing detail', () => {
    expect(rootOf(view('Offline')).querySelector('pre')).toBeNull();
  });

  it('shows HTML as text', () => {
    const text = '<img src=x onerror="alert(1)">';
    const root = rootOf(view(text, text));

    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('p')?.textContent).toBe(text);
    expect(root.querySelector('pre')?.textContent).toBe(text);
  });
});
