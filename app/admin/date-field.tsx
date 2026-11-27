"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { validDate } from "../lib/cms/content-model";
import { useAdminTranslation } from "./admin-i18n";

export function displayDate(value: string) {
  return validDate(value)
    ? `${value.slice(8, 10)}.${value.slice(5, 7)}.${value.slice(0, 4)}`
    : value;
}
export function parseDateInput(value: string) {
  const match = /^(\d{2})[./]?(\d{2})[./]?(\d{4})$/.exec(value);
  if (!match) return value;
  const date = `${match[3]}-${match[2]}-${match[1]}`;
  return validDate(date) ? date : value;
}
export function formatDateTyping(
  value: string,
  previous = "",
  caret = value.length,
  inputType = "",
): { text: string; caret: number; warning?: boolean } {
  if (validDate(value)) return { text: displayDate(value), caret: 10 };
  let digits = value.replace(/\D/g, "").slice(0, 8);
  let before = value.slice(0, caret).replace(/\D/g, "").length;
  // Deleting an automatic separator also deletes its adjacent digit.
  if (
    inputType.startsWith("delete") &&
    digits === previous.replace(/\D/g, "") &&
    previous[caret] === "."
  ) {
    const index = inputType === "deleteContentBackward" ? before - 1 : before;
    digits = digits.slice(0, Math.max(0, index)) + digits.slice(Math.max(0, index) + 1);
    if (inputType === "deleteContentBackward") before = Math.max(0, before - 1);
  }
  const reject = () => ({
    text: displayDate(previous),
    caret: Math.min(displayDate(previous).length, caret),
    warning: true,
  });
  if (
    (digits.length >= 1 && Number(digits[0]) > 3) ||
    (digits.length >= 3 && Number(digits[2]) > 1)
  )
    return reject();
  const day = Number(digits.slice(0, 2)),
    month = Number(digits.slice(2, 4));
  const year = digits.length === 8 ? Number(digits.slice(4)) : 2000;
  const monthLimit =
    month >= 1 && month <= 12 ? new Date(Date.UTC(year, month, 0)).getUTCDate() : 31;
  const invalidDay = digits.length >= 2 && (day < 1 || day > 31);
  const invalidMonth = digits.length >= 4 && (month < 1 || month > 12);
  const invalidMonthDay = digits.length >= 4 && !invalidMonth && day > monthLimit;
  if (invalidDay || invalidMonth || invalidMonthDay) {
    if (inputType === "insertText" && invalidDay && digits.length === 2 && Number(digits[1]) <= 3) {
      return { text: digits[1], caret: 1, warning: true };
    }
    if (
      inputType === "insertText" &&
      invalidMonth &&
      digits.length === 4 &&
      Number(digits[3]) <= 1
    ) {
      return { text: `${digits.slice(0, 2)}.${digits[3]}`, caret: 4, warning: true };
    }
    return reject();
  }
  const text =
    digits.slice(0, 2) +
    (digits.length >= 2 ? "." : "") +
    digits.slice(2, 4) +
    (digits.length >= 4 ? "." : "") +
    digits.slice(4);
  before = Math.min(before, digits.length);
  return {
    text,
    caret: Math.min(text.length, before + (before >= 2 ? 1 : 0) + (before >= 4 ? 1 : 0)),
  };
}
function todayInKyiv() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (name: string) => parts.find((value) => value.type === name)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function calendarDays(month: string): (string | null)[] {
  const [year, number] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return Array.from({ length: 42 }, (_, index) =>
    index < offset || index >= offset + count
      ? null
      : `${month}-${String(index - offset + 1).padStart(2, "0")}`,
  );
}
export function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function shiftMonth(value: string, delta: number) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + delta, 1, 12));
  const maximum = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, maximum));
  return date.toISOString().slice(0, 10);
}

export function DateField({
  label,
  value,
  onChange,
  min = "",
  required = false,
  disabled = false,
  placeholder = "ДД.ММ.РРРР",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
}) {
  const { t, interfaceLanguage } = useAdminTranslation();
  const id = useId(),
    root = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    input = useRef<HTMLInputElement>(null),
    pendingCaret = useRef<number | null>(null);
  const today = todayInKyiv();
  const [open, setOpen] = useState(false),
    [month, setMonth] = useState(today.slice(0, 7)),
    [focused, setFocused] = useState(today);
  const locale = interfaceLanguage === "uk" ? "uk-UA" : "en-GB";
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(
      new Date(Date.UTC(2024, 0, 1 + index)),
    ),
  );
  const year = Number(month.slice(0, 4)),
    monthNumber = Number(month.slice(5, 7));
  const canSelect = (date: string) => !min || !validDate(min) || date >= min;
  const invalid = Boolean(value && (!validDate(value) || !canSelect(value)));
  const fullDate = (date: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(
      new Date(`${date}T12:00:00Z`),
    );

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open]);
  useEffect(() => {
    if (open) root.current?.querySelector<HTMLButtonElement>(`[data-date="${focused}"]`)?.focus();
  }, [open, focused]);
  useLayoutEffect(() => {
    if (pendingCaret.current === null) return;
    input.current?.setSelectionRange(pendingCaret.current, pendingCaret.current);
    pendingCaret.current = null;
  }, [value]);

  function showCalendar() {
    if (disabled) return;
    if (open) {
      setOpen(false);
      return;
    }
    const date =
      validDate(value) && canSelect(value) ? value : validDate(min) && today < min ? min : today;
    setMonth(date.slice(0, 7));
    setFocused(date);
    setOpen(true);
  }
  function select(date: string) {
    if (!canSelect(date)) return;
    onChange(date);
    setOpen(false);
    trigger.current?.focus();
  }
  function navigateMonth(delta: number) {
    changeMonth(shiftMonth(`${month}-01`, delta).slice(0, 7));
  }
  function changeMonth(next: string) {
    if (validDate(min) && next < min.slice(0, 7)) next = min.slice(0, 7);
    setMonth(next);
    setFocused(validDate(min) && `${next}-01` < min ? min : `${next}-01`);
  }
  function keyboard(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    const offsets: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    let next: string | undefined;
    if (event.key in offsets) next = shiftDate(date, offsets[event.key]);
    else if (event.key === "Home" || event.key === "End") {
      const weekday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
      next = shiftDate(date, event.key === "Home" ? -weekday : 6 - weekday);
    } else if (event.key === "PageUp" || event.key === "PageDown")
      next = shiftMonth(date, (event.key === "PageUp" ? -1 : 1) * (event.shiftKey ? 12 : 1));
    if (next) {
      event.preventDefault();
      if (!canSelect(next)) next = min;
      setMonth(next.slice(0, 7));
      setFocused(next);
    }
  }
  const days = calendarDays(month);
  return (
    <div
      ref={root}
      className="cms-field cms-date-field"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <label htmlFor={id}>
        {label}
        {required && <b> *</b>}
      </label>
      <div className="cms-date-input-row">
        <input
          ref={input}
          id={id}
          value={displayDate(value)}
          type="text"
          inputMode="numeric"
          placeholder={t(placeholder)}
          maxLength={10}
          required={required}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          onChange={(event) => {
            const field = event.target,
              native = event.nativeEvent as InputEvent;
            const next = formatDateTyping(
              field.value,
              displayDate(value),
              field.selectionStart ?? field.value.length,
              native.inputType || "",
            );
            if (next.warning)
              field.animate?.(
                [
                  { borderColor: "#ff4545", backgroundColor: "#3a0c0c" },
                  { borderColor: "#ff4545", backgroundColor: "#3a0c0c", offset: 0.35 },
                  {},
                ],
                { duration: 400, easing: "ease-out" },
              );
            pendingCaret.current = next.caret;
            field.value = next.text;
            field.setSelectionRange(next.caret, next.caret);
            onChange(parseDateInput(next.text));
          }}
          onKeyDown={(event) => {
            if (event.altKey && event.key === "ArrowDown") {
              event.preventDefault();
              showCalendar();
            }
          }}
        />
        <button
          ref={trigger}
          className="cms-date-trigger"
          type="button"
          disabled={disabled}
          aria-label={`${t("Вибрати дату")}: ${label}`}
          aria-expanded={open}
          aria-controls={`${id}-calendar`}
          aria-haspopup="dialog"
          onClick={showCalendar}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <path d="M3 5h18v16H3zM3 10h18M8 2v6M16 2v6M7 14h3M14 14h3M7 18h3" />
          </svg>
        </button>
      </div>
      {open && !disabled && (
        <div
          id={`${id}-calendar`}
          className="cms-date-calendar"
          role="dialog"
          aria-label={`${t("Вибрати дату")}: ${label}`}
        >
          <div className="cms-date-navigation">
            <button
              type="button"
              disabled={validDate(min) && month <= min.slice(0, 7)}
              aria-label={t("Попередній місяць")}
              onClick={() => navigateMonth(-1)}
            >
              ‹
            </button>
            <div className="cms-date-month-selectors">
              <select
                aria-label={t("Місяць")}
                value={monthNumber}
                onChange={(event) => changeMonth(`${year}-${event.target.value.padStart(2, "0")}`)}
              >
                {Array.from({ length: 12 }, (_, index) => (
                  <option
                    key={index}
                    value={index + 1}
                    disabled={
                      validDate(min) &&
                      `${year}-${String(index + 1).padStart(2, "0")}` < min.slice(0, 7)
                    }
                  >
                    {new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" }).format(
                      new Date(Date.UTC(year, index, 1)),
                    )}
                  </option>
                ))}
              </select>
              <select
                aria-label={t("Рік")}
                value={year}
                onChange={(event) =>
                  changeMonth(`${event.target.value}-${String(monthNumber).padStart(2, "0")}`)
                }
              >
                {Array.from({ length: 21 }, (_, index) => year - 10 + index).map((number) => (
                  <option
                    key={number}
                    value={number}
                    disabled={validDate(min) && number < Number(min.slice(0, 4))}
                  >
                    {number}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              aria-label={t("Наступний місяць")}
              onClick={() => navigateMonth(1)}
            >
              ›
            </button>
          </div>
          <div
            role="grid"
            aria-label={new Intl.DateTimeFormat(locale, {
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            }).format(new Date(`${month}-01T12:00:00Z`))}
          >
            <div className="cms-calendar-week" role="row">
              {weekdays.map((day, index) => (
                <span key={index} role="columnheader">
                  {day}
                </span>
              ))}
            </div>
            {Array.from({ length: 6 }, (_, week) => (
              <div className="cms-calendar-week" role="row" key={week}>
                {days.slice(week * 7, week * 7 + 7).map((date, index) => (
                  <div role="gridcell" key={index} aria-selected={date === value}>
                    {date && (
                      <button
                        type="button"
                        data-date={date}
                        tabIndex={date === focused ? 0 : -1}
                        disabled={!canSelect(date)}
                        aria-label={fullDate(date)}
                        aria-current={date === today ? "date" : undefined}
                        className={`${date === value ? "is-selected" : ""} ${date === today ? "is-today" : ""}`}
                        onFocus={() => setFocused(date)}
                        onClick={() => select(date)}
                        onKeyDown={(event) => keyboard(event, date)}
                      >
                        {Number(date.slice(8))}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="cms-calendar-footer">
            <button type="button" disabled={!canSelect(today)} onClick={() => select(today)}>
              {t("Сьогодні")}
            </button>
            <button
              type="button"
              onClick={() => {
                onChange("");
                setOpen(false);
                trigger.current?.focus();
              }}
            >
              {t("Очистити")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
