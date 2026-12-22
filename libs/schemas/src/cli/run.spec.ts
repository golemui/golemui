import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runCli } from './run';

describe('runCli', () => {
  let workingDirectory: string;
  let logged: string[];
  let errored: string[];

  beforeEach(() => {
    workingDirectory = mkdtempSync(join(tmpdir(), 'golemui-cli-'));
    logged = [];
    errored = [];
    vi.spyOn(console, 'log').mockImplementation((message) => logged.push(String(message)));
    vi.spyOn(console, 'error').mockImplementation((message) => errored.push(String(message)));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(workingDirectory, { recursive: true, force: true });
  });

  it('prints help and fails when no command is given', async () => {
    expect(await runCli([])).toBe(1);
    expect(logged.join('\n')).toContain('npx @golemui/schemas init');
  });

  it('prints help and succeeds for --help', async () => {
    expect(await runCli(['--help'])).toBe(0);
  });

  it.each([
    [['help']],
    [['-h']],
    [['--help', 'convert', 'schema.json']],
    [['convert', '--help', 'schema.json']],
    [['convert', 'schema.json', '--output', 'form.json', '--help']],
  ])('prints help and succeeds for %j', async (argv) => {
    expect(await runCli(argv)).toBe(0);
    expect(logged.join('\n')).toContain('Options for convert:');
    expect(errored).toEqual([]);
  });

  it('explains a wrong command line and fails, with no change on the disk', async () => {
    expect(
      await runCli(['init', '--name', 'kendo', '--id-base', 'https://x.dev/s/', '--dir=']),
    ).toBe(1);
    expect(errored).toEqual(['--dir needs a value. See --help.']);
    expect(logged).toEqual([]);
  });

  it('rejects an unknown command', async () => {
    expect(await runCli(['bootstrap'])).toBe(1);
    expect(errored.join('\n')).toContain('Unknown command "bootstrap"');
  });

  it('rejects an implementation name that cannot be a widget type', async () => {
    const exitCode = await runCli([
      'init',
      '--name',
      'My Widgets',
      '--id-base',
      'https://x.dev/s/',
      '--dir',
      workingDirectory,
    ]);
    expect(exitCode).toBe(1);
    expect(errored.join('\n')).toContain('Invalid implementation name');
  });

  it('rejects an id base that is not an absolute http URL', async () => {
    const exitCode = await runCli([
      'init',
      '--name',
      'kendo',
      '--id-base',
      './schemas',
      '--dir',
      workingDirectory,
    ]);
    expect(exitCode).toBe(1);
    expect(errored.join('\n')).toContain('It must be an absolute URL');
  });

  it.each([
    [[], '--name'],
    [['--name', 'kendo'], '--id-base'],
    [['--name', 'kendo', '--id-base', 'https://x.dev/s/'], '--dir'],
  ])('names the missing flag of init %j when there is no terminal', async (flags, missing) => {
    const terminal = process.stdin.isTTY;
    process.stdin.isTTY = false;
    try {
      expect(await runCli(['init', ...flags])).toBe(1);
      expect(errored).toEqual([`Missing ${missing}. There is no terminal to ask on.`]);
    } finally {
      process.stdin.isTTY = terminal;
    }
  });

  it('replaces a starter file of init only with --force', async () => {
    const config = join(workingDirectory, 'schemas.config.mjs');
    writeFileSync(config, '// edited\n', 'utf-8');
    const init = ['init', '--name', 'kendo', '--id-base', 'https://x.dev/s/'];

    expect(await runCli([...init, '--dir', workingDirectory])).toBe(1);
    expect(errored.join('\n')).toContain('Pass --force to replace them.');
    expect(readFileSync(config, 'utf-8')).toBe('// edited\n');

    expect(await runCli([...init, '--force', '--dir', workingDirectory])).toBe(0);
    expect(readFileSync(config, 'utf-8')).toContain("implementation: 'kendo'");
  });

  it('generates in the working directory without --dir', async () => {
    vi.spyOn(process, 'cwd').mockReturnValue(workingDirectory);
    expect(await runCli(['generate'])).toBe(1);
    expect(errored.join('\n')).toContain('No schemas.config.mjs');
  });

  it('explains where the config should be when generate finds none', async () => {
    expect(await runCli(['generate', '--dir', workingDirectory])).toBe(1);
    expect(errored.join('\n')).toContain('No schemas.config.mjs');
  });

  it('reports a config that is missing required fields', async () => {
    writeFileSync(
      join(workingDirectory, 'schemas.config.mjs'),
      'export default { implementation: "kendo" };\n',
      'utf-8',
    );
    expect(await runCli(['generate', '--dir', workingDirectory])).toBe(1);
    expect(errored.join('\n')).toContain('missing required string fields');
  });

  it('reports an id base without a trailing slash, which would join paths wrongly', async () => {
    writeFileSync(
      join(workingDirectory, 'schemas.config.mjs'),
      `export default {
        implementation: 'kendo',
        idBase: 'https://x.dev/schemas/kendo',
        generatorPath: 'x',
        formTitle: 'x',
        manifest: [{ type: 'grid', schemaFile: 'grid.schema.json', kind: 'layout' }],
      };\n`,
      'utf-8',
    );
    expect(await runCli(['generate', '--dir', workingDirectory])).toBe(1);
    expect(errored.join('\n')).toContain('must end with a slash');
  });
});
