/**
 * Reads the arguments of the `golemui-schemas` command. A flag that a command does not have, a
 * missing value and a bare argument too many are errors: the command must not run without a
 * setting that the user wrote.
 */
import { parseArgs as splitArgs } from 'node:util';

const FLAG_TYPES = {
  help: { type: 'boolean', short: 'h' },
  name: { type: 'string' },
  'id-base': { type: 'string' },
  dir: { type: 'string' },
  force: { type: 'boolean' },
  preset: { type: 'string' },
  out: { type: 'string' },
  config: { type: 'string' },
  pointer: { type: 'string' },
  'fail-on': { type: 'string' },
} as const;

type FlagName = keyof typeof FLAG_TYPES;

/** The flags of one invocation. A flag that is not given has no key. */
export type Flags = {
  readonly [Name in FlagName]?: (typeof FLAG_TYPES)[Name]['type'] extends 'boolean' ? true : string;
};

/** The flags of each command, and how many bare arguments follow its name. */
const COMMANDS: ReadonlyMap<string, { flags: readonly FlagName[]; positionals: number }> = new Map([
  ['init', { flags: ['name', 'id-base', 'dir', 'force'], positionals: 0 }],
  ['generate', { flags: ['dir'], positionals: 0 }],
  [
    'convert',
    { flags: ['preset', 'out', 'force', 'config', 'pointer', 'fail-on'], positionals: 1 },
  ],
]);

/** The arguments of one invocation, see {@link parseArgs}. */
export interface ParsedArgs {
  /** The first bare argument. Undefined when there is none, or when the help is asked for. */
  readonly command: string | undefined;
  /** The bare arguments after the command, e.g. the schema file of `convert`. */
  readonly positionals: readonly string[];
  readonly flags: Flags;
}

/**
 * Splits argv into a command, positionals and flags. A value follows its flag (`--out form.json`)
 * or an equals sign (`--out=form.json`). With `--help` or `-h` at any place, the other arguments
 * are not read.
 *
 * @param argv - The arguments after the command name, i.e. `process.argv.slice(2)`.
 * @returns The arguments. For a command that does not exist, only its name.
 * @throws An `Error` that names the flag or the argument that is wrong.
 *
 * @example
 * parseArgs(['convert', '--force', 'signup.schema.json', '--out=signup.form.json']);
 * // {
 * //   command: 'convert',
 * //   positionals: ['signup.schema.json'],
 * //   flags: { force: true, out: 'signup.form.json' },
 * // }
 */
export function parseArgs(argv: readonly string[]): ParsedArgs {
  if (argv.includes('--help') || argv.includes('-h')) {
    return { command: undefined, positionals: [], flags: { help: true } };
  }
  // Not `strict`: the messages of Node do not name the command and its flags.
  const { tokens } = splitArgs({
    args: [...argv],
    options: FLAG_TYPES,
    strict: false,
    tokens: true,
  });
  // `--help=true` and `-hf` ask for the help too. `-schema` does not: Node reads each of its
  // letters as a flag, and the `h` is not the first one.
  const asksForHelp = tokens.some(
    (token) =>
      token.kind === 'option' &&
      token.name === 'help' &&
      (token.rawName === '--help' || argv[token.index].startsWith('-h')),
  );
  if (asksForHelp) {
    return { command: undefined, positionals: [], flags: { help: true } };
  }
  const [command, ...positionals] = tokens.flatMap((token) =>
    token.kind === 'positional' ? [token.value] : [],
  );
  const accepted = command === undefined ? undefined : COMMANDS.get(command);
  if (accepted === undefined) {
    return { command, positionals: [], flags: {} };
  }

  const flags: Record<string, string | true> = {};
  for (const token of tokens) {
    if (token.kind !== 'option') {
      continue;
    }
    const name = accepted.flags.find((flag) => flag === token.name);
    if (name === undefined) {
      const known = accepted.flags.map((flag) => `--${flag}`).join(', ');
      throw new Error(
        `Unknown flag ${token.rawName}. The flags of \`${command}\` are ${known}. See --help.`,
      );
    }
    if (FLAG_TYPES[name].type === 'boolean') {
      if (token.value !== undefined) {
        throw new Error(`--${name} takes no value. See --help.`);
      }
      flags[name] = true;
      continue;
    }
    // `--out --force`: the next flag is not the value of `--out`.
    const isNextFlag = token.inlineValue === false && token.value.startsWith('-');
    // The empty JSON pointer is a value: it selects the whole document.
    const isEmpty = token.value === '' && name !== 'pointer';
    if (token.value === undefined || isNextFlag || isEmpty) {
      throw new Error(`--${name} needs a value. See --help.`);
    }
    flags[name] = token.value;
  }

  // Without this check, `convert "$FILE"` with an unset variable reads the `input` of the config.
  if (positionals.includes('')) {
    throw new Error(`An argument of \`${command}\` is empty. See --help.`);
  }
  const unexpected = positionals[accepted.positionals];
  if (unexpected !== undefined) {
    throw new Error(`Unexpected argument "${unexpected}". See --help.`);
  }
  return { command, positionals, flags };
}
