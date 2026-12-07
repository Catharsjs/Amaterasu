"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";

// Undefined keeps standalone forms usable; null waits for the toolbar to mount.
export function profileActions(actions: ReactNode, target?: HTMLElement | null) {
  return target === undefined ? actions : target ? createPortal(actions, target) : null;
}
