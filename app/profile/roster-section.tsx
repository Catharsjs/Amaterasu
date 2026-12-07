"use client";

import { useId, useState, type ReactNode } from "react";
import "./roster-section.css";

export function RosterSection({
  title,
  defaultOpen = false,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className="team-roster-section" data-open={open}>
      <h3>
        <button
          type="button"
          id={`${id}-heading`}
          aria-expanded={open}
          aria-controls={`${id}-content`}
          onClick={() => setOpen((value) => !value)}
        >
          <span>{title}</span>
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </h3>
      <div
        className="team-roster-section-content"
        id={`${id}-content`}
        role="region"
        aria-labelledby={`${id}-heading`}
        aria-hidden={!open}
        inert={!open}
      >
        <div className="team-roster-section-inner">
          <div className="team-editor-roster">{children}</div>
        </div>
      </div>
    </section>
  );
}
