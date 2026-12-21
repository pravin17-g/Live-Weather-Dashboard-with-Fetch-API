/**
 * Centralized application configuration and API constants.
 * All Open-Meteo endpoints, query parameters, defaults, and user-facing
 * status messages live here to prevent duplication across modules.
 */

export const API_CONFIG = Object.freeze({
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
});

export const MESSAGES = Object.freeze({
  emptyInput: "Please enter a city name.",
  tooLongInput: "City name is too long. Please shorten your search.",
  invalidChars: "Please enter a valid city name.",
  cityNotFound: "City not found. Please check the city name.",
  networkError: "Unable to connect. Please check your internet connection.",
  apiError: "Weather service is temporarily unavailable. Please try again shortly.",
  invalidResponse: "Received unexpected weather data. Please try again.",
  emptyForecast: "Five-day forecast data is currently unavailable for this location.",
  loadingTitle: "Fetching live weather…",
  loadingMessage: "Retrieving current conditions and the five-day forecast.",
  initialTitle: "Ready to check the forecast",
  initialMessage:
    "Search for any city above to view live temperature, weather conditions, wind speed, humidity, and a five-day outlook.",
});
