import { childPointer } from './json-pointer';

describe('childPointer', () => {
  it('adds a key or an index to the pointer of the parent', () => {
    expect(childPointer('', 'pages')).toBe('/pages');
    expect(childPointer('/pages/home/body', 3)).toBe('/pages/home/body/3');
  });

  it('keeps a key with a dot as one segment', () => {
    expect(childPointer('/pages/home/body/0', 'label.business')).toBe(
      '/pages/home/body/0/label.business',
    );
  });

  it('escapes `~` first and then `/`, as RFC 6901 says', () => {
    expect(childPointer('/pages', 'a/b~c')).toBe('/pages/a~1b~0c');
    expect(childPointer('', '~1')).toBe('/~01');
    expect(childPointer('', '//~~')).toBe('/~1~1~0~0');
  });

  it('accepts an empty key', () => {
    expect(childPointer('/app', '')).toBe('/app/');
  });
});
