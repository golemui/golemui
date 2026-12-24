import { join } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { actionWidgets, displayWidgets, inputWidgets, layoutWidgets } from '../../src/lib/widgets';
import { guiAddressTables } from './address-props';
import { buildCatalog, type WidgetList } from './build-catalog';
import { guiDateTimeTable } from './date-time-inputs';
import { renderCatalogModule } from './render-catalog-module';
import { readSchemaDocuments } from './schema-documents';
import { guiSensitiveTypes } from './sensitive-inputs';
import { guiEventTables } from './widget-events';

/** The folder of the gui schema files, relative to the repository root. */
export const schemasFolder = 'libs/gui/schemas/src/lib';

/** The folder of the component schema files, one file for each widget type. */
export const componentSchemasFolder = `${schemasFolder}/components`;

/** The generated module, relative to the repository root. */
export const catalogModuleFile = 'libs/gui/shared/src/lib/catalog/gui-catalog.generated.ts';

/** The gui widget types of each kind, in the order of the catalog. */
export const guiWidgetLists: readonly WidgetList[] = [
  { kind: 'input', types: inputWidgets },
  { kind: 'layout', types: layoutWidgets },
  { kind: 'display', types: displayWidgets },
  { kind: 'action', types: actionWidgets },
];

/**
 * Formats a TypeScript text with prettier and the prettier config of the repository. It stops
 * when prettier finds no config, because the defaults would give other bytes.
 *
 * @param text - The text of the module.
 * @param filePath - The absolute path of the module, for the config and the parser.
 * @returns The formatted text.
 */
export async function formatModule(text: string, filePath: string): Promise<string> {
  const options = await resolveConfig(filePath);
  if (options === null) {
    throw new Error(`Prettier finds no config for ${filePath}.`);
  }
  return format(text, { ...options, filepath: filePath });
}

/**
 * Builds the catalog of the gui widgets from the schema files of a checkout, and gives the text
 * of the module that `npm run generate:catalog` writes.
 *
 * @param repositoryRoot - The root folder of the checkout.
 * @returns The formatted text of the generated module.
 */
export async function generateCatalogModule(repositoryRoot: string): Promise<string> {
  const built = buildCatalog({
    widgetLists: guiWidgetLists,
    documents: readSchemaDocuments(repositoryRoot, schemasFolder),
    componentSchemasFolder,
    eventTables: guiEventTables,
    addressTables: guiAddressTables,
    dateTimeTable: guiDateTimeTable,
    sensitiveTypes: guiSensitiveTypes,
  });
  return formatModule(renderCatalogModule(built), join(repositoryRoot, catalogModuleFile));
}
