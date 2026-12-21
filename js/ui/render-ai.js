/**
 * AI Weather Insights & Weather Question renderer module.
 * Builds all dynamic UI strictly via safe DOM creation and textContent (zero innerHTML).
 */

/**
 * Helper to create a labeled text card.
 *
 * @param {string} className
 * @param {string} label
 * @param {string} bodyText
 * @returns {HTMLElement}
 */
function createTextCard(className, label, bodyText) {
  const card = document.createElement("article");
  card.className = className;

  const heading = document.createElement("h3");
  heading.className = "ai-card-label";
  heading.textContent = label;

  const body = document.createElement("p");
  body.className = "ai-card-text";
  body.textContent = bodyText;

  card.append(heading, body);
  return card;
}

/**
 * Helper to create a labeled bullet list card.
 *
 * @param {string} className
 * @param {string} label
 * @param {string[]} items
 * @param {string} [emptyText]
 * @returns {HTMLElement}
 */
function createListCard(className, label, items, emptyText = "None noted for the current data.") {
  const card = document.createElement("article");
  card.className = className;

  const heading = document.createElement("h3");
  heading.className = "ai-card-label";
  heading.textContent = label;
  card.append(heading);

  if (!items || items.length === 0) {
    const emptyEl = document.createElement("p");
    emptyEl.className = "ai-card-text ai-card-text--muted";
    emptyEl.textContent = emptyText;
    card.append(emptyEl);
    return card;
  }

  const list = document.createElement("ul");
  list.className = "ai-list";
  for (const item of items) {
    const li = document.createElement("li");
    li.className = "ai-list-item";
    li.textContent = item;
    list.append(li);
  }
  card.append(list);
  return card;
}

/**
 * Displays the initial empty/prompt state for the AI insights panel.
 *
 * @param {HTMLElement|null} container
 * @param {string} [cityName=""]
 */
export function showAiInsightsInitial(container, cityName = "") {
  if (!container) {
    return;
  }

  const box = document.createElement("div");
  box.className = "ai-state-card ai-state-card--empty";

  const title = document.createElement("p");
  title.className = "ai-state-title";
  title.textContent = cityName
    ? `Ready to analyze weather for ${cityName}`
    : "No insights generated yet";

  const message = document.createElement("p");
  message.className = "ai-state-text";
  message.textContent =
    "Click Generate AI Insights for a structured summary, temperature comfort, rain outlook, wind context, clothing tips, outdoor activities, precautions, and practical advice.";

  box.append(title, message);
  container.replaceChildren(box);
}

/**
 * Displays a loading state for AI weather insights.
 *
 * @param {HTMLElement|null} container
 */
export function showAiInsightsLoading(container) {
  if (!container) {
    return;
  }

  const box = document.createElement("div");
  box.className = "ai-state-card ai-state-card--loading";
  box.setAttribute("role", "status");
  box.setAttribute("aria-busy", "true");

  const spinner = document.createElement("div");
  spinner.className = "ai-spinner";
  spinner.setAttribute("aria-hidden", "true");

  const title = document.createElement("p");
  title.className = "ai-state-title";
  title.textContent = "Generating AI weather insights…";

  const text = document.createElement("p");
  text.className = "ai-state-text";
  text.textContent = "Interpreting the displayed Open-Meteo conditions and five-day forecast.";

  box.append(spinner, title, text);
  container.replaceChildren(box);
}

/**
 * Displays an error or warning state card inside an AI feedback region.
 *
 * @param {HTMLElement|null} container
 * @param {string} message
 * @param {string} [title="Unable to generate insights"]
 * @param {"error"|"warning"} [variant="error"]
 */
export function showAiErrorState(
  container,
  message,
  title = "Unable to generate insights",
  variant = "error"
) {
  if (!container) {
    return;
  }

  const box = document.createElement("div");
  box.className =
    variant === "warning"
      ? "ai-state-card ai-state-card--warning"
      : "ai-state-card ai-state-card--error";
  box.setAttribute("role", "alert");

  const heading = document.createElement("p");
  heading.className = "ai-state-title";
  heading.textContent = title;

  const text = document.createElement("p");
  text.className = "ai-state-text";
  text.textContent = message;

  box.append(heading, text);
  container.replaceChildren(box);
}

/**
 * Renders all eight structured fields returned by POST /api/ai/weather-insights.
 *
 * @param {HTMLElement|null} container
 * @param {ReturnType<import("../api/ai.js").validateInsightsResponse>} response
 */
export function renderAiInsights(container, response) {
  if (!container || !response || !response.insights) {
    return;
  }

  const { insights, city, model } = response;
  const fragment = document.createElement("div");
  fragment.className = "ai-insights-content";

  // 1. Weather Summary (featured banner)
  const summaryCard = document.createElement("article");
  summaryCard.className = "ai-summary-card";

  const summaryTop = document.createElement("div");
  summaryTop.className = "ai-summary-top";

  const summaryLabel = document.createElement("h3");
  summaryLabel.className = "ai-card-label ai-card-label--accent";
  summaryLabel.textContent = "Weather Summary";

  const metaBadge = document.createElement("span");
  metaBadge.className = "ai-meta-badge";
  metaBadge.textContent = `${city} · ${model}`;

  summaryTop.append(summaryLabel, metaBadge);

  const summaryText = document.createElement("p");
  summaryText.className = "ai-summary-text";
  summaryText.textContent = insights.weatherSummary;

  summaryCard.append(summaryTop, summaryText);

  // 2–4. Conditions Breakdown Grid (Temperature, Rain Probability, Wind)
  const conditionsGrid = document.createElement("div");
  conditionsGrid.className = "ai-cards-grid ai-cards-grid--three";
  conditionsGrid.append(
    createTextCard("ai-detail-card", "Temperature Explanation", insights.temperatureExplanation),
    createTextCard("ai-detail-card", "Rain Probability", insights.rainProbabilityInterpretation),
    createTextCard("ai-detail-card", "Wind Conditions", insights.windConditionExplanation)
  );

  // 5–6. Actionable Lists (Clothing, Outdoor Activities)
  const listsGrid = document.createElement("div");
  listsGrid.className = "ai-cards-grid ai-cards-grid--two";
  listsGrid.append(
    createListCard("ai-detail-card", "Clothing Suggestions", insights.clothingSuggestions),
    createListCard(
      "ai-detail-card",
      "Outdoor Activity Recommendations",
      insights.outdoorActivityRecommendations
    )
  );

  // 7. Weather Precautions
  const precautionsCard = createListCard(
    "ai-detail-card ai-precautions-card",
    "Weather Precautions",
    insights.weatherPrecautions,
    "No specific precautions highlighted from the current readings."
  );

  // 8. Short-Term Practical Advice
  const adviceCard = createTextCard(
    "ai-advice-card",
    "Short-Term Practical Advice",
    insights.shortTermPracticalAdvice
  );

  fragment.append(summaryCard, conditionsGrid, listsGrid, precautionsCard, adviceCard);
  container.replaceChildren(fragment);
}

/**
 * Displays loading feedback for the weather question panel.
 *
 * @param {HTMLElement|null} container
 */
export function showAiQuestionLoading(container) {
  if (!container) {
    return;
  }

  const box = document.createElement("div");
  box.className = "ai-state-card ai-state-card--loading ai-state-card--compact";
  box.setAttribute("role", "status");
  box.setAttribute("aria-busy", "true");

  const spinner = document.createElement("div");
  spinner.className = "ai-spinner ai-spinner--small";
  spinner.setAttribute("aria-hidden", "true");

  const text = document.createElement("p");
  text.className = "ai-state-text";
  text.textContent = "Checking the current weather context…";

  box.append(spinner, text);
  container.replaceChildren(box);
}

/**
 * Displays the structured answer from POST /api/ai/weather-question.
 *
 * @param {HTMLElement|null} container
 * @param {ReturnType<import("../api/ai.js").validateQuestionResponse>} response
 */
export function renderAiQuestionAnswer(container, response) {
  if (!container || !response || !response.result) {
    return;
  }

  const { question, result, model } = response;
  const card = document.createElement("article");
  card.className = result.inScope
    ? "ai-answer-card"
    : "ai-answer-card ai-answer-card--out-of-scope";

  const header = document.createElement("div");
  header.className = "ai-answer-header";

  const questionEl = document.createElement("p");
  questionEl.className = "ai-answer-question";
  questionEl.textContent = `“${question}”`;

  const badge = document.createElement("span");
  badge.className = result.inScope
    ? "ai-scope-badge"
    : "ai-scope-badge ai-scope-badge--warning";
  badge.textContent = result.inScope ? "Weather-Scoped" : "Outside Weather Scope";

  header.append(questionEl, badge);

  const answerEl = document.createElement("p");
  answerEl.className = "ai-answer-text";
  answerEl.textContent = result.answer;

  card.append(header, answerEl);

  if (result.missingDataNote) {
    const noteEl = document.createElement("p");
    noteEl.className = "ai-missing-note";
    noteEl.textContent = `Unavailable data: ${result.missingDataNote}`;
    card.append(noteEl);
  }

  const footer = document.createElement("div");
  footer.className = "ai-answer-footer";

  if (result.basedOnFields.length > 0) {
    const fieldsWrap = document.createElement("div");
    fieldsWrap.className = "ai-fields-list";
    fieldsWrap.setAttribute("aria-label", "Weather fields referenced");
    for (const field of result.basedOnFields) {
      const chip = document.createElement("span");
      chip.className = "ai-field-chip";
      chip.textContent = field;
      fieldsWrap.append(chip);
    }
    footer.append(fieldsWrap);
  }

  const modelNote = document.createElement("span");
  modelNote.className = "ai-model-note";
  modelNote.textContent = `Answered via ${model}`;
  footer.append(modelNote);

  card.append(footer);
  container.replaceChildren(card);
}

/**
 * Clears the question response container safely.
 *
 * @param {HTMLElement|null} container
 */
export function clearAiQuestionAnswer(container) {
  if (container) {
    container.replaceChildren();
  }
}

/**
 * Updates inline validation message for the weather question input.
 *
 * @param {HTMLElement|null} messageEl
 * @param {HTMLInputElement|null} inputEl
 * @param {string} message
 * @param {"error"|"clear"} [tone="clear"]
 */
export function setAiQuestionValidation(messageEl, inputEl, message, tone = "clear") {
  if (messageEl) {
    messageEl.textContent = message;
    messageEl.className =
      tone === "error"
        ? "validation-message validation-message--error"
        : "validation-message";
  }
  if (inputEl) {
    inputEl.setAttribute("aria-invalid", tone === "error" ? "true" : "false");
  }
}

/**
 * Toggles the loading/disabled state of an AI action button.
 *
 * @param {HTMLButtonElement|null} buttonEl
 * @param {HTMLElement|null} labelEl
 * @param {boolean} isLoading
 * @param {string} idleLabel
 * @param {string} loadingLabel
 */
export function setAiButtonLoading(buttonEl, labelEl, isLoading, idleLabel, loadingLabel) {
  if (buttonEl) {
    buttonEl.disabled = isLoading;
    buttonEl.setAttribute("aria-busy", isLoading ? "true" : "false");
  }
  if (labelEl) {
    labelEl.textContent = isLoading ? loadingLabel : idleLabel;
  }
}
