/**
 * Application entry point and orchestration controller.
 * Wires form submission, debounced input validation (without keystroke API calls),
 * Open-Meteo geocoding & forecast orchestration, stale-response protection via
 * AbortController + request ID, localStorage persistence/restoration, and UI states.
 */

import { APP_CONFIG, MESSAGES } from "./config.js";
import { findCity, WeatherApiError, isAbortError } from "./api/geocoding.js";
import { getWeather, fetchWeatherByCity } from "./api/weather.js";
import {
  AiApiError,
  buildAiWeatherContext,
  validateAiQuestion,
  fetchWeatherInsights,
  askWeatherQuestion,
} from "./api/ai.js";
import { validateCityInput, debounce } from "./modules/validation.js";
import { loadLastCity, saveLastCity } from "./modules/storage.js";
import { renderCurrentWeather, clearCurrentWeather } from "./ui/render-current.js";
import { renderForecast, clearForecast } from "./ui/render-forecast.js";
import {
  showAiInsightsInitial,
  showAiInsightsLoading,
  showAiErrorState,
  renderAiInsights,
  showAiQuestionLoading,
  renderAiQuestionAnswer,
  clearAiQuestionAnswer,
  setAiQuestionValidation,
  setAiButtonLoading,
} from "./ui/render-ai.js";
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
    aiSection: document.getElementById("ai-section"),
    aiInsightsButton: /** @type {HTMLButtonElement|null} */ (
      document.getElementById("ai-insights-button")
    ),
    aiInsightsButtonLabel: document.getElementById("ai-insights-button-label"),
    aiInsightsRegion: document.getElementById("ai-insights-region"),
    aiQuestionForm: /** @type {HTMLFormElement|null} */ (
      document.getElementById("ai-question-form")
    ),
    aiQuestionInput: /** @type {HTMLInputElement|null} */ (
      document.getElementById("ai-question-input")
    ),
    aiQuestionButton: /** @type {HTMLButtonElement|null} */ (
      document.getElementById("ai-question-button")
    ),
    aiQuestionButtonLabel: document.getElementById("ai-question-button-label"),
    aiQuestionValidation: document.getElementById("ai-question-validation"),
    aiQuestionRegion: document.getElementById("ai-question-region"),
    aiPromptChips: Array.from(document.querySelectorAll(".ai-prompt-chip")),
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
          message: error.message || MESSAGES.networkError,
          variant: "error",
        };
      case "TIMEOUT":
        return {
          title: "Request timed out",
          message: error.message || MESSAGES.timeoutError,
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
 * Maps an AI error instance to a friendly status title, message, and variant.
 *
 * @param {unknown} error
 * @param {string} fallbackTitle
 * @returns {{ title: string, message: string, variant: "error"|"warning" }}
 */
function resolveAiErrorDisplay(error, fallbackTitle) {
  if (error instanceof AiApiError) {
    switch (error.code) {
      case "NOT_CONFIGURED":
        return {
          title: "AI not configured",
          message: error.message || MESSAGES.aiNotConfigured,
          variant: "warning",
        };
      case "QUOTA_EXCEEDED":
        return {
          title: "AI quota reached",
          message: error.message || MESSAGES.aiQuotaExceeded,
          variant: "warning",
        };
      case "RATE_LIMITED":
        return {
          title: "Please slow down",
          message: error.message || MESSAGES.aiRateLimited,
          variant: "warning",
        };
      case "TIMEOUT":
        return {
          title: "AI request timed out",
          message: error.message || MESSAGES.aiTimeoutError,
          variant: "error",
        };
      case "NETWORK":
        return {
          title: "Backend unreachable",
          message: error.message || MESSAGES.aiNetworkError,
          variant: "error",
        };
      case "AUTH_ERROR":
        return {
          title: "AI authentication error",
          message: error.message || MESSAGES.aiAuthError,
          variant: "error",
        };
      case "VALIDATION":
        return {
          title: "Invalid input",
          message: error.message || MESSAGES.aiEmptyQuestion,
          variant: "warning",
        };
      case "INVALID_DATA":
        return {
          title: "Unexpected AI response",
          message: error.message || MESSAGES.aiInvalidResponse,
          variant: "error",
        };
      default:
        return {
          title: fallbackTitle,
          message: error.message || MESSAGES.aiUnavailable,
          variant: "error",
        };
    }
  }

  return {
    title: fallbackTitle,
    message: MESSAGES.aiUnavailable,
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
 *   fetchWeatherByCityFn?: typeof fetchWeatherByCity,
 *   findCityFn?: typeof findCity,
 *   getWeatherFn?: typeof getWeather,
 *   fetchWeatherInsightsFn?: typeof fetchWeatherInsights,
 *   askWeatherQuestionFn?: typeof askWeatherQuestion,
 *   loadLastCityFn?: typeof loadLastCity,
 *   saveLastCityFn?: typeof saveLastCity,
 * }} [deps]
 */
export function initDashboard(deps = {}) {
  const useLegacyDeps = Boolean(deps.findCityFn || deps.getWeatherFn);
  const fetchWeatherByCityFn = deps.fetchWeatherByCityFn ?? fetchWeatherByCity;
  const findCityFn = deps.findCityFn ?? findCity;
  const getWeatherFn = deps.getWeatherFn ?? getWeather;
  const fetchWeatherInsightsFn = deps.fetchWeatherInsightsFn ?? fetchWeatherInsights;
  const askWeatherQuestionFn = deps.askWeatherQuestionFn ?? askWeatherQuestion;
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

  /** @type {ReturnType<typeof buildAiWeatherContext>|null} */
  let currentWeatherContext = null;
  let latestInsightsRequestId = 0;
  let isInsightsLoading = false;
  /** @type {AbortController|null} */
  let insightsController = null;

  let latestQuestionRequestId = 0;
  let isQuestionLoading = false;
  /** @type {AbortController|null} */
  let questionController = null;

  /**
   * Cancels any in-flight AI requests and resets/hides the AI section.
   */
  function resetAiSection() {
    if (insightsController) {
      insightsController.abort();
      insightsController = null;
    }
    if (questionController) {
      questionController.abort();
      questionController = null;
    }
    latestInsightsRequestId += 1;
    latestQuestionRequestId += 1;
    isInsightsLoading = false;
    isQuestionLoading = false;
    currentWeatherContext = null;

    setAiButtonLoading(
      elements.aiInsightsButton,
      elements.aiInsightsButtonLabel,
      false,
      "Generate AI Insights",
      "Generating…"
    );
    setAiButtonLoading(
      elements.aiQuestionButton,
      elements.aiQuestionButtonLabel,
      false,
      "Ask Question",
      "Asking…"
    );
    for (const chip of elements.aiPromptChips) {
      /** @type {HTMLButtonElement} */ (chip).disabled = false;
    }
    setAiQuestionValidation(elements.aiQuestionValidation, elements.aiQuestionInput, "", "clear");
    clearAiQuestionAnswer(elements.aiQuestionRegion);
    if (elements.aiSection) {
      elements.aiSection.hidden = true;
    }
  }

  /**
   * Generates structured AI weather insights for the currently displayed city.
   * Prevents duplicate submissions while a request is already in flight.
   *
   * @returns {Promise<boolean>}
   */
  async function handleGenerateInsights() {
    if (!currentWeatherContext) {
      showAiErrorState(
        elements.aiInsightsRegion,
        MESSAGES.aiNoWeather,
        "No weather loaded",
        "warning"
      );
      return false;
    }
    if (isInsightsLoading) {
      return false;
    }

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    insightsController = controller;
    latestInsightsRequestId += 1;
    const requestId = latestInsightsRequestId;
    isInsightsLoading = true;

    setAiButtonLoading(
      elements.aiInsightsButton,
      elements.aiInsightsButtonLabel,
      true,
      "Generate AI Insights",
      "Generating…"
    );
    showAiInsightsLoading(elements.aiInsightsRegion);

    try {
      const response = await fetchWeatherInsightsFn(currentWeatherContext, {
        signal: controller?.signal,
      });
      if (requestId !== latestInsightsRequestId) {
        return false;
      }
      renderAiInsights(elements.aiInsightsRegion, response);
      return true;
    } catch (error) {
      if (isAbortError(error) || requestId !== latestInsightsRequestId) {
        return false;
      }
      const display = resolveAiErrorDisplay(error, "Unable to generate insights");
      showAiErrorState(
        elements.aiInsightsRegion,
        display.message,
        display.title,
        display.variant
      );
      return false;
    } finally {
      if (requestId === latestInsightsRequestId) {
        isInsightsLoading = false;
        insightsController = null;
        setAiButtonLoading(
          elements.aiInsightsButton,
          elements.aiInsightsButtonLabel,
          false,
          "Generate AI Insights",
          "Generating…"
        );
      }
    }
  }

  /**
   * Submits a weather-scoped question against the currently displayed city data.
   * Prevents duplicate submissions while a question is in flight.
   *
   * @param {string} rawQuestion
   * @returns {Promise<boolean>}
   */
  async function handleAskQuestion(rawQuestion) {
    if (!currentWeatherContext) {
      showAiErrorState(
        elements.aiQuestionRegion,
        MESSAGES.aiNoWeather,
        "No weather loaded",
        "warning"
      );
      return false;
    }
    if (isQuestionLoading) {
      return false;
    }

    const validation = validateAiQuestion(rawQuestion);
    if (!validation.valid) {
      setAiQuestionValidation(
        elements.aiQuestionValidation,
        elements.aiQuestionInput,
        validation.message,
        "error"
      );
      elements.aiQuestionInput?.focus();
      return false;
    }

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    questionController = controller;
    latestQuestionRequestId += 1;
    const requestId = latestQuestionRequestId;
    isQuestionLoading = true;

    setAiQuestionValidation(elements.aiQuestionValidation, elements.aiQuestionInput, "", "clear");
    setAiButtonLoading(
      elements.aiQuestionButton,
      elements.aiQuestionButtonLabel,
      true,
      "Ask Question",
      "Asking…"
    );
    for (const chip of elements.aiPromptChips) {
      /** @type {HTMLButtonElement} */ (chip).disabled = true;
    }
    showAiQuestionLoading(elements.aiQuestionRegion);

    try {
      const response = await askWeatherQuestionFn(currentWeatherContext, validation.value, {
        signal: controller?.signal,
      });
      if (requestId !== latestQuestionRequestId) {
        return false;
      }
      renderAiQuestionAnswer(elements.aiQuestionRegion, response);
      return true;
    } catch (error) {
      if (isAbortError(error) || requestId !== latestQuestionRequestId) {
        return false;
      }
      const display = resolveAiErrorDisplay(error, "Unable to answer question");
      showAiErrorState(
        elements.aiQuestionRegion,
        display.message,
        display.title,
        display.variant
      );
      return false;
    } finally {
      if (requestId === latestQuestionRequestId) {
        isQuestionLoading = false;
        questionController = null;
        setAiButtonLoading(
          elements.aiQuestionButton,
          elements.aiQuestionButtonLabel,
          false,
          "Ask Question",
          "Asking…"
        );
        for (const chip of elements.aiPromptChips) {
          /** @type {HTMLButtonElement} */ (chip).disabled = false;
        }
      }
    }
  }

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
    resetAiSection();
    showLoadingState(elements.statusRegion, validation.value);

    try {
      const signal = controller?.signal;
      let city;
      let weatherData;

      if (useLegacyDeps) {
        city = await findCityFn(validation.value, { signal });
        if (requestId !== latestRequestId) {
          return false;
        }
        weatherData = await getWeatherFn(city.latitude, city.longitude, { signal });
      } else {
        const result = await fetchWeatherByCityFn(validation.value, { signal });
        city = result.city;
        weatherData = result.weatherData;
      }

      if (requestId !== latestRequestId) {
        return false;
      }

      hideStatus(elements.statusRegion);
      renderCurrentWeather(elements.currentSection, city, weatherData);
      renderForecast(elements.forecastSection, elements.forecastGrid, weatherData);
      updateHeaderLocation(elements.headerLocationText, formatHeaderLocation(city));

      currentWeatherContext = buildAiWeatherContext(city, weatherData);
      if (elements.aiSection) {
        elements.aiSection.hidden = false;
      }
      showAiInsightsInitial(elements.aiInsightsRegion, city.name);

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
      resetAiSection();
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

  if (elements.aiInsightsButton) {
    elements.aiInsightsButton.addEventListener("click", () => {
      void handleGenerateInsights();
    });
  }

  if (elements.aiQuestionForm) {
    elements.aiQuestionForm.addEventListener("submit", (event) => {
      event.preventDefault();
      void handleAskQuestion(elements.aiQuestionInput?.value ?? "");
    });
  }

  if (elements.aiQuestionInput) {
    elements.aiQuestionInput.addEventListener("input", () => {
      if (elements.aiQuestionInput?.getAttribute("aria-invalid") === "true") {
        setAiQuestionValidation(
          elements.aiQuestionValidation,
          elements.aiQuestionInput,
          "",
          "clear"
        );
      }
    });
  }

  for (const chip of elements.aiPromptChips) {
    chip.addEventListener("click", () => {
      const prompt = chip.getAttribute("data-question") ?? "";
      if (!prompt || isQuestionLoading) {
        return;
      }
      if (elements.aiQuestionInput) {
        elements.aiQuestionInput.value = prompt;
      }
      void handleAskQuestion(prompt);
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
    generateInsights: handleGenerateInsights,
    askQuestion: handleAskQuestion,
    isLoading: () => isLoading,
    isInsightsLoading: () => isInsightsLoading,
    isQuestionLoading: () => isQuestionLoading,
  };
}

if (typeof document !== "undefined" && document.getElementById("search-form")) {
  initDashboard();
}
