import { describe, expect, it } from 'vitest';
import { parseArgs } from './parse-args';

describe('parseArgs', () => {
  it('reads the command and both flag spellings', () => {
    const { command, flags } = parseArgs(['init', '--name', 'kendo', '--id-base=https://x.dev/s/']);
    expect(command).toBe('init');
    expect(flags).toEqual({ name: 'kendo', 'id-base': 'https://x.dev/s/' });
  });

  it('collects the bare arguments after the command as positionals', () => {
    const { command, positionals, flags } = parseArgs(['convert', 'a.json', '--out', 'b.json']);
    expect(command).toBe('convert');
    expect(positionals).toEqual(['a.json']);
    expect(flags).toEqual({ out: 'b.json' });
  });

  it('gives a flag without a value `true`, also before a flag with a value', () => {
    const { flags } = parseArgs(['init', '--force', '--dir', 'schemas']);
    expect(flags).toEqual({ force: true, dir: 'schemas' });
  });

  it('does not read the argument after --force as its value', () => {
    const { positionals, flags } = parseArgs(['convert', '--force', 'a.json']);
    expect(positionals).toEqual(['a.json']);
    expect(flags).toEqual({ force: true });
  });

  it('reads the flags before the command', () => {
    const { command, positionals, flags } = parseArgs(['--out', 'b.json', 'convert', 'a.json']);
    expect(command).toBe('convert');
    expect(positionals).toEqual(['a.json']);
    expect(flags).toEqual({ out: 'b.json' });
  });

  it('has no command when no bare argument is given', () => {
    expect(parseArgs([]).command).toBeUndefined();
    expect(parseArgs(['--name', 'kendo']).command).toBeUndefined();
  });

  it('gives an unknown command with no check of its flags', () => {
    expect(parseArgs(['bootstrap', '--fast'])).toEqual({
      command: 'bootstrap',
      positionals: [],
      flags: {},
    });
    expect(parseArgs(['toString']).command).toBe('toString');
  });

  it('uses the last value of a flag that is given two times', () => {
    expect(parseArgs(['generate', '--dir', 'a', '--dir', 'b']).flags).toEqual({ dir: 'b' });
  });

  it('reads the arguments after -- as bare arguments', () => {
    const { positionals, flags } = parseArgs(['convert', '--force', '--', '--a.json']);
    expect(positionals).toEqual(['--a.json']);
    expect(flags).toEqual({ force: true });
  });

  it('accepts a value that starts with a hyphen after an equals sign', () => {
    expect(parseArgs(['convert', 'a.json', '--out=-b.json']).flags).toEqual({ out: '-b.json' });
  });

  it('accepts the empty JSON pointer, which selects the whole document', () => {
    expect(parseArgs(['convert', 'a.json', '--pointer=']).flags).toEqual({ pointer: '' });
    expect(parseArgs(['convert', 'a.json', '--pointer', '']).flags).toEqual({ pointer: '' });
  });

  it.each([['--help'], ['-h']])('asks for the help with %s at any place', (flag) => {
    expect(parseArgs([flag])).toEqual({
      command: undefined,
      positionals: [],
      flags: { help: true },
    });
    expect(parseArgs([flag, 'convert', 'a.json']).flags).toEqual({ help: true });
    expect(parseArgs(['convert', 'a.json', '--out', flag]).flags).toEqual({ help: true });
    expect(parseArgs(['convert', '--output', 'b.json', flag]).flags).toEqual({ help: true });
  });

  it.each([['--help=true'], ['-h=1'], ['-hf'], ['-help']])('asks for the help with %s', (flag) => {
    expect(parseArgs(['convert', 'a.json', flag])).toEqual({
      command: undefined,
      positionals: [],
      flags: { help: true },
    });
  });

  it.each([
    [['convert', 'a.json', '--output', 'b.json'], 'Unknown flag --output'],
    [['convert', 'a.json', '--output=b.json'], 'Unknown flag --output.'],
    [['convert', 'a.json', '-o', 'b.json'], 'Unknown flag -o'],
    [['convert', '-schema', 'a.json'], 'Unknown flag -s'],
    [['convert', 'a.json', '--OUT', 'b.json'], 'Unknown flag --OUT'],
    [['convert', 'a.json', '--no-force'], 'Unknown flag --no-force'],
    [['convert', 'a.json', '--toString'], 'Unknown flag --toString'],
    [['convert', 'a.json', '--dir', 'b'], 'Unknown flag --dir'],
    [['generate', '--force'], 'Unknown flag --force'],
    [['init', '--out', 'b.json'], 'Unknown flag --out'],
  ])('rejects a flag that the command does not have: %j', (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(message);
  });

  it('lists the flags of the command after an unknown flag', () => {
    expect(() => parseArgs(['init', '--out', 'b.json'])).toThrow(
      'Unknown flag --out. The flags of `init` are --name, --id-base, --dir, --force. See --help.',
    );
  });

  it.each([
    [['convert', 'a.json', '--out'], '--out needs a value'],
    [['convert', 'a.json', '--out', '--force'], '--out needs a value'],
    [['convert', 'a.json', '--out', '-b.json'], '--out needs a value'],
    [['convert', 'a.json', '--out='], '--out needs a value'],
    [['convert', 'a.json', '--out', ''], '--out needs a value'],
    [['convert', 'a.json', '--preset'], '--preset needs a value'],
    [['convert', 'a.json', '--config='], '--config needs a value'],
    [['convert', 'a.json', '--pointer'], '--pointer needs a value'],
    [['convert', 'a.json', '--fail-on'], '--fail-on needs a value'],
    [['init', '--name'], '--name needs a value'],
    [['init', '--id-base', '--name', 'kendo'], '--id-base needs a value'],
    [['generate', '--dir'], '--dir needs a value'],
  ])('rejects a flag whose value is missing: %j', (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(message);
  });

  it.each([[['--force=true']], [['--force=false']], [['--force=']]])(
    'rejects a value for a flag that takes none: %j',
    (flags) => {
      expect(() => parseArgs(['convert', 'a.json', ...flags])).toThrow('--force takes no value');
    },
  );

  it.each([
    [['convert', 'a.json', 'b.json'], 'Unexpected argument "b.json"'],
    [['init', 'kendo'], 'Unexpected argument "kendo"'],
    [['generate', 'schemas'], 'Unexpected argument "schemas"'],
    [['init', '--force', 'yes'], 'Unexpected argument "yes"'],
  ])('rejects a bare argument that the command does not read: %j', (argv, message) => {
    expect(() => parseArgs(argv)).toThrow(message);
  });

  it('rejects an empty bare argument, e.g. from a shell variable that is not set', () => {
    expect(() => parseArgs(['convert', '', '--config', 'c.json'])).toThrow(
      'An argument of `convert` is empty. See --help.',
    );
  });

  it('reports an unknown flag before the bare argument that follows it', () => {
    expect(() => parseArgs(['generate', '--output', 'schemas'])).toThrow('Unknown flag --output');
  });
});
