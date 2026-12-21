/**
 * Application entry point and orchestration controller.
 * Wires form submission, debounced input validation (without keystroke API calls),
 * Open-Meteo geocoding & forecast orchestration, stale-response protection via
 * AbortController + request ID, localStorage persistence/restoration, and UI states.
 */

import { APP_CONFIG, MESSAGES } from "./config.js";
import { findCity, WeatherApiError, isAbortError } from "./api/geocoding.js";
import { getWeather } from "./api/weather.js";
import { validateCityInput, debounce } from "./modules/validation.js";
import { loadLastCity, saveLastCity } from "./modules/storage.js";
import { renderCurrentWeather, clearCurrentWeather } from "./ui/render-current.js";
import { renderForecast, clearForecast } from "./ui/render-forecast.js";
import {
  setValidationMessage,
  showInitialState,
  showLoadingState,
  showErrorState,
  hideStatus,
  updateHeaderLocation,
  setSearchButtonLoading,
} from "./ui/render-status.js";

/**
 * Collects required DOM references safely.
 */
function getElements() {
  return {
    form: /** @type {HTMLFormElement|null} */ (document.getElementById("search-form")),
    input: /** @type {HTMLInputElement|null} */ (document.getElementById("city-input")),
    button: /** @type {HTMLButtonElement|null} */ (document.getElementById("search-button")),
    buttonLabel: document.getElementById("search-button-label"),
    validationMessage: document.getElementById("validation-message"),
    headerLocationText: document.getElementById("header-location-text"),
    statusRegion: document.getElementById("status-region"),
    currentSection: document.getElementById("current-weather-section"),
    forecastSection: document.getElementById("forecast-section"),
    forecastGrid: document.getElementById("forecast-grid"),
    currentYear: document.getElementById("current-year"),
  };
}

/**
 * Maps an error instance to a friendly status title, message, and visual variant.
 *
 * @param {unknown} error
 * @returns {{ title: string, message: string, variant: "error"|"warning" }}
 */
function resolveErrorDisplay(error) {
  if (error instanceof WeatherApiError) {
    switch (error.code) {
      case "NOT_FOUND":
        return {
          title: "City not found",
          message: MESSAGES.cityNotFound,
          variant: "warning",
        };
      case "NETWORK":
        return {
          title: "Connection issue",
          message: MESSAGES.networkError,
          variant: "error",
        };
      case "VALIDATION":
        return {
          title: "Invalid city name",
          message: error.message || MESSAGES.emptyInput,
          variant: "warning",
        };
      case "INVALID_DATA":
        return {
          title: "Unexpected weather data",
          message: MESSAGES.invalidResponse,
          variant: "error",
        };
      case "HTTP":
      default:
        return {
          title: "Weather service error",
          message: MESSAGES.apiError,
          variant: "error",
        };
    }
  }

  return {
    title: "Unable to load weather",
    message: MESSAGES.apiError,
    variant: "error",
  };
}

/**
 * Formats the header location indicator label safely.
 *
 * @param {{ name: string, country?: string }} city
 * @returns {string}
 */
function formatHeaderLocation(city) {
  const parts = [];
  if (city.name) {
    parts.push(city.name);
  }
  if (city.country) {
    parts.push(city.country);
  }
  return parts.join(", ");
}

/**
 * Creates and initializes a Live Weather Dashboard controller.
 * Accepts optional dependency overrides for deterministic automated testing.
 *
 * @param {{
 *   findCityFn?: typeof findCity,
 *   getWeatherFn?: typeof getWeather,
 *   loadLastCityFn?: typeof loadLastCity,
 *   saveLastCityFn?: typeof saveLastCity,
 * }} [deps]
 */
export function initDashboard(deps = {}) {
  const findCityFn = deps.findCityFn ?? findCity;
  const getWeatherFn = deps.getWeatherFn ?? getWeather;
  const loadLastCityFn = deps.loadLastCityFn ?? loadLastCity;
  const saveLastCityFn = deps.saveLastCityFn ?? saveLastCity;

  const elements = getElements();

  if (elements.currentYear) {
    elements.currentYear.textContent = String(new Date().getFullYear());
  }

  let latestRequestId = 0;
  let activeQueryKey = "";
  let isLoading = false;
  /** @type {AbortController|null} */
  let activeController = null;

  /**
   * Executes a full geocoding + forecast search with stale-response protection.
   *
   * @param {string} rawCity
   * @param {{ isRestore?: boolean }} [options]
   * @returns {Promise<boolean>}
   */
  async function performCitySearch(rawCity, options = {}) {
    const validation = validateCityInput(rawCity);
    if (!validation.valid) {
      if (!options.isRestore) {
        setValidationMessage(
          elements.validationMessage,
          elements.input,
          validation.message,
          "error"
        );
        elements.input?.focus();
      }
      return false;
    }

    const queryKey = validation.value.toLowerCase();
    // Prevent duplicate submission of the exact same search while already loading.
    if (isLoading && activeQueryKey === queryKey) {
      return false;
    }

    // Cancel any older overlapping request so stale responses cannot win.
    if (activeController) {
      activeController.abort();
    }

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    activeController = controller;
    latestRequestId += 1;
    const requestId = latestRequestId;
    activeQueryKey = queryKey;
    isLoading = true;

    setValidationMessage(elements.validationMessage, elements.input, "", "clear");
    setSearchButtonLoading(elements.button, elements.buttonLabel, true);
    clearCurrentWeather(elements.currentSection);
    clearForecast(elements.forecastSection, elements.forecastGrid);
    showLoadingState(elements.statusRegion, validation.value);

    try {
      const signal = controller?.signal;
      const city = await findCityFn(validation.value, { signal });
      if (requestId !== latestRequestId) {
        return false;
      }

      const weatherData = await getWeatherFn(city.latitude, city.longitude, { signal });
      if (requestId !== latestRequestId) {
        return false;
      }

      hideStatus(elements.statusRegion);
      renderCurrentWeather(elements.currentSection, city, weatherData);
      renderForecast(elements.forecastSection, elements.forecastGrid, weatherData);
      updateHeaderLocation(elements.headerLocationText, formatHeaderLocation(city));

      if (elements.input) {
        elements.input.value = city.name;
      }

      // Persist city only after both geocoding and weather retrieval succeed.
      saveLastCityFn(city.name);
      return true;
    } catch (error) {
      if (isAbortError(error) || requestId !== latestRequestId) {
        return false;
      }

      clearCurrentWeather(elements.currentSection);
      clearForecast(elements.forecastSection, elements.forecastGrid);
      updateHeaderLocation(elements.headerLocationText, "No city selected");

      const display = resolveErrorDisplay(error);
      showErrorState(elements.statusRegion, display.message, display.title, display.variant);

      if (error instanceof WeatherApiError && error.code === "VALIDATION") {
        setValidationMessage(elements.validationMessage, elements.input, display.message, "error");
      }
      return false;
    } finally {
      // Only the latest active request restores the loading state and button.
      if (requestId === latestRequestId) {
        isLoading = false;
        activeQueryKey = "";
        activeController = null;
        setSearchButtonLoading(elements.button, elements.buttonLabel, false);
      }
    }
  }

  // Debounced input validation only — never calls APIs on keypress.
  if (elements.input) {
    const handleDebouncedInput = debounce(() => {
      const value = elements.input?.value ?? "";
      if (!value.trim()) {
        setValidationMessage(elements.validationMessage, elements.input, "", "clear");
        return;
      }
      const result = validateCityInput(value);
      setValidationMessage(
        elements.validationMessage,
        elements.input,
        result.valid ? "" : result.message,
        result.valid ? "clear" : "error"
      );
    }, APP_CONFIG.validationDebounceMs);

    elements.input.addEventListener("input", handleDebouncedInput);
  }

  if (elements.form) {
    elements.form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (isLoading) {
        return;
      }
      void performCitySearch(elements.input?.value ?? "");
    });
  }

  // Restore last successfully searched city when available, otherwise show initial prompt.
  const previousCity = loadLastCityFn();
  if (previousCity) {
    if (elements.input) {
      elements.input.value = previousCity;
    }
    void performCitySearch(previousCity, { isRestore: true });
  } else {
    updateHeaderLocation(elements.headerLocationText, "No city selected");
    showInitialState(elements.statusRegion);
  }

  return {
    search: performCitySearch,
    isLoading: () => isLoading,
  };
}

if (typeof document !== "undefined" && document.getElementById("search-form")) {
  initDashboard();
}
