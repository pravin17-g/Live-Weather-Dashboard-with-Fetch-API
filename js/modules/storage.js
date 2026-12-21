/**
 * localStorage persistence module.
 * Safely saves and retrieves only the last successfully searched city name.
 * Handles unavailable storage (private mode, quotas, non-browser environments)
 * and corrupted/invalid stored values without throwing.
 */

import { APP_CONFIG } from "../config.js";
import { validateCityInput } from "./validation.js";

/**
 * Checks whether browser localStorage is accessible.
 *
 * @returns {boolean}
 */
export function isStorageAvailable() {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return false;
    }
    const testKey = `${APP_CONFIG.storageKey}:probe`;
    window.localStorage.setItem(testKey, "1");
    window.localStorage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

/**
 * Saves the last successfully searched city name.
 * Never stores API payloads; validates before writing.
 *
 * @param {string} cityName
 * @returns {boolean}
 */
export function saveLastCity(cityName) {
  const validation = validateCityInput(cityName);
  if (!validation.valid) {
    return false;
  }

  if (!isStorageAvailable()) {
    return false;
  }

  try {
    window.localStorage.setItem(APP_CONFIG.storageKey, validation.value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Retrieves the last successfully searched city name.
 * Returns null and cleans up corrupted entries if the stored value is invalid.
 *
 * @returns {string|null}
 */
export function loadLastCity() {
  if (!isStorageAvailable()) {
    return null;
  }

  try {
    const rawValue = window.localStorage.getItem(APP_CONFIG.storageKey);
    if (typeof rawValue !== "string") {
      return null;
    }

    const validation = validateCityInput(rawValue);
    if (!validation.valid) {
      window.localStorage.removeItem(APP_CONFIG.storageKey);
      return null;
    }

    return validation.value;
  } catch {
    return null;
  }
}

/**
 * Clears the stored city entry if storage is available.
 *
 * @returns {boolean}
 */
export function clearLastCity() {
  if (!isStorageAvailable()) {
    return false;
  }

  try {
    window.localStorage.removeItem(APP_CONFIG.storageKey);
    return true;
  } catch {
    return false;
  }
}
