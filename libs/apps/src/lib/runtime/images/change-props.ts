import type { AppCatalog } from '../../catalog/app-catalog.js';
import { type ChangeComputedProp, createImageProps } from './image-props.js';

/**
 * Creates the one function that a form calls for each computed prop: it writes the address of a
 * link and checks the address of an image.
 *
 * @param catalog - The widget set.
 * @param imageOrigins - The option of the validator. `undefined` when the host allows each server.
 * @param changeLink - Gives the address of the browser for the address of a link. A page body has
 * none.
 * @returns The function, or `undefined` when no prop changes.
 */
export function createPropChange(
  catalog: AppCatalog,
  imageOrigins: readonly string[] | undefined,
  changeLink?: (widgetType: string, propName: string, value: unknown) => unknown,
): ChangeComputedProp | undefined {
  if (imageOrigins === undefined) {
    return changeLink;
  }
  const changeImage = createImageProps(catalog, imageOrigins);
  if (changeLink === undefined) {
    return changeImage;
  }
  // The image comes last, because the host can write the address of a link.
  return (widgetType, propName, value, uid, noteImages) =>
    changeImage(widgetType, propName, changeLink(widgetType, propName, value), uid, noteImages);
}
