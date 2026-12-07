"use client";

import { lockDialogScroll } from "./admin/dialog-scroll-lock";

type ConfirmationOptions = {
  en?: boolean;
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
};

let active = false;
let sequence = 0;

// Native dialogs keep focus inside and make the background inert. Text is never HTML.
export function confirmAction(
  message: string,
  options: ConfirmationOptions = {},
): Promise<boolean> {
  if (typeof document === "undefined" || active) return Promise.resolve(false);
  active = true;
  return new Promise((resolve) => {
    const en = options.en ?? document.documentElement.lang === "en";
    const previousFocus = document.activeElement;
    const dialog = document.createElement("dialog");
    dialog.className = "confirmation-dialog";
    dialog.setAttribute("role", "alertdialog");
    dialog.setAttribute("aria-modal", "true");
    const id = `confirmation-${++sequence}`;
    const heading = document.createElement("h2");
    heading.id = `${id}-title`;
    heading.textContent = options.title || (en ? "Confirm action?" : "Підтвердити дію?");
    const description = document.createElement("p");
    description.id = `${id}-description`;
    description.textContent = message;
    dialog.setAttribute("aria-labelledby", heading.id);
    dialog.setAttribute("aria-describedby", description.id);
    const actions = document.createElement("div");
    actions.className = "confirmation-actions";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = options.cancelLabel || (en ? "Cancel" : "Скасувати");
    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.className = "confirmation-primary";
    confirm.textContent = options.confirmLabel || (en ? "Confirm" : "Підтвердити");
    actions.append(cancel, confirm);
    dialog.append(heading, description, actions);
    document.body.append(dialog);
    const unlock = lockDialogScroll();
    let settled = false;
    const finish = (accepted: boolean) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("popstate", dismiss);
      window.removeEventListener("pagehide", dismiss);
      if (dialog.open) dialog.close();
      dialog.remove();
      unlock();
      active = false;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
        previousFocus.focus({ preventScroll: true });
      resolve(accepted);
    };
    const dismiss = () => finish(false);
    cancel.addEventListener("click", dismiss);
    confirm.addEventListener("click", () => finish(true));
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      dismiss();
    });
    dialog.addEventListener("close", dismiss);
    window.addEventListener("popstate", dismiss);
    window.addEventListener("pagehide", dismiss);
    try {
      dialog.showModal();
      cancel.focus({ preventScroll: true });
    } catch {
      dismiss();
    }
  });
}
