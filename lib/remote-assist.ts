/** What the admin can ask the customer's tab to do, and how the tab does it. Everything stays inside the page. */

export type AssistCommand =
  | { type: "pointer"; x: number; y: number }
  | { type: "click"; id: number; x: number; y: number }
  | { type: "text"; text: string }
  | { type: "key"; key: string }
  | { type: "select"; id: number; value: string }
  | { type: "scroll"; id: number; dx: number; dy: number }
  | { type: "snapshot" };

export type AssistStatus = "pending" | "active" | "refused" | "expired" | "ended";

type Field = HTMLInputElement | HTMLTextAreaElement;

const TEXT_INPUTS = ["text", "search", "email", "tel", "url", "number", "date", ""];

/** Passwords and bank cards are the customer's alone to type. */
function isSecret(element: Element) {
  if (element instanceof HTMLInputElement && element.type === "password") return true;
  const autocomplete = element.getAttribute("autocomplete") ?? "";
  return autocomplete.startsWith("cc-") || autocomplete.endsWith("password") || autocomplete === "one-time-code";
}

/** A link the admin must not follow: it would leave the shop (or open the back office). */
function leavesShop(link: HTMLAnchorElement) {
  const url = new URL(link.href, window.location.href);
  return url.origin !== window.location.origin || url.pathname.startsWith("/admin_ben");
}

/** Sets the value the way typing would, so React notices it. */
function setValue(field: Field | HTMLSelectElement, value: string) {
  const prototype = Object.getPrototypeOf(field) as object;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

function focusedField(): Field | null {
  const element = document.activeElement;
  const editable =
    element instanceof HTMLTextAreaElement ||
    (element instanceof HTMLInputElement && TEXT_INPUTS.includes(element.type));
  if (!editable || element.readOnly || element.disabled || isSecret(element)) return null;
  return element;
}

/** Replaces the selection; fields without a cursor position (email, number) are edited at the end. */
function edit(field: Field, insert: string, erase: "none" | "back" | "forward" = "none") {
  const value = field.value;
  let start = field.selectionStart;
  let end = field.selectionEnd;
  const hasCursor = start !== null && end !== null;
  if (start === null || end === null) start = end = value.length;
  if (start === end && erase === "back") start = Math.max(0, start - 1);
  if (start === end && erase === "forward") end = Math.min(value.length, end + 1);
  setValue(field, value.slice(0, start) + insert + value.slice(end));
  if (hasCursor) field.setSelectionRange(start + insert.length, start + insert.length);
}

function click(target: Element, x: number, y: number) {
  const link = target.closest("a[href]");
  if (link instanceof HTMLAnchorElement && leavesShop(link)) return;
  if (target.closest("input[type=file], [data-remote-block]")) return;

  const options = { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button: 0 };
  const pointer = { ...options, pointerId: 1, pointerType: "mouse", isPrimary: true };
  target.dispatchEvent(new PointerEvent("pointerdown", pointer));
  target.dispatchEvent(new MouseEvent("mousedown", options));
  const focusable = target.closest<HTMLElement>("input, textarea, select, button, a[href], [tabindex]");
  if (focusable) focusable.focus({ preventScroll: true });
  else (document.activeElement as HTMLElement | null)?.blur?.();
  target.dispatchEvent(new PointerEvent("pointerup", pointer));
  target.dispatchEvent(new MouseEvent("mouseup", options));

  // A link to a new tab would take the customer out of the shared one: open it here instead.
  if (link instanceof HTMLAnchorElement && link.target === "_blank") window.location.assign(link.href);
  else target.dispatchEvent(new MouseEvent("click", options));
}

function press(key: string) {
  const target = document.activeElement ?? document.body;
  const field = focusedField();
  if (isSecret(target)) return;
  const proceed = target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  target.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true }));
  if (!proceed || !field) return;

  if (key === "Backspace") edit(field, "", "back");
  else if (key === "Delete") edit(field, "", "forward");
  else if (key === "Enter") {
    if (field instanceof HTMLTextAreaElement) edit(field, "\n");
    else field.form?.requestSubmit();
  } else if (key === "ArrowLeft" || key === "ArrowRight") {
    if (field.selectionStart === null) return;
    const next = Math.max(0, field.selectionStart + (key === "ArrowLeft" ? -1 : 1));
    field.setSelectionRange(next, next);
  }
}

function scroll(node: Element | null, dx: number, dy: number) {
  for (let element = node; element && element !== document.body && element !== document.documentElement; element = element.parentElement) {
    const style = window.getComputedStyle(element);
    const vertical = dy !== 0 && /(auto|scroll)/.test(style.overflowY) && element.scrollHeight > element.clientHeight;
    const horizontal = dx !== 0 && /(auto|scroll)/.test(style.overflowX) && element.scrollWidth > element.clientWidth;
    if (vertical || horizontal) {
      element.scrollBy(dx, dy);
      return;
    }
  }
  window.scrollBy(dx, dy);
}

/** `nodeOf` turns the number the admin's copy of the page uses back into the real element. */
export function applyCommand(command: AssistCommand, nodeOf: (id: number) => Node | null) {
  const element = (id: number) => {
    const node = nodeOf(id);
    return node instanceof Element ? node : (node?.parentElement ?? null);
  };

  switch (command.type) {
    case "click": {
      const target = element(command.id);
      if (target) click(target, command.x, command.y);
      break;
    }
    case "text": {
      const field = focusedField();
      if (field) edit(field, String(command.text));
      break;
    }
    case "key":
      press(command.key);
      break;
    case "select": {
      const target = element(command.id);
      if (target instanceof HTMLSelectElement && !target.disabled) setValue(target, command.value);
      break;
    }
    case "scroll":
      scroll(element(command.id), command.dx, command.dy);
      break;
  }
}
