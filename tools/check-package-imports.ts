import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createSourceFile,
  forEachChild,
  isAwaitExpression,
  isCallExpression,
  isExportDeclaration,
  isExternalModule,
  isExternalModuleReference,
  isForOfStatement,
  isFunctionLike,
  isIdentifier,
  isImportDeclaration,
  isImportTypeNode,
  isLiteralTypeNode,
  isModuleDeclaration,
  isStringLiteralLike,
  type Node,
  ScriptTarget,
  type SourceFile,
  SyntaxKind,
} from 'typescript';

/**
 * Compares the imports of each built package with its package.json.
 *
 * An import that the package.json of the package does not declare works in this repository, where
 * every package is installed. It fails in an app that uses pnpm without hoisting or Yarn PnP. The
 * lint rule `@nx/dependency-checks` reads only the source, so it does not see an import that the
 * build adds: the imports of another package whose source is in the bundle, or a package name that
 * TypeScript writes into an inferred type of a declaration file.
 *
 * It also checks that each package has only ES modules, and that `require` can load them. When a build
 * config does not name `formats`, Vite writes a second format, and that file can replace the ES module.
 * An app that loads two formats of one package gets two copies of its state.
 *
 * The script reads every JavaScript file of a package, and each declaration file that an app can
 * reach from an entry of the package.json. It builds nothing. It reads the public packages that are
 * in `dist/libs`.
 *
 * Run with `npm run test:package-imports` after a build. Pass a folder to read another one.
 */

interface Manifest {
  name: string;
  type?: string;
  private?: boolean;
  main?: string;
  types?: string;
  bin?: unknown;
  exports?: Record<string, unknown>;
  dependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

/** An import that a package does not declare, and that is correct without it. */
interface AcceptedImport {
  packageName: string;
  file: string;
  importedPackage: string;
}

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const folderArgument: string | undefined = process.argv[2];
const builtPackages = folderArgument ?? join(repoRoot, 'dist/libs');

const ACCEPTED_IMPORTS: AcceptedImport[] = [
  // TypeScript writes this name into the type of the Nuxt module. Only a Nuxt app reads the file,
  // and `nuxt` itself depends on @nuxt/schema. Without it, and with `skipLibCheck`, the type is `any`.
  {
    packageName: '@golemui/gui-components',
    file: 'nuxt.d.ts',
    importedPackage: '@nuxt/schema',
  },
];

const isDeclarationFile = (file: string) => /\.d\.[cm]?ts$/.test(file);

const isJavaScriptFile = (file: string) => /\.[cm]?js$/.test(file);

const isFile = (path: string) => existsSync(path) && statSync(path).isFile();

/** The folders below `folder` that hold a package.json, without the folders inside a package. */
function findPackageFolders(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'node_modules')
    .map((entry) => join(folder, entry.name))
    .flatMap((child) =>
      existsSync(join(child, 'package.json')) ? [child] : findPackageFolders(child),
    );
}

/** Every path in a value of `exports` or `bin`, whatever the conditions around it are. */
function pathsIn(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value];
  }
  return value && typeof value === 'object' ? Object.values(value).flatMap(pathsIn) : [];
}

/** The JavaScript files and the declaration files that the package.json names. */
function findEntryFiles(manifest: Manifest, packageFolder: string): string[] {
  return [manifest.exports, manifest.bin, manifest.main, manifest.types]
    .flatMap(pathsIn)
    .filter((path) => isJavaScriptFile(path) || isDeclarationFile(path))
    .map((path) => join(packageFolder, path));
}

/** Every JavaScript file of the package. A file can load another one by its path, with no import. */
function findJavaScriptFiles(packageFolder: string): string[] {
  return readdirSync(packageFolder, { recursive: true, encoding: 'utf8' })
    .filter(isJavaScriptFile)
    .map((path) => join(packageFolder, path));
}

/** The module names in every form of an import, an export and a `require` with a text. */
function findImportedModules(sourceFile: SourceFile): string[] {
  const importedModules = sourceFile.typeReferenceDirectives.map(({ fileName }) => fileName);

  const addModule = (name: Node | undefined) => {
    if (name && isStringLiteralLike(name)) {
      importedModules.push(name.text);
    }
  };
  const visit = (node: Node) => {
    if (isImportDeclaration(node) || isExportDeclaration(node)) {
      addModule(node.moduleSpecifier);
    } else if (isExternalModuleReference(node)) {
      addModule(node.expression);
    } else if (isImportTypeNode(node) && isLiteralTypeNode(node.argument)) {
      addModule(node.argument.literal);
    } else if (isModuleDeclaration(node)) {
      addModule(node.name);
    } else if (isCallExpression(node)) {
      const isImport = node.expression.kind === SyntaxKind.ImportKeyword;
      const isRequire = isIdentifier(node.expression) && node.expression.text === 'require';
      if (isImport || isRequire) {
        addModule(node.arguments[0]);
      }
    }
    forEachChild(node, visit);
  };
  visit(sourceFile);
  return importedModules;
}

/** The file of a relative import. A declaration file names the `.js` file or no extension. */
function resolveRelativeImport(importingFile: string, specifier: string): string | undefined {
  const path = join(dirname(importingFile), specifier);
  const candidates = isDeclarationFile(importingFile)
    ? [path.replace(/\.([cm]?)js$/, '.d.$1ts'), `${path}.d.ts`, join(path, 'index.d.ts')]
    : [path, `${path}.js`];
  return candidates.find(isFile);
}

/** `@scope/name/entry` -> `@scope/name`, and `name/entry` -> `name`. */
function packageNameOf(specifier: string): string {
  return specifier
    .split('/')
    .slice(0, specifier.startsWith('@') ? 2 : 1)
    .join('/');
}

/** An `await` that runs when the file loads. `require` cannot load such a file on any Node version. */
function hasTopLevelAwait(node: Node): boolean {
  if (isFunctionLike(node)) {
    return false;
  }
  const isAwait = isAwaitExpression(node) || (isForOfStatement(node) && !!node.awaitModifier);
  return isAwait || !!forEachChild(node, hasTopLevelAwait);
}

/** The reasons why `require` cannot load an entry, or can load another file than `import`. */
function checkEntries(exports: Record<string, unknown>): string[] {
  const problems: string[] = [];
  // A package with one entry can write the conditions of this entry directly into `exports`.
  const hasPaths = Object.keys(exports).every((key) => key.startsWith('.'));
  const entries = hasPaths ? exports : { '.': exports };

  for (const [entry, target] of Object.entries(entries)) {
    if (!target || typeof target !== 'object') {
      continue;
    }
    // A condition can hold more conditions, so the text of the entry is searched.
    if (JSON.stringify(target).includes('"require":')) {
      problems.push(
        `the entry ${entry} has the condition "require". Use only "types" and "default"`,
      );
      continue;
    }
    // An entry with only types has no code to load.
    const hasCode = Object.keys(target).some((condition) => condition !== 'types');
    if (hasCode && !('default' in target)) {
      problems.push(`the entry ${entry} has no condition "default", so \`require\` cannot load it`);
    }
  }
  return problems;
}

/** The problems of one built package, one text for each. */
function checkPackage(packageFolder: string, manifest: Manifest): string[] {
  const declaredPackages = new Set([
    manifest.name,
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.peerDependencies ?? {}),
  ]);
  const problems = new Set(checkEntries(manifest.exports ?? {}));
  const commandFiles = pathsIn(manifest.bin).map((path) => join(packageFolder, path));
  const otherFormatFiles: string[] = [];
  const undeclaredImports = new Map<string, Set<string>>();
  const readFiles = new Set<string>();
  const entryFiles = findEntryFiles(manifest, packageFolder);
  const filesToRead = [...entryFiles, ...findJavaScriptFiles(packageFolder)];

  if (entryFiles.length === 0) {
    problems.add('package.json names no JavaScript file and no declaration file');
  }
  if (manifest.type !== 'module') {
    problems.add('package.json has no "type": "module", so Node reads a .js file as CommonJS');
  }

  for (let file = filesToRead.pop(); file; file = filesToRead.pop()) {
    if (readFiles.has(file)) {
      continue;
    }
    readFiles.add(file);

    const relativeFile = relative(packageFolder, file);
    if (!isFile(file)) {
      problems.add(`package.json names ${relativeFile}, and the package does not have it`);
      continue;
    }

    const sourceFile = createSourceFile(file, readFileSync(file, 'utf8'), ScriptTarget.Latest);
    if (isJavaScriptFile(file)) {
      if (file.endsWith('.cjs') || !isExternalModule(sourceFile)) {
        otherFormatFiles.push(relativeFile);
      } else if (!commandFiles.includes(file) && hasTopLevelAwait(sourceFile)) {
        problems.add(`${relativeFile} has a top-level \`await\`, so \`require\` cannot load it`);
      }
    }

    for (const specifier of findImportedModules(sourceFile)) {
      if (specifier.startsWith('.')) {
        const importedFile = resolveRelativeImport(file, specifier);
        if (!importedFile) {
          problems.add(`${relativeFile} imports ${specifier}, and the package does not have it`);
        } else if (isJavaScriptFile(importedFile) || isDeclarationFile(importedFile)) {
          filesToRead.push(importedFile);
        }
        continue;
      }

      const importedPackage = packageNameOf(specifier);
      const isNodeModule =
        specifier.startsWith('node:') || builtinModules.includes(importedPackage);
      const isAccepted = ACCEPTED_IMPORTS.some(
        (accepted) =>
          accepted.packageName === manifest.name &&
          accepted.file === relativeFile &&
          accepted.importedPackage === importedPackage,
      );
      if (declaredPackages.has(importedPackage) || isNodeModule || isAccepted) {
        continue;
      }
      const importingFiles = undeclaredImports.get(importedPackage) ?? new Set();
      undeclaredImports.set(importedPackage, importingFiles.add(relativeFile));
    }
  }

  if (otherFormatFiles.length > 0) {
    problems.add(
      `files that are not ES modules: ${otherFormatFiles.length}, for example ${otherFormatFiles[0]}. The build config must have \`formats: ['es']\``,
    );
  }
  for (const [importedPackage, importingFiles] of undeclaredImports) {
    const [exampleFile] = importingFiles;
    problems.add(
      `package.json does not declare ${importedPackage}. Files that import it: ${importingFiles.size}, for example ${exampleFile}`,
    );
  }
  return [...problems];
}

function main() {
  // A run with no build has nothing to check, but a folder that a person names must exist.
  if (folderArgument && !existsSync(folderArgument)) {
    throw new Error(`The folder ${folderArgument} does not exist`);
  }

  const packageFolders = existsSync(builtPackages) ? findPackageFolders(builtPackages) : [];
  let checkedPackages = 0;
  let problemCount = 0;

  for (const packageFolder of packageFolders) {
    const manifest: Manifest = JSON.parse(
      readFileSync(join(packageFolder, 'package.json'), 'utf8'),
    );
    if (manifest.private) {
      continue;
    }
    checkedPackages += 1;
    for (const problem of checkPackage(packageFolder, manifest)) {
      problemCount += 1;
      console.error(`[package-imports] ${manifest.name}: ${problem}`);
    }
  }

  console.log(`[package-imports] ${checkedPackages} built packages, ${problemCount} problems`);
  process.exitCode = problemCount > 0 ? 1 : 0;
}

main();
