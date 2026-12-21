/**
 * Backend Gemini AI API client module.
 * Communicates exclusively with the FastAPI backend endpoints;
 * never stores or exposes any Gemini API key in the browser.
 */

import { API_CONFIG, APP_CONFIG, MESSAGES } from "../config.js";
import { getWeatherCodeInfo } from "../modules/weather-codes.js";
import { isAbortError } from "./geocoding.js";

/**
 * Custom error class representing AI backend failures.
 */
export class AiApiError extends Error {
  /**
   * @param {string} message - Friendly error message.
   * @param {"VALIDATION"|"NETWORK"|"TIMEOUT"|"NOT_CONFIGURED"|"QUOTA_EXCEEDED"|"RATE_LIMITED"|"AUTH_ERROR"|"INVALID_DATA"|"HTTP"} code
   * @param {number} [status]
   * @param {number} [retryAfterSeconds]
   */
  constructor(message, code = "HTTP", status, retryAfterSeconds) {
    super(message);
    this.name = "AiApiError";
    this.code = code;
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/**
 * Validates and normalizes a user-entered weather question.
 *
 * @param {string} rawQuestion
 * @returns {{ valid: boolean, value: string, message: string }}
 */
export function validateAiQuestion(rawQuestion) {
  const value = String(rawQuestion ?? "").trim().replace(/\s+/g, " ");

  if (!value) {
    return { valid: false, value: "", message: MESSAGES.aiEmptyQuestion };
  }

  if (value.length < APP_CONFIG.minQuestionLength) {
    return { valid: false, value, message: MESSAGES.aiShortQuestion };
  }

  if (value.length > APP_CONFIG.maxQuestionLength) {
    return { valid: false, value, message: MESSAGES.aiLongQuestion };
  }

  return { valid: true, value, message: "" };
}

/**
 * Builds the backend WeatherContext JSON object from active dashboard data.
 *
 * @param {{ name: string, country?: string, admin1?: string, latitude: number, longitude: number, timezone?: string }} city
 * @param {ReturnType<import("./weather.js").normalizeWeatherResponse>} weatherData
 */
export function buildAiWeatherContext(city, weatherData) {
  const condition = getWeatherCodeInfo(weatherData.current.weatherCode);

  return {
    city: {
      name: city.name,
      country: city.country ?? "",
      admin1: city.admin1 ?? "",
      latitude: city.latitude,
      longitude: city.longitude,
      timezone: city.timezone ?? "",
    },
    timezone: weatherData.timezone ?? "",
    timezone_abbreviation: weatherData.timezoneAbbreviation ?? "",
    condition_label: condition.label,
    current: {
      time: weatherData.current.time ?? "",
      temperature: weatherData.current.temperature,
      apparent_temperature: weatherData.current.apparentTemperature,
      relative_humidity: weatherData.current.relativeHumidity,
      is_day: weatherData.current.isDay,
      precipitation: weatherData.current.precipitation,
      weather_code: weatherData.current.weatherCode,
      wind_speed: weatherData.current.windSpeed,
    },
    current_units: {
      temperature: weatherData.currentUnits?.temperature ?? "°C",
      apparent_temperature: weatherData.currentUnits?.apparentTemperature ?? "°C",
      relative_humidity: weatherData.currentUnits?.relativeHumidity ?? "%",
      precipitation: weatherData.currentUnits?.precipitation ?? "mm",
      wind_speed: weatherData.currentUnits?.windSpeed ?? "km/h",
    },
    daily: (weatherData.daily ?? []).slice(0, 5).map((day) => ({
      date: day.date,
      weather_code: day.weatherCode,
      temp_max: day.tempMax,
      temp_min: day.tempMin,
      precipitation_probability: day.precipitationProbability,
    })),
    daily_units: {
      temp_max: weatherData.dailyUnits?.tempMax ?? "°C",
      temp_min: weatherData.dailyUnits?.tempMin ?? "°C",
      precipitation_probability: weatherData.dailyUnits?.precipitationProbability ?? "%",
    },
  };
}

/**
 * Ensures a value is a non-empty trimmed string.
 *
 * @param {unknown} value
 * @returns {string|null}
 */
function readNonEmptyString(value) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/**
 * Normalizes a string array safely.
 *
 * @param {unknown} value
 * @returns {string[]|null}
 */
function readStringArray(value) {
  if (!Array.isArray(value)) {
    return null;
  }
  return value
    .filter((item) => typeof item === "string" && item.trim())
    .map((item) => item.trim());
}

/**
 * Validates the response from POST /api/ai/weather-insights.
 *
 * @param {unknown} payload
 */
export function validateInsightsResponse(payload) {
  if (!payload || typeof payload !== "object") {
    throw new AiApiError(MESSAGES.aiInvalidResponse, "INVALID_DATA");
  }

  const root = /** @type {Record<string, unknown>} */ (payload);
  const city = readNonEmptyString(root.city);
  const model = readNonEmptyString(root.model) ?? "Gemini";
  const rawInsights = root.insights;

  if (!city || !rawInsights || typeof rawInsights !== "object") {
    throw new AiApiError(MESSAGES.aiInvalidResponse, "INVALID_DATA");
  }

  const ins = /** @type {Record<string, unknown>} */ (rawInsights);
  const weatherSummary = readNonEmptyString(ins.weather_summary);
  const temperatureExplanation = readNonEmptyString(ins.temperature_explanation);
  const rainProbabilityInterpretation = readNonEmptyString(ins.rain_probability_interpretation);
  const windConditionExplanation = readNonEmptyString(ins.wind_condition_explanation);
  const clothingSuggestions = readStringArray(ins.clothing_suggestions);
  const outdoorActivityRecommendations = readStringArray(ins.outdoor_activity_recommendations);
  const weatherPrecautions = readStringArray(ins.weather_precautions) ?? [];
  const shortTermPracticalAdvice = readNonEmptyString(ins.short_term_practical_advice);

  if (
    !weatherSummary ||
    !temperatureExplanation ||
    !rainProbabilityInterpretation ||
    !windConditionExplanation ||
    !clothingSuggestions ||
    clothingSuggestions.length === 0 ||
    !outdoorActivityRecommendations ||
    outdoorActivityRecommendations.length === 0 ||
    !shortTermPracticalAdvice
  ) {
    throw new AiApiError(MESSAGES.aiInvalidResponse, "INVALID_DATA");
  }

  return {
    city,
    model,
    insights: {
      weatherSummary,
      temperatureExplanation,
      rainProbabilityInterpretation,
      windConditionExplanation,
      clothingSuggestions,
      outdoorActivityRecommendations,
      weatherPrecautions,
      shortTermPracticalAdvice,
    },
  };
}

/**
 * Validates the response from POST /api/ai/weather-question.
 *
 * @param {unknown} payload
 */
export function validateQuestionResponse(payload) {
  if (!payload || typeof payload !== "object") {
    throw new AiApiError(MESSAGES.aiInvalidResponse, "INVALID_DATA");
  }

  const root = /** @type {Record<string, unknown>} */ (payload);
  const city = readNonEmptyString(root.city);
  const question = readNonEmptyString(root.question);
  const model = readNonEmptyString(root.model) ?? "Gemini";
  const rawResult = root.result;

  if (!city || !question || !rawResult || typeof rawResult !== "object") {
    throw new AiApiError(MESSAGES.aiInvalidResponse, "INVALID_DATA");
  }

  const res = /** @type {Record<string, unknown>} */ (rawResult);
  const answer = readNonEmptyString(res.answer);
  if (!answer || typeof res.in_scope !== "boolean") {
    throw new AiApiError(MESSAGES.aiInvalidResponse, "INVALID_DATA");
  }

  return {
    city,
    question,
    model,
    result: {
      answer,
      inScope: res.in_scope,
      basedOnFields: readStringArray(res.based_on_fields) ?? [],
      missingDataNote: readNonEmptyString(res.missing_data_note),
    },
  };
}

/**
 * Extracts backend error envelope details safely.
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
 * Builds a backend AI endpoint URL cleanly.
 *
 * @param {string} path
 * @param {string} [baseUrl]
 * @returns {string}
 */
function buildAiUrl(path, baseUrl = API_CONFIG.backendBaseUrl) {
  const cleanBase = String(baseUrl ?? "").trim().replace(/\/+$/, "");
  return `${cleanBase}${path}`;
}

/**
 * Executes a timed, abortable POST request against the FastAPI AI backend.
 *
 * @param {string} path
 * @param {Record<string, unknown>} body
 * @param {{ signal?: AbortSignal, timeoutMs?: number, baseUrl?: string }} [options]
 * @returns {Promise<unknown>}
 */
async function postAiJson(path, body, options = {}) {
  const url = buildAiUrl(path, options.baseUrl);
  const timeoutMs =
    typeof options.timeoutMs === "number" && options.timeoutMs > 0
      ? options.timeoutMs
      : API_CONFIG.aiTimeoutMs;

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
        method: "POST",
        signal: timeoutController ? timeoutController.signal : options.signal,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      });
    } catch (error) {
      if (timedOut) {
        throw new AiApiError(MESSAGES.aiTimeoutError, "TIMEOUT");
      }
      if (isAbortError(error)) {
        throw error;
      }
      throw new AiApiError(MESSAGES.aiNetworkError, "NETWORK");
    }

    /** @type {unknown} */
    let payload = null;
    try {
      payload = await response.json();
    } catch (error) {
      if (timedOut) {
        throw new AiApiError(MESSAGES.aiTimeoutError, "TIMEOUT");
      }
      if (isAbortError(error)) {
        throw error;
      }
      if (response.ok) {
        throw new AiApiError(MESSAGES.aiInvalidResponse, "INVALID_DATA");
      }
    }

    if (!response.ok) {
      const backendErr = readBackendError(payload);
      const retryHeader = response.headers?.get?.("retry-after");
      const retrySeconds = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
      const validRetry = Number.isFinite(retrySeconds) && retrySeconds > 0 ? retrySeconds : undefined;

      if (response.status === 503 || backendErr.code === "AI_NOT_CONFIGURED") {
        throw new AiApiError(MESSAGES.aiNotConfigured, "NOT_CONFIGURED", 503);
      }
      if (backendErr.code === "AI_QUOTA_EXCEEDED") {
        throw new AiApiError(MESSAGES.aiQuotaExceeded, "QUOTA_EXCEEDED", 429);
      }
      if (response.status === 429 || backendErr.code === "RATE_LIMIT_EXCEEDED") {
        const msg = validRetry
          ? `Too many AI requests. Please wait ${validRetry} seconds before trying again.`
          : MESSAGES.aiRateLimited;
        throw new AiApiError(msg, "RATE_LIMITED", 429, validRetry);
      }
      if (backendErr.code === "AI_AUTH_ERROR") {
        throw new AiApiError(MESSAGES.aiAuthError, "AUTH_ERROR", response.status);
      }
      if (response.status === 504 || backendErr.code === "AI_TIMEOUT") {
        throw new AiApiError(MESSAGES.aiTimeoutError, "TIMEOUT", 504);
      }
      if (backendErr.code === "INVALID_AI_RESPONSE") {
        throw new AiApiError(MESSAGES.aiInvalidResponse, "INVALID_DATA", response.status);
      }
      if (response.status === 422 || backendErr.code === "VALIDATION_ERROR") {
        throw new AiApiError(
          backendErr.message || MESSAGES.aiInvalidResponse,
          "VALIDATION",
          response.status
        );
      }
      throw new AiApiError(
        backendErr.message || MESSAGES.aiUnavailable,
        "HTTP",
        response.status
      );
    }

    return payload;
  } finally {
    if (timerId !== undefined) {
      clearTimeout(timerId);
    }
    if (options.signal) {
      options.signal.removeEventListener("abort", onCallerAbort);
    }
  }
}

/**
 * Requests structured AI weather insights for the active weather context.
 *
 * @param {ReturnType<typeof buildAiWeatherContext>} weatherContext
 * @param {{ signal?: AbortSignal, timeoutMs?: number, baseUrl?: string }} [options]
 */
export async function fetchWeatherInsights(weatherContext, options = {}) {
  if (!weatherContext || typeof weatherContext !== "object") {
    throw new AiApiError(MESSAGES.aiNoWeather, "VALIDATION");
  }
  const payload = await postAiJson(
    API_CONFIG.aiInsightsPath,
    { weather: weatherContext },
    options
  );
  return validateInsightsResponse(payload);
}

/**
 * Asks a weather-scoped question against the active weather context.
 *
 * @param {ReturnType<typeof buildAiWeatherContext>} weatherContext
 * @param {string} rawQuestion
 * @param {{ signal?: AbortSignal, timeoutMs?: number, baseUrl?: string }} [options]
 */
export async function askWeatherQuestion(weatherContext, rawQuestion, options = {}) {
  if (!weatherContext || typeof weatherContext !== "object") {
    throw new AiApiError(MESSAGES.aiNoWeather, "VALIDATION");
  }
  const validation = validateAiQuestion(rawQuestion);
  if (!validation.valid) {
    throw new AiApiError(validation.message, "VALIDATION");
  }
  const payload = await postAiJson(
    API_CONFIG.aiQuestionPath,
    { weather: weatherContext, question: validation.value },
    options
  );
  return validateQuestionResponse(payload);
}
