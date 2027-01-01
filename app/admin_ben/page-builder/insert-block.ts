import type { useGetPuck } from "@puckeditor/core";

export const ROOT_ZONE = "root:default-zone";

type GetPuck = ReturnType<typeof useGetPuck>;

/**
 * Adds blocks without dragging: right after the selected block when it sits
 * directly on the page, otherwise at the end. The last one added gets selected
 * and scrolled into view, so its settings open straight away.
 */
export function insertBlocks(getPuck: GetPuck, types: string[]) {
  const { appState, dispatch } = getPuck();
  const selected = appState.ui.itemSelector;
  const onPage = selected && (selected.zone ?? ROOT_ZONE) === ROOT_ZONE;
  const start = onPage ? selected.index + 1 : appState.data.content.length;

  types.forEach((componentType, i) => {
    dispatch({ type: "insert", componentType, destinationIndex: start + i, destinationZone: ROOT_ZONE });
  });

  const index = start + types.length - 1;
  dispatch({ type: "setUi", ui: { itemSelector: { index, zone: ROOT_ZONE } } });

  window.setTimeout(() => {
    const id = getPuck().appState.data.content[index]?.props.id;
    const frame = document.querySelector<HTMLIFrameElement>(".pb-frame iframe");
    const doc = frame?.contentDocument ?? document;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    doc.querySelector(`[data-puck-component="${id}"]`)?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "center" });
  }, 120);
}
