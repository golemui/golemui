import { describe, expect, it } from 'vitest';
import { isRead, keysReadIn } from './keys-read.js';

describe('the keys of a name that a value reads', () => {
  it.each<[unknown, string[]]>([
    ['{{ $app.filter }}', ['filter']],
    ["{{ $app['filter'] }} and {{ $app.region.name }}", ['filter', 'region']],
    [{ when: '$app.open === true', list: ['{{ $app.tip }}'] }, ['open', 'tip']],
    ['The text $app.filter is no expression.', []],
    ['{{ $form.app.filter }}', []],
    ['{{ $form.city + $app.filter }}', ['filter']],
    ['{{ $app[0] }}', ['0']],
    [undefined, []],
    [7, []],
  ])('are found in %j', (value, keys) => {
    const read = keysReadIn(value, '$app');

    expect(read === 'every' ? read : [...read].sort()).toEqual(keys);
  });

  // Nobody can say what the last one reads.
  it.each(['{{ $app[$form.key] }}', '{{ $app }}', '{{ $fn.show($app) }}', '{{ $app.filter + }}'])(
    'are all keys for %s',
    (value) => {
      expect(keysReadIn(value, '$app')).toBe('every');
    },
  );

  it('says if a value reads the name', () => {
    expect(isRead(keysReadIn('{{ $event }}', '$event'))).toBe(true);
    expect(isRead(keysReadIn('{{ $event.data }}', '$event'))).toBe(true);
    expect(isRead(keysReadIn('{{ $form.data }}', '$event'))).toBe(false);
  });
});
