/**
 * Forecast API module.
 * Fetches current weather and five-day forecast data from the Open-Meteo Forecast API.
 */

import { API_CONFIG, MESSAGES } from "../config.js";
import { validateCityInput } from "../modules/validation.js";
import { WeatherApiError, isAbortError } from "./geocoding.js";

/**
 * Converts a candidate value to a finite number, or null if absent/invalid.
 *
 * @param {unknown} value
 * @returns {number|null}
 */
function toFiniteNumberOrNull(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  return value;
}

/**
 * Safely reads a string unit label with a fallback default.
 *
 * @param {Record<string, unknown>|null} unitsObj
 * @param {string} key
 * @param {string} fallback
 * @returns {string}
 */
function readUnit(unitsObj, key, fallback) {
  if (!unitsObj) {
    return fallback;
  }
  const value = unitsObj[key];
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

/**
 * Builds the Open-Meteo Forecast API URL safely using URLSearchParams.
 *
 * @param {number} lat
 * @param {number} lon
 * @returns {string}
 */
export function buildForecastUrl(lat, lon) {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: API_CONFIG.currentFields.join(","),
    daily: API_CONFIG.dailyFields.join(","),
    forecast_days: String(API_CONFIG.forecastDays),
    timezone: API_CONFIG.timezone,
  });

  return `${API_CONFIG.forecastEndpoint}?${params.toString()}`;
}

/**
 * Normalizes and validates the Open-Meteo Forecast API response payload.
 * Never assumes optional or missing API fields exist.
 *
 * @param {unknown} payload
 * @returns {{
 *   timezone: string,
 *   timezoneAbbreviation: string,
 *   current: {
 *     time: string,
 *     temperature: number|null,
 *     apparentTemperature: number|null,
 *     relativeHumidity: number|null,
 *     isDay: boolean|null,
 *     precipitation: number|null,
 *     weatherCode: number|null,
 *     windSpeed: number|null,
 *   },
 *   currentUnits: {
 *     temperature: string,
 *     apparentTemperature: string,
 *     relativeHumidity: string,
 *     precipitation: string,
 *     windSpeed: string,
 *   },
 *   daily: Array<{
 *     date: string,
 *     weatherCode: number|null,
 *     tempMax: number|null,
 *     tempMin: number|null,
 *     precipitationProbability: number|null,
 *   }>,
 *   dailyUnits: {
 *     tempMax: string,
 *     tempMin: string,
 *     precipitationProbability: string,
 *   }
 * }}
 */
export function normalizeWeatherResponse(payload) {
  if (!payload || typeof payload !== "object") {
    throw new WeatherApiError(MESSAGES.invalidResponse, "INVALID_DATA");
  }

  const root = /** @type {Record<string, unknown>} */ (payload);
  const rawCurrent = root.current;
  if (!rawCurrent || typeof rawCurrent !== "object") {
    throw new WeatherApiError(MESSAGES.invalidResponse, "INVALID_DATA");
  }

  const currentObj = /** @type {Record<string, unknown>} */ (rawCurrent);
  const temperature = toFiniteNumberOrNull(currentObj.temperature_2m);
  if (temperature === null) {
    throw new WeatherApiError(MESSAGES.invalidResponse, "INVALID_DATA");
  }

  const isDayRaw = currentObj.is_day;
  const isDay = isDayRaw === 1 ? true : isDayRaw === 0 ? false : null;

  const currentUnitsObj =
    root.current_units && typeof root.current_units === "object"
      ? /** @type {Record<string, unknown>} */ (root.current_units)
      : null;

  const dailyUnitsObj =
    root.daily_units && typeof root.daily_units === "object"
      ? /** @type {Record<string, unknown>} */ (root.daily_units)
      : null;

  /** @type {Array<{ date: string, weatherCode: number|null, tempMax: number|null, tempMin: number|null, precipitationProbability: number|null }>} */
  const daily = [];

  if (root.daily && typeof root.daily === "object") {
    const dailyObj = /** @type {Record<string, unknown>} */ (root.daily);
    const dates = Array.isArray(dailyObj.time) ? dailyObj.time : [];
    const weatherCodes = Array.isArray(dailyObj.weather_code) ? dailyObj.weather_code : [];
    const maxTemps = Array.isArray(dailyObj.temperature_2m_max) ? dailyObj.temperature_2m_max : [];
    const minTemps = Array.isArray(dailyObj.temperature_2m_min) ? dailyObj.temperature_2m_min : [];
    const precipProbs = Array.isArray(dailyObj.precipitation_probability_max)
      ? dailyObj.precipitation_probability_max
      : [];

    const dayCount = Math.min(dates.length, API_CONFIG.forecastDays);
    for (let i = 0; i < dayCount; i += 1) {
      const dateStr = typeof dates[i] === "string" ? dates[i].trim() : "";
      if (!dateStr) {
        continue;
      }

      daily.push({
        date: dateStr,
        weatherCode: toFiniteNumberOrNull(weatherCodes[i]),
        tempMax: toFiniteNumberOrNull(maxTemps[i]),
        tempMin: toFiniteNumberOrNull(minTemps[i]),
        precipitationProbability: toFiniteNumberOrNull(precipProbs[i]),
      });
    }
  }

  return {
    timezone: typeof root.timezone === "string" ? root.timezone : "",
    timezoneAbbreviation:
      typeof root.timezone_abbreviation === "string" ? root.timezone_abbreviation : "",
    current: {
      time: typeof currentObj.time === "string" ? currentObj.time : "",
      temperature,
      apparentTemperature: toFiniteNumberOrNull(currentObj.apparent_temperature),
      relativeHumidity: toFiniteNumberOrNull(currentObj.relative_humidity_2m),
      isDay,
      precipitation: toFiniteNumberOrNull(currentObj.precipitation),
      weatherCode: toFiniteNumberOrNull(currentObj.weather_code),
      windSpeed: toFiniteNumberOrNull(currentObj.wind_speed_10m),
    },
    currentUnits: {
      temperature: readUnit(currentUnitsObj, "temperature_2m", "°C"),
      apparentTemperature: readUnit(currentUnitsObj, "apparent_temperature", "°C"),
      relativeHumidity: readUnit(currentUnitsObj, "relative_humidity_2m", "%"),
      precipitation: readUnit(currentUnitsObj, "precipitation", "mm"),
      windSpeed: readUnit(currentUnitsObj, "wind_speed_10m", "km/h"),
    },
    daily,
    dailyUnits: {
      tempMax: readUnit(dailyUnitsObj, "temperature_2m_max", "°C"),
      tempMin: readUnit(dailyUnitsObj, "temperature_2m_min", "°C"),
      precipitationProbability: readUnit(dailyUnitsObj, "precipitation_probability_max", "%"),
    },
  };
}

/**
 * Fetches current weather conditions and five-day forecast data for coordinates.
 *
 * @param {number} lat - Latitude between -90 and 90.
 * @param {number} lon - Longitude between -180 and 180.
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<ReturnType<typeof normalizeWeatherResponse>>}
 */
export async function getWeather(lat, lon, options = {}) {
  const latitude = Number(lat);
  const longitude = Number(lon);

  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    throw new WeatherApiError(MESSAGES.invalidResponse, "VALIDATION");
  }

  const url = buildForecastUrl(latitude, longitude);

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

  return normalizeWeatherResponse(payload);
}

/**
 * Builds the FastAPI backend weather endpoint URL safely.
 *
 * @param {string} cityName
 * @param {string} [baseUrl]
 * @returns {string}
 */
export function buildBackendWeatherUrl(cityName, baseUrl = API_CONFIG.backendBaseUrl) {
  const cleanBase = String(baseUrl ?? "").trim().replace(/\/+$/, "");
  const query = `city=${encodeURIComponent(String(cityName ?? "").trim())}`;
  return `${cleanBase}${API_CONFIG.weatherPath}?${query}`;
}

/**
 * Extracts a safe error object from a FastAPI JSON error envelope.
 *
 * @param {unknown} payload
 * @returns {{ code: string, message: string }}
 */
function readBackendError(payload) {
  if (payload && typeof payload === "object") {
    const err = /** @type {Record<string, unknown>} */ (payload).error;
    if (err && typeof err === "object") {
      const rec = /** @type {Record<string, unknown>} */ (err);
      return {
        code: typeof rec.code === "string" ? rec.code : "",
        message: typeof rec.message === "string" ? rec.message : "",
      };
    }
  }
  return { code: "", message: "" };
}

/**
 * Normalizes the FastAPI GET /api/weather response into the shape expected by
 * existing UI renderers (renderCurrentWeather / renderForecast).
 *
 * @param {unknown} payload
 * @returns {{
 *   city: { name: string, country: string, admin1: string, latitude: number, longitude: number, timezone: string },
 *   weatherData: ReturnType<typeof normalizeWeatherResponse>,
 * }}
 */
export function normalizeBackendWeatherResponse(payload) {
  if (!payload || typeof payload !== "object") {
    throw new WeatherApiError(MESSAGES.invalidResponse, "INVALID_DATA");
  }

  const root = /** @type {Record<string, unknown>} */ (payload);
  const rawCity = root.city;
  const rawCurrent = root.current;
  if (!rawCity || typeof rawCity !== "object" || !rawCurrent || typeof rawCurrent !== "object") {
    throw new WeatherApiError(MESSAGES.invalidResponse, "INVALID_DATA");
  }

  const cityObj = /** @type {Record<string, unknown>} */ (rawCity);
  const currentObj = /** @type {Record<string, unknown>} */ (rawCurrent);

  const cityName = typeof cityObj.name === "string" ? cityObj.name.trim() : "";
  const latitude = toFiniteNumberOrNull(cityObj.latitude);
  const longitude = toFiniteNumberOrNull(cityObj.longitude);
  const temperature = toFiniteNumberOrNull(currentObj.temperature);

  if (
    !cityName ||
    latitude === null ||
    latitude < -90 ||
    latitude > 90 ||
    longitude === null ||
    longitude < -180 ||
    longitude > 180 ||
    temperature === null
  ) {
    throw new WeatherApiError(MESSAGES.invalidResponse, "INVALID_DATA");
  }

  const currentUnitsObj =
    root.current_units && typeof root.current_units === "object"
      ? /** @type {Record<string, unknown>} */ (root.current_units)
      : null;

  const dailyUnitsObj =
    root.daily_units && typeof root.daily_units === "object"
      ? /** @type {Record<string, unknown>} */ (root.daily_units)
      : null;

  /** @type {Array<{ date: string, weatherCode: number|null, tempMax: number|null, tempMin: number|null, precipitationProbability: number|null }>} */
  const daily = [];
  if (Array.isArray(root.daily)) {
    for (const item of root.daily.slice(0, API_CONFIG.forecastDays)) {
      if (!item || typeof item !== "object") {
        continue;
      }
      const entry = /** @type {Record<string, unknown>} */ (item);
      const dateStr = typeof entry.date === "string" ? entry.date.trim() : "";
      if (!dateStr) {
        continue;
      }
      daily.push({
        date: dateStr,
        weatherCode: toFiniteNumberOrNull(entry.weather_code),
        tempMax: toFiniteNumberOrNull(entry.temp_max),
        tempMin: toFiniteNumberOrNull(entry.temp_min),
        precipitationProbability: toFiniteNumberOrNull(entry.precipitation_probability),
      });
    }
  }

  return {
    city: {
      name: cityName,
      country: typeof cityObj.country === "string" ? cityObj.country.trim() : "",
      admin1: typeof cityObj.admin1 === "string" ? cityObj.admin1.trim() : "",
      latitude,
      longitude,
      timezone: typeof cityObj.timezone === "string" ? cityObj.timezone.trim() : "",
    },
    weatherData: {
      timezone: typeof root.timezone === "string" ? root.timezone : "",
      timezoneAbbreviation:
        typeof root.timezone_abbreviation === "string" ? root.timezone_abbreviation : "",
      current: {
        time: typeof currentObj.time === "string" ? currentObj.time : "",
        temperature,
        apparentTemperature: toFiniteNumberOrNull(currentObj.apparent_temperature),
        relativeHumidity: toFiniteNumberOrNull(currentObj.relative_humidity),
        isDay: typeof currentObj.is_day === "boolean" ? currentObj.is_day : null,
        precipitation: toFiniteNumberOrNull(currentObj.precipitation),
        weatherCode: toFiniteNumberOrNull(currentObj.weather_code),
        windSpeed: toFiniteNumberOrNull(currentObj.wind_speed),
      },
      currentUnits: {
        temperature: readUnit(currentUnitsObj, "temperature", "°C"),
        apparentTemperature: readUnit(currentUnitsObj, "apparent_temperature", "°C"),
        relativeHumidity: readUnit(currentUnitsObj, "relative_humidity", "%"),
        precipitation: readUnit(currentUnitsObj, "precipitation", "mm"),
        windSpeed: readUnit(currentUnitsObj, "wind_speed", "km/h"),
      },
      daily,
      dailyUnits: {
        tempMax: readUnit(dailyUnitsObj, "temp_max", "°C"),
        tempMin: readUnit(dailyUnitsObj, "temp_min", "°C"),
        precipitationProbability: readUnit(dailyUnitsObj, "precipitation_probability", "%"),
      },
    },
  };
}

/**
 * Fetches normalized city weather and five-day forecast from the FastAPI backend.
 *
 * @param {string} rawCity
 * @param {{ signal?: AbortSignal, timeoutMs?: number, baseUrl?: string }} [options]
 * @returns {Promise<ReturnType<typeof normalizeBackendWeatherResponse>>}
 */
export async function fetchWeatherByCity(rawCity, options = {}) {
  const validation = validateCityInput(rawCity);
  if (!validation.valid) {
    throw new WeatherApiError(validation.message, "VALIDATION");
  }

  const url = buildBackendWeatherUrl(validation.value, options.baseUrl);
  const timeoutMs =
    typeof options.timeoutMs === "number" && options.timeoutMs > 0
      ? options.timeoutMs
      : API_CONFIG.requestTimeoutMs;

  const canAbort = typeof AbortController === "function";
  const timeoutController = canAbort ? new AbortController() : null;
  let timedOut = false;

  const onCallerAbort = () => {
    timeoutController?.abort();
  };

  if (options.signal && timeoutController) {
    if (options.signal.aborted) {
      const abortErr = new Error("Aborted");
      abortErr.name = "AbortError";
      throw abortErr;
    }
    options.signal.addEventListener("abort", onCallerAbort, { once: true });
  }

  const timerId = timeoutController
    ? setTimeout(() => {
        timedOut = true;
        timeoutController.abort();
      }, timeoutMs)
    : undefined;

  try {
    /** @type {Response} */
    let response;
    try {
      response = await fetch(url, {
        method: "GET",
        signal: timeoutController ? timeoutController.signal : options.signal,
        headers: {
          Accept: "application/json",
        },
      });
    } catch (error) {
      if (timedOut) {
        throw new WeatherApiError(MESSAGES.timeoutError, "TIMEOUT");
      }
      if (isAbortError(error)) {
        throw error;
      }
      throw new WeatherApiError(MESSAGES.networkError, "NETWORK");
    }

    /** @type {unknown} */
    let payload = null;
    try {
      payload = await response.json();
    } catch (error) {
      if (timedOut) {
        throw new WeatherApiError(MESSAGES.timeoutError, "TIMEOUT");
      }
      if (isAbortError(error)) {
        throw error;
      }
      if (response.ok) {
        throw new WeatherApiError(MESSAGES.invalidResponse, "INVALID_DATA");
      }
    }

    if (!response.ok) {
      const backendErr = readBackendError(payload);
      if (response.status === 404 || backendErr.code === "CITY_NOT_FOUND") {
        throw new WeatherApiError(backendErr.message || MESSAGES.cityNotFound, "NOT_FOUND", 404);
      }
      if (response.status === 400 || backendErr.code === "INVALID_CITY") {
        throw new WeatherApiError(backendErr.message || MESSAGES.emptyInput, "VALIDATION", 400);
      }
      if (response.status === 504 || backendErr.code === "WEATHER_API_TIMEOUT") {
        throw new WeatherApiError(backendErr.message || MESSAGES.timeoutError, "TIMEOUT", 504);
      }
      if (backendErr.code === "INVALID_WEATHER_RESPONSE") {
        throw new WeatherApiError(
          backendErr.message || MESSAGES.invalidResponse,
          "INVALID_DATA",
          response.status
        );
      }
      throw new WeatherApiError(
        backendErr.message || MESSAGES.apiError,
        "HTTP",
        response.status
      );
    }

    return normalizeBackendWeatherResponse(payload);
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
    if (options.signal) {
      options.signal.removeEventListener("abort", onCallerAbort);
    }
  }
}
