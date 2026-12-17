/**
 * Generates `src/lib/catalog/gui-catalog.generated.ts`, the catalog of the gui widgets, from the
 * schema files of the widgets. CI runs it and fails when the committed module differs. Run it
 * with `npm run generate:catalog`.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogModuleFile, generateCatalogModule } from './catalog/generate-catalog-module';

// The root comes from the path of this file and not from the working folder, so the script
// writes the same file from every folder.
const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

generateCatalogModule(repositoryRoot)
  .then((text) => {
    writeFileSync(join(repositoryRoot, catalogModuleFile), text, 'utf-8');
    console.log(`Wrote ${catalogModuleFile} (${text.length} characters).`);
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
