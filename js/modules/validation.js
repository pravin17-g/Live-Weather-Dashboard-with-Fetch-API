/**
 * Input validation and debounce utilities.
 * Prevents blank or malformed submissions and avoids calling APIs on every keystroke.
 */

import { APP_CONFIG, MESSAGES } from "../config.js";

const VALID_CITY_PATTERN = /^[\p{L}\p{M}\s.,'\-()]+$/u;
const HAS_LETTER_PATTERN = /\p{L}/u;

/**
 * Validates and trims a city search string without triggering network requests.
 * Supports international city names (e.g., "São Paulo", "Zürich", "St. John's").
 *
 * @param {string} rawInput
 * @returns {{ valid: boolean, value: string, message: string }}
 */
export function validateCityInput(rawInput) {
  const value = String(rawInput ?? "").trim().replace(/\s+/g, " ");

  if (!value) {
    return {
      valid: false,
      value: "",
      message: MESSAGES.emptyInput,
    };
  }

  if (value.length > APP_CONFIG.maxCityLength) {
    return {
      valid: false,
      value,
      message: MESSAGES.tooLongInput,
    };
  }

  if (!VALID_CITY_PATTERN.test(value) || !HAS_LETTER_PATTERN.test(value)) {
    return {
      valid: false,
      value,
      message: MESSAGES.invalidChars,
    };
  }

  return {
    valid: true,
    value,
    message: "",
  };
}

/**
 * Creates a debounced wrapper around a callback function.
 *
 * @template {(...args: any[]) => void} T
 * @param {T} fn
 * @param {number} delayMs
 * @returns {(...args: Parameters<T>) => void}
 */
export function debounce(fn, delayMs) {
  const safeDelay = Number.isFinite(delayMs) && delayMs >= 0 ? delayMs : 0;
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let timeoutId;

  return (...args) => {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
    timeoutId = setTimeout(() => {
      timeoutId = undefined;
      fn(...args);
    }, safeDelay);
  };
}
