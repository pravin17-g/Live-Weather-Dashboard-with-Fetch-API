/**
 * Centralized WMO Weather Code mapping module.
 * Maps Open-Meteo WMO weather interpretation codes to human-readable labels
 * and local SVG icon filenames inside assets/icons/.
 */

import { APP_CONFIG } from "../config.js";

/**
 * @typedef {object} WeatherDescriptor
 * @property {string} label - Human-readable weather condition label.
 * @property {string} icon - SVG filename inside assets/icons/.
 */

/** @type {WeatherDescriptor} */
export const FALLBACK_WEATHER = Object.freeze({
  label: "Unavailable",
  icon: APP_CONFIG.defaultFallbackIcon,
});

/** @type {Readonly<Record<number, WeatherDescriptor>>} */
export const WMO_WEATHER_CODES = Object.freeze({
  0: Object.freeze({ label: "Clear sky", icon: "clear.svg" }),
  1: Object.freeze({ label: "Mainly clear", icon: "partly-cloudy.svg" }),
  2: Object.freeze({ label: "Partly cloudy", icon: "partly-cloudy.svg" }),
  3: Object.freeze({ label: "Overcast", icon: "cloudy.svg" }),
  45: Object.freeze({ label: "Fog", icon: "fog.svg" }),
  48: Object.freeze({ label: "Depositing rime fog", icon: "fog.svg" }),
  51: Object.freeze({ label: "Light drizzle", icon: "drizzle.svg" }),
  53: Object.freeze({ label: "Moderate drizzle", icon: "drizzle.svg" }),
  55: Object.freeze({ label: "Dense drizzle", icon: "drizzle.svg" }),
  56: Object.freeze({ label: "Light freezing drizzle", icon: "drizzle.svg" }),
  57: Object.freeze({ label: "Dense freezing drizzle", icon: "drizzle.svg" }),
  61: Object.freeze({ label: "Slight rain", icon: "rain.svg" }),
  63: Object.freeze({ label: "Moderate rain", icon: "rain.svg" }),
  65: Object.freeze({ label: "Heavy rain", icon: "rain.svg" }),
  66: Object.freeze({ label: "Light freezing rain", icon: "rain.svg" }),
  67: Object.freeze({ label: "Heavy freezing rain", icon: "rain.svg" }),
  71: Object.freeze({ label: "Slight snowfall", icon: "snow.svg" }),
  73: Object.freeze({ label: "Moderate snowfall", icon: "snow.svg" }),
  75: Object.freeze({ label: "Heavy snowfall", icon: "snow.svg" }),
  77: Object.freeze({ label: "Snow grains", icon: "snow.svg" }),
  80: Object.freeze({ label: "Slight rain showers", icon: "rain.svg" }),
  81: Object.freeze({ label: "Moderate rain showers", icon: "rain.svg" }),
  82: Object.freeze({ label: "Violent rain showers", icon: "rain.svg" }),
  85: Object.freeze({ label: "Slight snow showers", icon: "snow.svg" }),
  86: Object.freeze({ label: "Heavy snow showers", icon: "snow.svg" }),
  95: Object.freeze({ label: "Thunderstorm", icon: "thunderstorm.svg" }),
  96: Object.freeze({ label: "Thunderstorm with slight hail", icon: "thunderstorm.svg" }),
  99: Object.freeze({ label: "Thunderstorm with heavy hail", icon: "thunderstorm.svg" }),
});

/**
 * Returns the readable weather label and SVG icon filename for a WMO code.
 * Guards against null, undefined, empty string, booleans, and unknown codes.
 *
 * @param {number|string|null|undefined} code
 * @returns {WeatherDescriptor}
 */
export function getWeatherCodeInfo(code) {
  if (code === null || code === undefined || code === "" || typeof code === "boolean") {
    return FALLBACK_WEATHER;
  }

  const numericCode = Number(code);
  if (!Number.isInteger(numericCode)) {
    return FALLBACK_WEATHER;
  }

  return Object.prototype.hasOwnProperty.call(WMO_WEATHER_CODES, numericCode)
    ? WMO_WEATHER_CODES[numericCode]
    : FALLBACK_WEATHER;
}
