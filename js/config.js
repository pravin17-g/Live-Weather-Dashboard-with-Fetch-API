/**
 * Centralized application configuration and API constants.
 * Resolves the FastAPI backend base URL dynamically for both local development
 * and production deployment without hardcoding localhost in production.
 */

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Strips any trailing slash from a URL string safely.
 *
 * @param {string} url
 * @returns {string}
 */
function trimTrailingSlash(url) {
  return String(url ?? "").trim().replace(/\/+$/, "");
}

/**
 * Resolves the backend API base URL using:
 * 1. Explicit runtime override (`window.__WEATHER_APP_CONFIG__.apiBaseUrl`)
 * 2. HTML meta tag (`<meta name="weather-api-base-url" content="...">`)
 * 3. Local development default (`http://127.0.0.1:8000`) when running locally
 * 4. Same-origin relative base (`""`) in production deployments
 *
 * @returns {string}
 */
export function resolveBackendBaseUrl() {
  if (typeof globalThis !== "undefined") {
    const runtimeConfig = globalThis.__WEATHER_APP_CONFIG__;
    if (
      runtimeConfig &&
      typeof runtimeConfig.apiBaseUrl === "string" &&
      runtimeConfig.apiBaseUrl.trim()
    ) {
      return trimTrailingSlash(runtimeConfig.apiBaseUrl);
    }
  }

  if (typeof document !== "undefined") {
    const metaEl = document.querySelector('meta[name="weather-api-base-url"]');
    const metaValue = metaEl?.getAttribute("content");
    if (typeof metaValue === "string" && metaValue.trim()) {
      return trimTrailingSlash(metaValue);
    }
  }

  if (typeof window !== "undefined" && window.location) {
    const { hostname, protocol } = window.location;
    if (protocol === "file:" || LOCAL_HOSTS.has(hostname)) {
      return "http://127.0.0.1:8000";
    }
  }

  return "";
}

export const API_CONFIG = Object.freeze({
  get backendBaseUrl() {
    return resolveBackendBaseUrl();
  },
  weatherPath: "/api/weather",
  aiInsightsPath: "/api/ai/weather-insights",
  aiQuestionPath: "/api/ai/weather-question",
  requestTimeoutMs: 20000,
  aiTimeoutMs: 35000,
  // Retained Open-Meteo metadata for legacy module compatibility
  geocodingEndpoint: "https://geocoding-api.open-meteo.com/v1/search",
  forecastEndpoint: "https://api.open-meteo.com/v1/forecast",
  geocodingCount: 1,
  geocodingLanguage: "en",
  geocodingFormat: "json",
  forecastDays: 5,
  timezone: "auto",
  currentFields: Object.freeze([
    "temperature_2m",
    "relative_humidity_2m",
    "apparent_temperature",
    "is_day",
    "precipitation",
    "weather_code",
    "wind_speed_10m",
  ]),
  dailyFields: Object.freeze([
    "weather_code",
    "temperature_2m_max",
    "temperature_2m_min",
    "precipitation_probability_max",
  ]),
});

export const APP_CONFIG = Object.freeze({
  storageKey: "live-weather-dashboard:last-city",
  validationDebounceMs: 300,
  iconBasePath: "./assets/icons/",
  defaultFallbackIcon: "cloudy.svg",
  maxCityLength: 100,
  minQuestionLength: 2,
  maxQuestionLength: 300,
});

export const MESSAGES = Object.freeze({
  emptyInput: "Please enter a city name.",
  tooLongInput: "City name is too long. Please shorten your search.",
  invalidChars: "Please enter a valid city name.",
  cityNotFound: "City not found. Please check the city name.",
  networkError: "Unable to connect to the weather server. Please check your connection and try again.",
  timeoutError: "The weather request timed out. Please try again shortly.",
  apiError: "Weather service is temporarily unavailable. Please try again shortly.",
  invalidResponse: "Received unexpected weather data. Please try again.",
  emptyForecast: "Five-day forecast data is currently unavailable for this location.",
  loadingTitle: "Fetching live weather…",
  loadingMessage: "Retrieving current conditions and the five-day forecast.",
  initialTitle: "Ready to check the forecast",
  initialMessage:
    "Search for any city above to view live temperature, weather conditions, wind speed, humidity, and a five-day outlook.",
  aiEmptyQuestion: "Please enter a question about the current weather.",
  aiShortQuestion: "Please enter at least 2 characters for your question.",
  aiLongQuestion: "Question is too long. Please keep it under 300 characters.",
  aiNoWeather: "Search for a city first to generate AI weather insights.",
  aiNetworkError: "Unable to reach the AI service. Please check that the backend is running.",
  aiTimeoutError: "The AI request timed out. Please try again shortly.",
  aiNotConfigured: "AI features are not configured on the server yet. Add GEMINI_API_KEY to backend/.env to enable live insights.",
  aiQuotaExceeded: "The AI service quota has been reached. Please try again later.",
  aiRateLimited: "Too many AI requests in a short time. Please wait a moment and try again.",
  aiAuthError: "AI service authentication failed on the server. Please contact the administrator.",
  aiInvalidResponse: "Received an unexpected response from the AI service. Please try again.",
  aiUnavailable: "AI weather insights are temporarily unavailable. Please try again shortly.",
});
