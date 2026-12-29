import { closestName, editDistance } from './closest-name';

describe('editDistance', () => {
  it('counts one for an added, a removed and a changed character', () => {
    expect(editDistance('title', 'title')).toBe(0);
    expect(editDistance('titel', 'title')).toBe(2);
    expect(editDistance('titl', 'title')).toBe(1);
    expect(editDistance('titlee', 'title')).toBe(1);
    expect(editDistance('tible', 'title')).toBe(1);
  });

  it('counts every character against an empty text', () => {
    expect(editDistance('', 'uid')).toBe(3);
    expect(editDistance('uid', '')).toBe(3);
    expect(editDistance('', '')).toBe(0);
  });

  it('gives the same number in both directions', () => {
    expect(editDistance('navigat', 'navigate')).toBe(1);
    expect(editDistance('navigate', 'navigat')).toBe(1);
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('sitting', 'kitten')).toBe(3);
  });

  it('gives no number above the limit', () => {
    expect(editDistance('kitten', 'sitting', 4)).toBe(3);
    expect(editDistance('kitten', 'sitting', 3)).toBe(3);
    expect(editDistance('kitten', 'sitting', 2)).toBe(2);
    expect(editDistance('', 'uid', 2)).toBe(2);
    expect(editDistance('uid', '', 2)).toBe(2);
  });

  it('stops at the first character after which the texts need more changes than the limit', () => {
    // Without the end, these two texts take 400,000,000 steps.
    const otherCharacters = 'a'.repeat(20_000);
    const start = performance.now();

    expect(editDistance(`b${otherCharacters}`, `c${otherCharacters}`, 1)).toBe(1);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('closestName', () => {
  const pageKeys = ['path', 'title', 'uses', 'draft', 'data', 'on', 'states', 'body'];

  it('gives the name that needs at most two changes', () => {
    expect(closestName('titel', pageKeys)).toBe('title');
    expect(closestName('bodi', pageKeys)).toBe('body');
    expect(closestName('stats', pageKeys)).toBe('states');
  });

  it('gives nothing when every name needs three changes or more', () => {
    expect(closestName('theme', pageKeys)).toBeUndefined();
    expect(closestName('placeholder', pageKeys)).toBeUndefined();
  });

  it('gives nothing when the changes are not fewer than the written characters', () => {
    expect(closestName('o', pageKeys)).toBeUndefined();
    expect(closestName('no', pageKeys)).toBeUndefined();
    expect(closestName('', pageKeys)).toBeUndefined();
  });

  it('gives a name of two changes for a written text of three characters', () => {
    expect(closestName('usz', ['uses'])).toBe('uses');
    expect(closestName('xyz', ['xab'])).toBe('xab');
  });

  it('counts a name that differs only in upper and lower case as the closest one', () => {
    expect(closestName('Keep', ['Keeq', 'keep'])).toBe('keep');
    expect(closestName('BODY', pageKeys)).toBe('body');
  });

  it('keeps the first name when two names need the same number of changes', () => {
    expect(closestName('uid', ['uis', 'uix'])).toBe('uis');
    expect(closestName('pat', ['path', 'pot'])).toBe('path');
  });

  it('takes a later name only when it needs fewer changes', () => {
    expect(closestName('patch', ['parch1', 'path'])).toBe('path');
  });

  it('gives nothing for an empty list of names', () => {
    expect(closestName('title', [])).toBeUndefined();
  });

  it('rejects a name whose length differs by three or more without a full comparison', () => {
    // A full comparison costs the length of the text times the length of each name. The
    // difference of two lengths is a lower limit of the changes, so it rejects these names.
    const longText = 'a'.repeat(4_000_000);
    const names = [...pageKeys, 'kind', 'type', 'uid', 'size', 'include', 'exclude', 'props'];
    const start = performance.now();

    expect(closestName(longText, names)).toBeUndefined();
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('gives nothing for a text that a message quotes only in part', () => {
    const name = 'a'.repeat(40);

    expect(closestName(`${'a'.repeat(39)}b`, [name])).toBe(name);
    expect(closestName(`${'a'.repeat(40)}b`, [name])).toBeUndefined();
    expect(closestName('A'.repeat(41), ['a'.repeat(41)])).toBeUndefined();
  });

  it('does not compare two long texts with about the same length', () => {
    // A full comparison of these two texts takes 400,000,000 steps.
    const start = performance.now();

    expect(closestName('a'.repeat(20_000), ['b'.repeat(20_000)])).toBeUndefined();
    expect(performance.now() - start).toBeLessThan(500);
  });

  it('gives a name with a length that differs by one or two characters', () => {
    expect(closestName('pat', ['paths'])).toBe('paths');
    expect(closestName('paths', ['pat'])).toBe('pat');
    expect(closestName('pa', ['paths'])).toBeUndefined();
  });
});
