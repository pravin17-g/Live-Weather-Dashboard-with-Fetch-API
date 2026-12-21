/**
 * Weather SVG icon renderer module (Phase 03 full integration).
 * Creates safe <img> elements referencing local SVG assets in assets/icons/.
 */

import { APP_CONFIG } from "../config.js";

const ALLOWED_ICONS = new Set([
  "clear.svg",
  "partly-cloudy.svg",
  "cloudy.svg",
  "fog.svg",
  "drizzle.svg",
  "rain.svg",
  "snow.svg",
  "thunderstorm.svg",
]);

/**
 * Resolves a safe local SVG icon path.
 *
 * @param {string} iconFileName
 * @returns {string}
 */
export function resolveWeatherIconPath(iconFileName) {
  const fileName = ALLOWED_ICONS.has(iconFileName)
    ? iconFileName
    : APP_CONFIG.defaultFallbackIcon;
  return `${APP_CONFIG.iconBasePath}${fileName}`;
}

/**
 * Builds an accessible weather icon <img> element without innerHTML.
 *
 * @param {string} iconFileName
 * @param {string} altText
 * @param {number} [size=64]
 * @returns {HTMLImageElement}
 */
export function createWeatherIconElement(iconFileName, altText, size = 64) {
  const img = document.createElement("img");
  img.src = resolveWeatherIconPath(iconFileName);
  img.alt = altText;
  img.width = size;
  img.height = size;
  img.loading = "eager";
  img.decoding = "async";
  return img;
}
