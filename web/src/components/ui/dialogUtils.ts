/**
 * Shared helpers for native `<dialog>` light-dismiss progressive enhancement.
 */

import type { MouseEvent } from "react";

/**
 * Checks whether a click event on a `<dialog>` landed strictly outside its
 * rendered content box (used as a fallback when `closedby="any"` is unsupported).
 */
export function isDialogBackdropClick(event: MouseEvent<HTMLDialogElement>): boolean {
  if ("closedBy" in HTMLDialogElement.prototype) return false;
  if (event.target !== event.currentTarget) return false;
  const rect = event.currentTarget.getBoundingClientRect();
  return (
    event.clientY < rect.top ||
    event.clientY > rect.bottom ||
    event.clientX < rect.left ||
    event.clientX > rect.right
  );
}
