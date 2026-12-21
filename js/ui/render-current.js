/**
 * Current weather renderer module.
 * Builds and updates the current weather hero card safely using DOM APIs
 * and textContent (zero innerHTML).
 */

import { getWeatherCodeInfo } from "../modules/weather-codes.js";
import { formatLocalDateTime } from "../modules/date-utils.js";
import { createWeatherIconElement } from "./render-icons.js";

/**
 * Formats a numeric value with its unit, returning "—" when unavailable.
 *
 * @param {number|null|undefined} value
 * @param {string} unit
 * @param {number} [decimals=0]
 * @returns {string}
 */
function formatMetric(value, unit, decimals = 0) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  const formatted = decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
  const needsSpace = unit === "km/h" || unit === "mm";
  return `${formatted}${needsSpace ? " " : ""}${unit}`;
}

/**
 * Formats precipitation cleanly (shows 0 mm or 1 decimal place for measurable rain).
 *
 * @param {number|null|undefined} value
 * @param {string} unit
 * @returns {string}
 */
function formatPrecipitation(value, unit) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  const formatted = value === 0 ? "0" : value.toFixed(1);
  return `${formatted} ${unit}`;
}

/**
 * Builds one metric tile inside the current weather grid.
 *
 * @param {string} label
 * @param {string} value
 * @returns {HTMLDivElement}
 */
function createMetricCard(label, value) {
  const card = document.createElement("div");
  card.className = "metric-card";

  const labelEl = document.createElement("span");
  labelEl.className = "metric-label";
  labelEl.textContent = label;

  const valueEl = document.createElement("span");
  valueEl.className = "metric-value";
  valueEl.textContent = value;

  card.append(labelEl, valueEl);
  return card;
}

/**
 * Builds a clean secondary location line (region/admin1 and country).
 *
 * @param {{ name?: string, admin1?: string, country?: string }} city
 * @returns {string}
 */
function formatLocationSubtitle(city) {
  const parts = [];
  const cityName = typeof city.name === "string" ? city.name.trim().toLowerCase() : "";
  const admin1 = typeof city.admin1 === "string" ? city.admin1.trim() : "";
  const country = typeof city.country === "string" ? city.country.trim() : "";

  if (admin1 && admin1.toLowerCase() !== cityName) {
    parts.push(admin1);
  }
  if (country) {
    parts.push(country);
  }

  return parts.join(", ");
}

/**
 * Renders current weather data inside the provided container element.
 *
 * @param {HTMLElement|null} container
 * @param {{ name: string, country?: string, admin1?: string }} city
 * @param {ReturnType<import("../api/weather.js").normalizeWeatherResponse>} weatherData
 */
export function renderCurrentWeather(container, city, weatherData) {
  if (!container || !city || !weatherData || !weatherData.current) {
    clearCurrentWeather(container);
    return;
  }

  const { current, currentUnits, timezoneAbbreviation } = weatherData;
  const units = {
    temperature: currentUnits?.temperature ?? "°C",
    apparentTemperature: currentUnits?.apparentTemperature ?? "°C",
    relativeHumidity: currentUnits?.relativeHumidity ?? "%",
    windSpeed: currentUnits?.windSpeed ?? "km/h",
    precipitation: currentUnits?.precipitation ?? "mm",
  };

  const condition = getWeatherCodeInfo(current.weatherCode);
  const localDateText = formatLocalDateTime(current.time, timezoneAbbreviation);
  const locationSubtitle = formatLocationSubtitle(city);

  container.classList.toggle("current-weather-section--night", current.isDay === false);

  const grid = document.createElement("div");
  grid.className = "current-weather-grid";

  // Primary column: location + icon + hero temperature
  const primary = document.createElement("div");
  primary.className = "current-primary";

  const locationBlock = document.createElement("div");
  locationBlock.className = "current-location-block";

  const eyebrow = document.createElement("p");
  eyebrow.className = "current-eyebrow";
  eyebrow.textContent = current.isDay === false ? "Current Weather · Night" : "Current Weather";

  const cityHeading = document.createElement("h2");
  cityHeading.id = "current-city";
  cityHeading.className = "current-city";
  cityHeading.textContent = city.name || "Selected Location";

  locationBlock.append(eyebrow, cityHeading);

  if (locationSubtitle) {
    const countryEl = document.createElement("p");
    countryEl.className = "current-country";
    countryEl.textContent = locationSubtitle;
    locationBlock.append(countryEl);
  }

  if (localDateText) {
    const dateTimeEl = document.createElement("p");
    dateTimeEl.className = "current-datetime";
    dateTimeEl.textContent = localDateText;
    locationBlock.append(dateTimeEl);
  }

  const tempRow = document.createElement("div");
  tempRow.className = "current-temp-row";

  const iconFrame = document.createElement("div");
  iconFrame.className = "current-icon-frame";
  iconFrame.append(createWeatherIconElement(condition.icon, condition.label, 78));

  const tempMeta = document.createElement("div");
  tempMeta.className = "current-temp-meta";

  const tempEl = document.createElement("p");
  tempEl.className = "current-temp";
  tempEl.textContent = formatMetric(current.temperature, units.temperature);

  const conditionEl = document.createElement("p");
  conditionEl.className = "current-condition";
  conditionEl.textContent = condition.label;

  tempMeta.append(tempEl, conditionEl);
  tempRow.append(iconFrame, tempMeta);
  primary.append(locationBlock, tempRow);

  // Secondary column: four atmospheric metrics
  const metricsGrid = document.createElement("div");
  metricsGrid.className = "metrics-grid";
  metricsGrid.setAttribute("aria-label", "Current atmospheric details");
  metricsGrid.append(
    createMetricCard("Feels Like", formatMetric(current.apparentTemperature, units.apparentTemperature)),
    createMetricCard("Humidity", formatMetric(current.relativeHumidity, units.relativeHumidity)),
    createMetricCard("Wind Speed", formatMetric(current.windSpeed, units.windSpeed, 1)),
    createMetricCard("Precipitation", formatPrecipitation(current.precipitation, units.precipitation))
  );

  grid.append(primary, metricsGrid);
  container.replaceChildren(grid);
  container.hidden = false;
}

/**
 * Clears and hides the current weather section.
 *
 * @param {HTMLElement|null} container
 */
export function clearCurrentWeather(container) {
  if (!container) {
    return;
  }
  container.replaceChildren();
  container.classList.remove("current-weather-section--night");
  container.hidden = true;
}
