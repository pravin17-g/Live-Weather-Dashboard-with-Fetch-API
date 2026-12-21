/**
 * Five-day forecast renderer module.
 * Dynamically renders up to five forecast cards (or an accessible empty state)
 * using safe DOM creation and textContent (zero innerHTML).
 */

import { MESSAGES } from "../config.js";
import { getWeatherCodeInfo } from "../modules/weather-codes.js";
import { formatForecastWeekday, formatShortDate } from "../modules/date-utils.js";
import { createWeatherIconElement } from "./render-icons.js";

/**
 * Formats a temperature reading cleanly with fallback for missing values.
 *
 * @param {number|null|undefined} value
 * @param {string} unit
 * @returns {string}
 */
function formatTemp(value, unit) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  return `${Math.round(value)}${unit}`;
}

/**
 * Builds a single forecast day card element.
 *
 * @param {{
 *   date: string,
 *   weatherCode: number|null,
 *   tempMax: number|null,
 *   tempMin: number|null,
 *   precipitationProbability: number|null,
 * }} day
 * @param {number} index
 * @param {{ tempMax: string, tempMin: string, precipitationProbability: string }} units
 * @returns {HTMLElement}
 */
function createForecastCard(day, index, units) {
  const condition = getWeatherCodeInfo(day.weatherCode);
  const weekdayLabel = formatForecastWeekday(day.date, index);
  const shortDateLabel = formatShortDate(day.date);

  const card = document.createElement("article");
  card.className = "forecast-card";

  // Day & date
  const dayGroup = document.createElement("div");
  dayGroup.className = "forecast-day-group";

  const dayEl = document.createElement("h3");
  dayEl.className = "forecast-day";
  dayEl.textContent = weekdayLabel;

  const dateEl = document.createElement("p");
  dateEl.className = "forecast-date";
  dateEl.textContent = shortDateLabel || day.date;

  dayGroup.append(dayEl, dateEl);

  // Icon
  const iconWrap = document.createElement("div");
  iconWrap.className = "forecast-icon-wrap";
  iconWrap.append(createWeatherIconElement(condition.icon, condition.label, 52));

  // Description
  const conditionEl = document.createElement("p");
  conditionEl.className = "forecast-condition";
  conditionEl.textContent = condition.label;

  // High / Low temperatures
  const tempsEl = document.createElement("div");
  tempsEl.className = "forecast-temps";

  const maxEl = document.createElement("span");
  maxEl.className = "forecast-temp-max";
  maxEl.textContent = formatTemp(day.tempMax, units.tempMax);
  maxEl.setAttribute("aria-label", `High ${maxEl.textContent}`);

  const minEl = document.createElement("span");
  minEl.className = "forecast-temp-min";
  minEl.textContent = formatTemp(day.tempMin, units.tempMin);
  minEl.setAttribute("aria-label", `Low ${minEl.textContent}`);

  tempsEl.append(maxEl, minEl);
  card.append(dayGroup, iconWrap, conditionEl, tempsEl);

  // Optional precipitation probability badge
  if (
    typeof day.precipitationProbability === "number" &&
    Number.isFinite(day.precipitationProbability)
  ) {
    const precipEl = document.createElement("p");
    precipEl.className = "forecast-precip";
    const pct = `${Math.round(day.precipitationProbability)}${units.precipitationProbability}`;
    precipEl.textContent = `Rain ${pct}`;
    precipEl.setAttribute("aria-label", `Precipitation probability ${pct}`);
    card.append(precipEl);
  }

  return card;
}

/**
 * Renders the five-day forecast section dynamically.
 * Handles unavailable or empty forecast arrays gracefully without crashing.
 *
 * @param {HTMLElement|null} section
 * @param {HTMLElement|null} grid
 * @param {ReturnType<import("../api/weather.js").normalizeWeatherResponse>} weatherData
 */
export function renderForecast(section, grid, weatherData) {
  if (!section || !grid) {
    return;
  }

  const daily = Array.isArray(weatherData?.daily) ? weatherData.daily.slice(0, 5) : [];
  const units = {
    tempMax: weatherData?.dailyUnits?.tempMax ?? "°C",
    tempMin: weatherData?.dailyUnits?.tempMin ?? "°C",
    precipitationProbability: weatherData?.dailyUnits?.precipitationProbability ?? "%",
  };

  if (daily.length === 0) {
    const emptyCard = document.createElement("p");
    emptyCard.className = "forecast-empty-card";
    emptyCard.setAttribute("role", "status");
    emptyCard.textContent = MESSAGES.emptyForecast;
    grid.replaceChildren(emptyCard);
    section.hidden = false;
    return;
  }

  const subtitleEl = section.querySelector("#forecast-subtitle");
  if (subtitleEl) {
    subtitleEl.textContent = `Daily high and low temperatures in ${units.tempMax}`;
  }

  const cards = daily.map((day, index) => createForecastCard(day, index, units));
  grid.replaceChildren(...cards);
  section.hidden = false;
}

/**
 * Clears and hides the forecast section.
 *
 * @param {HTMLElement|null} section
 * @param {HTMLElement|null} grid
 */
export function clearForecast(section, grid) {
  if (grid) {
    grid.replaceChildren();
  }
  if (section) {
    section.hidden = true;
  }
}
