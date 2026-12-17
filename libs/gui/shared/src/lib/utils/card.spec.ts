import { afterEach, describe, expect, it, vi } from 'vitest';
import { enableDevMode } from '@golemui/core';
import {
  cardClasses,
  cardHeadingTag,
  cardProblemMessage,
  cardRegions,
  warnCardProblems,
} from './card';

describe('card helpers', () => {
  afterEach(() => vi.restoreAllMocks());

  const definition = [{ uid: 'photo' }, { uid: 'text' }, { uid: 'actions' }];
  const props = { media: 'photo', body: 'text', footer: 'actions' };

  it('puts each child in the region that names it, whatever their order', () => {
    const photo = { uid: 'photo' };
    const text = { uid: 'text' };
    const actions = { uid: 'actions' };
    expect(cardRegions('plan', props, definition, [actions, text, photo])).toEqual({
      media: photo,
      body: text,
      footer: actions,
      problems: [],
    });
  });

  it('leaves out a region whose child a state hides, with no problem', () => {
    const text = { uid: 'text' };
    expect(cardRegions('plan', props, definition, [text])).toEqual({ body: text, problems: [] });
  });

  it('leaves out a region the props do not set', () => {
    const text = { uid: 'text' };
    expect(cardRegions('plan', { body: 'text' }, [{ uid: 'text' }], [text])).toEqual({
      body: text,
      problems: [],
    });
  });

  it('finds the children of a card in a repeater row by their row suffix', () => {
    const photo = { uid: 'photo[2]' };
    const text = { uid: 'text[2]' };
    const actions = { uid: 'actions[2]' };
    expect(cardRegions('plan[2]', props, definition, [photo, text, actions])).toEqual({
      media: photo,
      body: text,
      footer: actions,
      problems: [],
    });
  });

  it('takes the children of a repeater row as defined, with their suffix or without', () => {
    const text = { uid: 'text[0]' };
    const rows = [{ uid: 'text[0]' }];
    expect(cardRegions('plan[0]', { body: 'text' }, rows, [text])).toEqual({
      body: text,
      problems: [],
    });
  });

  it('reports a region that names no child of the card, and leaves it out', () => {
    const text = { uid: 'text' };
    expect(cardRegions('plan', { body: 'text', footer: 'buy' }, [{ uid: 'text' }], [text])).toEqual(
      {
        body: text,
        problems: [{ problem: 'unknownChild', region: 'footer', uid: 'buy' }],
      },
    );
  });

  it('reports a child two regions name, and renders it in the first one only', () => {
    const text = { uid: 'text' };
    expect(
      cardRegions('plan', { body: 'text', footer: 'text' }, [{ uid: 'text' }], [text]),
    ).toEqual({
      body: text,
      problems: [{ problem: 'sharedChild', regions: ['body', 'footer'], uid: 'text' }],
    });
  });

  it('reports a child no region names, and does not render it', () => {
    const text = { uid: 'text' };
    const extra = { uid: 'extra' };
    expect(
      cardRegions('plan', { body: 'text' }, [{ uid: 'text' }, { uid: 'extra' }], [text, extra]),
    ).toEqual({ body: text, problems: [{ problem: 'unplacedChild', uid: 'extra' }] });
  });

  it('ignores a region prop that is not a uid', () => {
    const text = { uid: 'text' };
    expect(
      cardRegions('plan', { body: 'text', media: '', footer: 3 }, [{ uid: 'text' }], [text]),
    ).toEqual({ body: text, problems: [] });
  });

  it('words each problem with the card, the child and the region', () => {
    expect(
      cardProblemMessage('plan', { problem: 'unknownChild', region: 'footer', uid: 'buy' }),
    ).toBe(
      'The card "plan" names "buy" in `footer`, but has no child with that uid, so it renders no footer.',
    );
    expect(
      cardProblemMessage('plan', { problem: 'sharedChild', regions: ['body', 'footer'], uid: 'x' }),
    ).toBe(
      'The card "plan" names "x" in `body` and `footer`. A child goes in one region, so it renders in `body` only.',
    );
    expect(cardProblemMessage('plan', { problem: 'unplacedChild', uid: 'x' })).toBe(
      'The card "plan" has a child "x" that no region names, so it does not render. Name it in `media`, `body` or `footer`.',
    );
  });

  it('warns once per problem in dev mode, for every row of a repeater', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const problems = [{ problem: 'unplacedChild', uid: 'extra' }] as const;

    warnCardProblems('offer', problems);
    expect(warn).not.toHaveBeenCalled();

    enableDevMode();
    warnCardProblems('offer[0]', problems);
    warnCardProblems('offer[1]', problems);
    warnCardProblems('offer', problems);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      '[GolemUI] The card "offer" has a child "extra" that no region names, so it does not render. Name it in `media`, `body` or `footer`.',
    );
  });

  it('gives the root the classes of its variant, outlined by default', () => {
    expect(cardClasses(undefined)).toBe('gui-card gui-card--outlined');
    expect(cardClasses('elevated')).toBe('gui-card gui-card--elevated');
    expect(cardClasses('filled')).toBe('gui-card gui-card--filled');
    expect(cardClasses('shiny')).toBe('gui-card gui-card--outlined');
  });

  it('renders the title as an h3 unless the level says otherwise', () => {
    expect(cardHeadingTag(undefined)).toBe('h3');
    expect(['h2', 'h4', 'h5', 'h6'].map(cardHeadingTag)).toEqual(['h2', 'h4', 'h5', 'h6']);
    expect(cardHeadingTag('h1')).toBe('h3');
  });
});
