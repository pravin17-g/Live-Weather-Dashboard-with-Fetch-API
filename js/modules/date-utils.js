/**
 * Date and time formatting utilities.
 * Parses Open-Meteo date and local datetime strings without unintended UTC
 * shifting, uses toLocaleDateString()/toLocaleTimeString(), and handles
 * invalid dates safely.
 */

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATETIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Parses a date or Open-Meteo local datetime string safely into a Date instance.
 * Date-only strings ("YYYY-MM-DD") and timezone-less datetimes ("YYYY-MM-DDTHH:mm")
 * are constructed using local calendar fields to avoid UTC day-shift bugs.
 *
 * @param {string|number|Date|null|undefined} value
 * @returns {Date|null}
 */
export function parseSafeDate(value) {
  if (!value) {
    return null;
  }

  if (value instanceof Date) {
    const copy = new Date(value.getTime());
    return Number.isNaN(copy.getTime()) ? null : copy;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    const dateOnlyMatch = DATE_ONLY_PATTERN.exec(trimmed);
    if (dateOnlyMatch) {
      const year = Number(dateOnlyMatch[1]);
      const month = Number(dateOnlyMatch[2]);
      const day = Number(dateOnlyMatch[3]);
      const parsed = new Date(year, month - 1, day);
      if (
        parsed.getFullYear() === year &&
        parsed.getMonth() === month - 1 &&
        parsed.getDate() === day
      ) {
        return parsed;
      }
      return null;
    }

    const dateTimeMatch = LOCAL_DATETIME_PATTERN.exec(trimmed);
    if (dateTimeMatch) {
      const year = Number(dateTimeMatch[1]);
      const month = Number(dateTimeMatch[2]);
      const day = Number(dateTimeMatch[3]);
      const hour = Number(dateTimeMatch[4]);
      const minute = Number(dateTimeMatch[5]);
      const second = Number(dateTimeMatch[6] ?? "0");
      const parsed = new Date(year, month - 1, day, hour, minute, second);
      if (
        parsed.getFullYear() === year &&
        parsed.getMonth() === month - 1 &&
        parsed.getDate() === day
      ) {
        return parsed;
      }
      return null;
    }
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Formats an ISO date string into a short localized date label (e.g., "Dec 21").
 *
 * @param {string|null|undefined} dateString
 * @returns {string}
 */
export function formatShortDate(dateString) {
  const date = parseSafeDate(dateString);
  if (!date) {
    return "";
  }
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

/**
 * Formats an ISO date string into a forecast weekday label.
 *
 * @param {string|null|undefined} dateString
 * @param {number} [index=-1]
 * @returns {string}
 */
export function formatForecastWeekday(dateString, index = -1) {
  if (index === 0) {
    return "Today";
  }
  const date = parseSafeDate(dateString);
  if (!date) {
    return "Upcoming";
  }
  return date.toLocaleDateString(undefined, { weekday: "short" });
}

/**
 * Formats local weather date and time safely for display.
 * Example: "Monday, December 21 · 02:30 PM GMT"
 *
 * @param {string|null|undefined} dateTimeString
 * @param {string} [timezoneAbbreviation=""]
 * @returns {string}
 */
export function formatLocalDateTime(dateTimeString, timezoneAbbreviation = "") {
  const date = parseSafeDate(dateTimeString);
  if (!date) {
    return "";
  }

  const formattedDate = date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  const hasTimeComponent =
    typeof dateTimeString === "string" && dateTimeString.includes("T");

  if (!hasTimeComponent) {
    return formattedDate;
  }

  const formattedTime = date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });

  const tzSuffix =
    typeof timezoneAbbreviation === "string" && timezoneAbbreviation.trim()
      ? ` ${timezoneAbbreviation.trim()}`
      : "";

  return `${formattedDate} · ${formattedTime}${tzSuffix}`;
}
