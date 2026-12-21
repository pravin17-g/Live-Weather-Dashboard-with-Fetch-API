/**
 * Status & feedback renderer module.
 * Manages initial, loading, empty, error, notice, and success UI states
 * strictly via safe DOM creation and textContent (no innerHTML).
 */

import { MESSAGES } from "../config.js";
import { createWeatherIconElement } from "./render-icons.js";

/**
 * Creates a small capability highlight chip for the initial state card.
 *
 * @param {string} label
 * @param {string} text
 * @returns {HTMLDivElement}
 */
function createFeatureChip(label, text) {
  const chip = document.createElement("div");
  chip.className = "feature-chip";

  const labelEl = document.createElement("p");
  labelEl.className = "feature-chip-label";
  labelEl.textContent = label;

  const textEl = document.createElement("p");
  textEl.className = "feature-chip-text";
  textEl.textContent = text;

  chip.append(labelEl, textEl);
  return chip;
}

/**
 * Updates the inline validation message beneath the search input.
 *
 * @param {HTMLElement|null} messageEl
 * @param {HTMLInputElement|null} inputEl
 * @param {string} message
 * @param {"error"|"info"|"clear"} [tone="clear"]
 */
export function setValidationMessage(messageEl, inputEl, message, tone = "clear") {
  if (messageEl) {
    messageEl.textContent = message;
    messageEl.className = "validation-message";
    if (tone === "error") {
      messageEl.classList.add("validation-message--error");
    } else if (tone === "info") {
      messageEl.classList.add("validation-message--info");
    }
  }

  if (inputEl) {
    inputEl.setAttribute("aria-invalid", tone === "error" ? "true" : "false");
  }
}

/**
 * Displays the initial welcome search prompt.
 *
 * @param {HTMLElement|null} regionEl
 */
export function showInitialState(regionEl) {
  if (!regionEl) {
    return;
  }

  const card = document.createElement("div");
  card.id = "status-card";
  card.className = "status-card status-card--initial";

  const iconWrap = document.createElement("div");
  iconWrap.className = "status-icon-wrap";
  iconWrap.setAttribute("aria-hidden", "true");
  iconWrap.append(createWeatherIconElement("partly-cloudy.svg", "", 60));

  const titleEl = document.createElement("h2");
  titleEl.id = "status-title";
  titleEl.className = "status-title";
  titleEl.textContent = MESSAGES.initialTitle;

  const messageEl = document.createElement("p");
  messageEl.id = "status-message";
  messageEl.className = "status-message";
  messageEl.textContent = MESSAGES.initialMessage;

  const highlights = document.createElement("div");
  highlights.id = "initial-highlights";
  highlights.className = "feature-highlights";
  highlights.setAttribute("aria-label", "Dashboard capabilities");
  highlights.append(
    createFeatureChip("Current Weather", "Temperature, feels-like, humidity, wind, and precipitation."),
    createFeatureChip("5-Day Outlook", "Daily high and low temperatures with rain probability."),
    createFeatureChip("City Memory", "Automatically remembers your last successfully searched city.")
  );

  card.append(iconWrap, titleEl, messageEl, highlights);
  regionEl.replaceChildren(card);
  regionEl.hidden = false;
}

/**
 * Displays a loading card with an accessible spinner while weather is fetched.
 *
 * @param {HTMLElement|null} regionEl
 * @param {string} [cityLabel=""]
 */
export function showLoadingState(regionEl, cityLabel = "") {
  if (!regionEl) {
    return;
  }

  const card = document.createElement("div");
  card.id = "status-card";
  card.className = "status-card status-card--loading";
  card.setAttribute("role", "status");
  card.setAttribute("aria-busy", "true");

  const spinner = document.createElement("div");
  spinner.className = "status-spinner";
  spinner.setAttribute("aria-hidden", "true");

  const titleEl = document.createElement("h2");
  titleEl.id = "status-title";
  titleEl.className = "status-title";
  titleEl.textContent = cityLabel
    ? `Fetching weather for ${cityLabel}…`
    : MESSAGES.loadingTitle;

  const messageEl = document.createElement("p");
  messageEl.id = "status-message";
  messageEl.className = "status-message";
  messageEl.textContent = MESSAGES.loadingMessage;

  card.append(spinner, titleEl, messageEl);
  regionEl.replaceChildren(card);
  regionEl.hidden = false;
}

/**
 * Displays a clear error state card (city not found, network, or API failure).
 *
 * @param {HTMLElement|null} regionEl
 * @param {string} message
 * @param {string} [title="Unable to load weather"]
 * @param {"error"|"warning"} [variant="error"]
 */
export function showErrorState(
  regionEl,
  message,
  title = "Unable to load weather",
  variant = "error"
) {
  if (!regionEl) {
    return;
  }

  const card = document.createElement("div");
  card.id = "status-card";
  card.className =
    variant === "warning"
      ? "status-card status-card--warning"
      : "status-card status-card--error";
  card.setAttribute("role", "alert");

  const iconWrap = document.createElement("div");
  iconWrap.className = "status-icon-wrap";
  iconWrap.setAttribute("aria-hidden", "true");
  iconWrap.append(
    createWeatherIconElement(variant === "warning" ? "fog.svg" : "thunderstorm.svg", "", 54)
  );

  const titleEl = document.createElement("h2");
  titleEl.id = "status-title";
  titleEl.className = "status-title";
  titleEl.textContent = title;

  const messageEl = document.createElement("p");
  messageEl.id = "status-message";
  messageEl.className = "status-message";
  messageEl.textContent = message;

  card.append(iconWrap, titleEl, messageEl);
  regionEl.replaceChildren(card);
  regionEl.hidden = false;
}

/**
 * Displays a compact notice banner (e.g., restored city notice).
 *
 * @param {HTMLElement|null} regionEl
 * @param {string} message
 * @param {"info"|"error"} [tone="info"]
 */
export function showStatusBanner(regionEl, message, tone = "info") {
  if (!regionEl || !message) {
    return;
  }

  const banner = document.createElement("div");
  banner.className =
    tone === "error"
      ? "status-banner status-banner--error"
      : "status-banner status-banner--info";
  banner.setAttribute("role", tone === "error" ? "alert" : "status");
  banner.textContent = message;

  regionEl.replaceChildren(banner);
  regionEl.hidden = false;
}

/**
 * Hides and clears the status region when active weather results are displayed.
 *
 * @param {HTMLElement|null} regionEl
 */
export function hideStatus(regionEl) {
  if (!regionEl) {
    return;
  }
  regionEl.replaceChildren();
  regionEl.hidden = true;
}

/**
 * Updates the header location indicator label safely via textContent.
 *
 * @param {HTMLElement|null} locationTextEl
 * @param {string} label
 */
export function updateHeaderLocation(locationTextEl, label) {
  if (locationTextEl) {
    locationTextEl.textContent = label || "No city selected";
  }
}

/**
 * Toggles the search submit button loading state safely.
 *
 * @param {HTMLButtonElement|null} buttonEl
 * @param {HTMLElement|null} labelEl
 * @param {boolean} isLoading
 */
export function setSearchButtonLoading(buttonEl, labelEl, isLoading) {
  if (buttonEl) {
    buttonEl.disabled = isLoading;
    buttonEl.setAttribute("aria-busy", isLoading ? "true" : "false");
  }
  if (labelEl) {
    labelEl.textContent = isLoading ? "Searching…" : "Search Weather";
  }
}
