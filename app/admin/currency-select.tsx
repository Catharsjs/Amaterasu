"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useAdminTranslation } from "./admin-i18n";

export function CurrencySelect({
  value,
  options,
  optionLabels,
  label,
  onChange,
}: {
  value: string;
  options: string[];
  optionLabels?: Record<string, string>;
  label: string;
  onChange: (value: string) => void;
}) {
  const { t } = useAdminTranslation();
  const choices = ["", ...options.filter(Boolean)];
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", dismiss);
    return () => window.removeEventListener("pointerdown", dismiss);
  }, [open]);
  const show = () => {
    setActive(Math.max(0, choices.indexOf(value)));
    setOpen(true);
  };
  const choose = (index: number) => {
    onChange(choices[index]);
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      if (!open) show();
      else
        setActive(
          event.key === "Home"
            ? 0
            : event.key === "End"
              ? choices.length - 1
              : (active + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length,
        );
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) choose(active);
      else show();
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Tab") setOpen(false);
  };
  return (
    <div
      className="cms-currency-select"
      ref={root}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        ref={trigger}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onKeyDown={onKeyDown}
        onClick={() => (open ? setOpen(false) : show())}
      >
        {value ? optionLabels?.[value] || value : t("Вибрати")}
        <svg width="12" height="8" viewBox="0 0 12 8" aria-hidden="true">
          <path d="m1 1 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open && (
        <div className="cms-currency-options" id={`${id}-list`} role="listbox" aria-label={label}>
          {choices.map((option, index) => (
            <button
              key={option}
              type="button"
              role="option"
              id={`${id}-${index}`}
              aria-selected={value === option}
              tabIndex={-1}
              className={active === index ? "is-active" : ""}
              onPointerEnter={() => setActive(index)}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}
            >
              {option ? optionLabels?.[option] || option : t("Вибрати")}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
