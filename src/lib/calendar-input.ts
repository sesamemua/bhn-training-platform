import type { ChangeEvent } from "react";

export const yearBounds = { inputMode: "numeric", maxLength: 4, pattern: "[1-9][0-9]{3}" } as const;

export function yearDigits(value: string): string {
  return value.replace(/\D/g, "").slice(0, 4);
}

export function isFourDigitYear(value: string): boolean {
  return /^[1-9]\d{3}$/.test(value);
}

/** Some native pickers allow expanded years even though maxLength is ignored.
 * Keep the date and local time intact if a browser emits extra year digits. */
export function normalizeFourDigitDate(value: string): string {
  return value.replace(/^(\d{4})\d+(?=-\d{2}-\d{2}(?:T|$))/, "$1");
}

function limitYear(event: ChangeEvent<HTMLInputElement>) {
  const field = event.currentTarget;
  const bounded = normalizeFourDigitDate(field.value);
  if (bounded !== field.value) field.value = bounded;
}

// The native max limits the year segment even before month/day are complete.
// Capture runs before React's change handler (including debounced autosaves).
export const dateBounds = { max: "9999-12-31", onChangeCapture: limitYear };
export const dateTimeBounds = { max: "9999-12-31T23:59", onChangeCapture: limitYear };

export function calendarBounds(type: string | undefined) {
  if (type === "date") return dateBounds;
  if (type === "datetime-local") return dateTimeBounds;
  return {};
}
