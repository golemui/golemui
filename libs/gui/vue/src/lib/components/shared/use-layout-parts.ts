import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

/**
 * Lets the form open the parts of a layout after a refused submit, while the layout is on the page.
 *
 * @param add - Adds the parts of the layout to the form, and gives the function that removes them.
 * @returns The ref for the element around the layout.
 */
export function useLayoutParts(add: (host: Element) => () => void): Ref<HTMLElement | null> {
  const host = ref<HTMLElement | null>(null);
  let remove: (() => void) | undefined;
  onMounted(() => {
    remove = host.value ? add(host.value) : undefined;
  });
  onBeforeUnmount(() => remove?.());
  return host;
}
