/**
 * Loads the entry `@golemui/gui-shared/catalog` from source, and prints what it found as JSON.
 * `catalog-no-code-generation.spec.ts` runs it in a child process with
 * `--disallow-code-generation-from-strings`. With that V8 setting, `eval` and `new Function`
 * throw an EvalError, as in a runtime that forbids them.
 */

function isCodeGenerationBlocked(): boolean {
  try {
    new Function('return 1');
    return false;
  } catch {
    return true;
  }
}

async function main(): Promise<void> {
  const entry = await import('../src/catalog');
  console.log(
    JSON.stringify({
      codeGenerationBlocked: isCodeGenerationBlocked(),
      domGlobals: ['window', 'document'].filter((name) => name in globalThis),
      exportNames: Object.keys(entry),
      catalog: entry.guiCatalog,
    }),
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
