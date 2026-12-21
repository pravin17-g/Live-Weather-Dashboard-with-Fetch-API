/**
 * Geocoding API module.
 * Resolves a city name to coordinates using the Open-Meteo Geocoding API.
 */

import { API_CONFIG, MESSAGES } from "../config.js";
import { validateCityInput } from "../modules/validation.js";

/**
 * Custom error class representing geocoding and weather API failures.
 */
export class WeatherApiError extends Error {
  /**
   * @param {string} message - User-friendly error message.
   * @param {"NOT_FOUND"|"NETWORK"|"TIMEOUT"|"HTTP"|"INVALID_DATA"|"VALIDATION"} code
   * @param {number} [status] - Optional HTTP status code.
   */
  constructor(message, code = "HTTP", status) {
    super(message);
    this.name = "WeatherApiError";
    this.code = code;
    this.status = status;
  }
}

/**
 * Detects AbortError instances thrown when an overlapping request is cancelled.
 *
 * @param {unknown} error
 * @returns {boolean}
 */
export function isAbortError(error) {
  return error instanceof Error && error.name === "AbortError";
}

/**
 * Builds the Open-Meteo Geocoding endpoint URL safely with encodeURIComponent().
 *
 * @param {string} cityName
 * @returns {string}
 */
export function buildGeocodingUrl(cityName) {
  const trimmed = String(cityName ?? "").trim();
  const params = [
    `name=${encodeURIComponent(trimmed)}`,
    `count=${encodeURIComponent(String(API_CONFIG.geocodingCount))}`,
    `language=${encodeURIComponent(API_CONFIG.geocodingLanguage)}`,
    `format=${encodeURIComponent(API_CONFIG.geocodingFormat)}`,
  ].join("&");

  return `${API_CONFIG.geocodingEndpoint}?${params}`;
}

/**
 * Normalizes and validates a single geocoding result entry.
 *
 * @param {unknown} rawResult
 * @returns {{ name: string, country: string, admin1: string, latitude: number, longitude: number, timezone: string }|null}
 */
function normalizeCityResult(rawResult) {
  if (!rawResult || typeof rawResult !== "object") {
    return null;
  }

  const record = /** @type {Record<string, unknown>} */ (rawResult);
  const name = typeof record.name === "string" ? record.name.trim() : "";
  const country = typeof record.country === "string" ? record.country.trim() : "";
  const admin1 = typeof record.admin1 === "string" ? record.admin1.trim() : "";
  const timezone = typeof record.timezone === "string" ? record.timezone.trim() : "";
  const latitude = typeof record.latitude === "number" ? record.latitude : Number.NaN;
  const longitude = typeof record.longitude === "number" ? record.longitude : Number.NaN;

  if (
    !name ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }

  return {
    name,
    country,
    admin1,
    latitude,
    longitude,
    timezone,
  };
}

/**
 * Finds the top matching city using the Open-Meteo Geocoding API.
 *
 * @param {string} name - Raw city name entered by the user.
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<{ name: string, country: string, admin1: string, latitude: number, longitude: number, timezone: string }>}
 */
export async function findCity(name, options = {}) {
  const validation = validateCityInput(name);
  if (!validation.valid) {
    throw new WeatherApiError(validation.message, "VALIDATION");
  }

  const url = buildGeocodingUrl(validation.value);

  /** @type {Response} */
  let response;
  try {
    response = await fetch(url, {
      method: "GET",
      signal: options.signal,
      headers: {
        Accept: "application/json",
      },
    });
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new WeatherApiError(MESSAGES.networkError, "NETWORK");
  }

  if (!response.ok) {
    throw new WeatherApiError(MESSAGES.apiError, "HTTP", response.status);
  }

  /** @type {unknown} */
  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new WeatherApiError(MESSAGES.invalidResponse, "INVALID_DATA");
  }

  if (!payload || typeof payload !== "object") {
    throw new WeatherApiError(MESSAGES.invalidResponse, "INVALID_DATA");
  }

  const results = /** @type {Record<string, unknown>} */ (payload).results;
  if (!Array.isArray(results) || results.length === 0) {
    throw new WeatherApiError(MESSAGES.cityNotFound, "NOT_FOUND");
  }

  const city = normalizeCityResult(results[0]);
  if (!city) {
    throw new WeatherApiError(MESSAGES.invalidResponse, "INVALID_DATA");
  }

  return city;
}
