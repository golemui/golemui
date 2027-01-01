// Bin entry of `@golemui/schemas`. The shebang is added by the build.
import { runCli } from './run.js';

runCli(process.argv.slice(2)).then((exitCode) => {
  process.exitCode = exitCode;
});
