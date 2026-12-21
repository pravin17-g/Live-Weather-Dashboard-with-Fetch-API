# Live Weather Dashboard (ClearSky Weather)

A responsive, static Live Weather Dashboard built with HTML5, CSS3, and Vanilla JavaScript (ES Modules) using the free [Open-Meteo](https://open-meteo.com/) Geocoding and Forecast APIs. Search for any supported city to view real-time weather conditions, atmospheric metrics, and a five-day forecast—with zero API keys, zero frameworks, and zero build steps.

---

## 1. Project Features

- **City Search:** Search for supported cities worldwide, including accented and international names (e.g., `São Paulo`, `Zürich`, `St. John's`).
- **Real-Time Current Weather:** Displays city name, region/country, local date and time (with timezone abbreviation), current temperature in `°C`, WMO weather description, local SVG weather icon, day/night theme adaptation, feels-like temperature, humidity, wind speed, and precipitation.
- **Five-Day Forecast:** Dynamically renders five forecast cards showing weekday (`Today`, `Tue`, …), short date, weather SVG icon, condition label, daily high and low temperatures, and precipitation probability when available.
- **Complete UI States:** Handles initial prompt, empty-input validation, debounced input validation, loading spinner with disabled button, success state, city-not-found, network error, HTTP/API error, unexpected data, empty forecast, and restored previous-city states.
- **Last-City Persistence:** Remembers the last successfully searched city using `localStorage` and automatically loads its weather on reload.
- **Concurrency & Safety:** Uses `AbortController` and request IDs to prevent stale responses from overwriting newer searches. Renders all dynamic/external text safely using `textContent` and DOM APIs (no `innerHTML`).
- **Responsive Design:** Adapted for desktop (`>=1440px`), laptop (`1024–1439px`), tablet (`768–1023px`), mobile (`320–767px`), and small mobile (`<=340px`) viewports with zero horizontal overflow.

---

## 2. Technology Stack

- **Markup & Styling:** HTML5, CSS3 (Custom Properties, Flexbox, CSS Grid)
- **JavaScript:** Vanilla ES6+ JavaScript with native ES Modules
- **Networking:** Fetch API with `async`/`await`, `encodeURIComponent()`, `URLSearchParams`, and `AbortController`
- **APIs:** Open-Meteo Geocoding API & Open-Meteo Forecast API (no API key required)
- **Persistence:** Browser `localStorage`
- **Hosting:** Static hosting / GitHub Pages (`.nojekyll` included)

---

## 3. Project Folder Structure

```text
.
├── .nojekyll
├── index.html
├── README.md
├── assets/
│   └── icons/
│       ├── clear.svg
│       ├── cloudy.svg
│       ├── drizzle.svg
│       ├── favicon.svg
│       ├── fog.svg
│       ├── partly-cloudy.svg
│       ├── rain.svg
│       ├── snow.svg
│       └── thunderstorm.svg
├── css/
│   ├── base.css
│   ├── layout.css
│   ├── components.css
│   └── responsive.css
└── js/
    ├── config.js
    ├── main.js
    ├── api/
    │   ├── geocoding.js
    │   └── weather.js
    ├── modules/
    │   ├── date-utils.js
    │   ├── storage.js
    │   ├── validation.js
    │   └── weather-codes.js
    └── ui/
        ├── render-current.js
        ├── render-forecast.js
        ├── render-icons.js
        └── render-status.js
```

---

## 4. Open-Meteo API Information

All API endpoints and query parameters are centralized in [`js/config.js`](./js/config.js).

| Purpose | Endpoint | Authentication |
| --- | --- | --- |
| City Geocoding | `https://geocoding-api.open-meteo.com/v1/search` | None required |
| Weather Forecast | `https://api.open-meteo.com/v1/forecast` | None required |

---

## 5. How City Geocoding Works

Implemented in [`js/api/geocoding.js`](./js/api/geocoding.js) via `findCity(name, options)`:

1. Trims and validates user input with `validateCityInput()` (rejects blank, over-length, or invalid character strings).
2. Builds the request URL safely using `encodeURIComponent()` with `count=1`, `language=en`, and `format=json`.
3. Fetches the endpoint with `Accept: application/json` and an optional `AbortSignal`.
4. Checks `response.ok` before calling `response.json()`.
5. Validates that `results` is a non-empty array with finite `latitude`/`longitude` coordinates within valid geographic bounds (`[-90, 90]` / `[-180, 180]`).
6. Returns `{ name, country, admin1, latitude, longitude, timezone }`, or throws a structured `WeatherApiError` (`NOT_FOUND`, `NETWORK`, `HTTP`, `INVALID_DATA`, or `VALIDATION`).

---

## 6. How Weather Data Is Fetched

Implemented in [`js/api/weather.js`](./js/api/weather.js) via `getWeather(lat, lon, options)`:

1. Validates coordinate ranges before making a request.
2. Constructs query parameters safely using `URLSearchParams`:
   - `current`: `temperature_2m`, `relative_humidity_2m`, `apparent_temperature`, `is_day`, `precipitation`, `weather_code`, `wind_speed_10m`
   - `daily`: `weather_code`, `temperature_2m_max`, `temperature_2m_min`, `precipitation_probability_max`
   - `forecast_days=5`
   - `timezone=auto`
3. Checks `response.ok` before parsing JSON and validates the returned payload through `normalizeWeatherResponse()`.
4. Treats missing optional fields safely as `null` (rendered as `"—"`), and defaults missing `daily` arrays to `[]` so the empty-forecast state displays gracefully.

API calls are **never** triggered on keystrokes—only on explicit form submission or initial `localStorage` restoration.

---

## 7. How WMO Weather Codes Are Mapped

Implemented in [`js/modules/weather-codes.js`](./js/modules/weather-codes.js). Supported WMO codes map to readable labels and local SVG assets inside `assets/icons/`:

| WMO Code(s) | Description | SVG Icon |
| --- | --- | --- |
| `0` | Clear sky | `clear.svg` |
| `1`, `2` | Mainly clear, Partly cloudy | `partly-cloudy.svg` |
| `3` | Overcast | `cloudy.svg` |
| `45`, `48` | Fog, Depositing rime fog | `fog.svg` |
| `51`, `53`, `55`, `56`, `57` | Drizzle & freezing drizzle | `drizzle.svg` |
| `61`, `63`, `65`, `66`, `67`, `80`, `81`, `82` | Rain, freezing rain, rain showers | `rain.svg` |
| `71`, `73`, `75`, `77`, `85`, `86` | Snowfall, snow grains, snow showers | `snow.svg` |
| `95`, `96`, `99` | Thunderstorm (with optional hail) | `thunderstorm.svg` |
| Unknown / invalid / `null` | `Unavailable` (safe fallback) | `cloudy.svg` |

Icons are rendered exclusively through [`js/ui/render-icons.js`](./js/ui/render-icons.js) using an allowlist and safe `<img>` elements (no emoji weather icons).

---

## 8. Loading, Validation, and Application States

Implemented across [`js/ui/render-status.js`](./js/ui/render-status.js) and [`js/main.js`](./js/main.js):

- **Initial state:** Shows a welcome prompt explaining available metrics without fake weather data.
- **Debounced validation:** Validates typed input after `300ms` without making API calls.
- **Empty input:** Displays `"Please enter a city name."` and focuses the input.
- **Loading state:** Shows an animated spinner card, disables the search button, and sets `aria-busy="true"`.
- **Success state:** Displays current weather, 5-day forecast, and updates the header location pill.
- **City not found:** Displays `"City not found. Please check the city name."`
- **Network error:** Displays `"Unable to connect. Please check your internet connection."`
- **API / invalid response error:** Displays a friendly service or data error message.
- **Empty forecast:** Displays current weather alongside a clear unavailable-forecast notice card.
- **Always-recovered button state:** Restores the search button and loading flag inside `finally`, guarded by `requestId === latestRequestId`.

---

## 9. How `localStorage` Works

Implemented in [`js/modules/storage.js`](./js/modules/storage.js):

- Stores **only** the trimmed, validated city name string under key `live-weather-dashboard:last-city`.
- Saves only after **both** `findCity()` and `getWeather()` succeed for the latest active request; failed or unknown searches do not overwrite the saved city.
- On startup, automatically restores the saved city into the search input and fetches fresh live weather.
- Probes availability inside `try`/`catch` so private browsing or disabled storage never throws errors.
- Automatically removes corrupted/invalid stored values.

---

## 10. Error-Handling Summary (Submission Notes)

- **Layered error classification:** `WeatherApiError` separates `VALIDATION`, `NOT_FOUND`, `NETWORK`, `HTTP`, and `INVALID_DATA` failures so users always receive accurate, friendly feedback instead of raw stack traces.
- **Race-condition safety:** Each search creates a fresh `AbortController` and increments `latestRequestId`. Cancelled older searches rethrow `AbortError` silently and cannot overwrite newer UI state or prematurely re-enable the search button.
- **Safe parsing & missing fields:** `response.ok` is checked prior to `response.json()`; JSON parsing is wrapped in `try`/`catch`; non-numeric or missing atmospheric metrics render safely as `"—"`; `parseSafeDate()` parses Open-Meteo `YYYY-MM-DD` dates as local calendar values to avoid UTC day-shift bugs.
- **XSS protection:** All externally supplied and user-entered text is inserted via `textContent`; no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `document.write` calls exist in executable code.

---

## 11. Local Installation & Running

No package installation is required. Because the app uses JavaScript ES Modules, serve it over HTTP rather than opening `index.html` via `file://`:

```bash
# Using Python 3
python -m http.server 8000

# Or using Node.js
npx serve .
```

Open `http://localhost:8000` in a modern browser.

---

## 12. Testing Instructions

Manually verify the following scenarios while running locally:

1. **Initial state:** Clear `localStorage`, reload, and confirm the welcome prompt displays with zero console errors.
2. **Empty & invalid input:** Submit spaces (`"   "`) to confirm `"Please enter a city name."`; type `"12345"` to confirm debounced validation with zero network requests in DevTools Network tab.
3. **Valid city search:** Search `London`, `Tokyo`, and `São Paulo`; verify current weather, weather SVG icons, local time, 4 atmospheric metrics, and 5 forecast cards.
4. **Unknown city:** Search `Zzzqwxvkjplm`; confirm `"City not found. Please check the city name."` and verify previously saved city stays intact.
5. **Network offline:** Toggle DevTools Network → **Offline**, search a city, confirm `"Unable to connect. Please check your internet connection."`, and confirm the search button re-enables.
6. **Reload persistence:** Re-enable network, reload the page, and confirm the last successfully searched city loads automatically.
7. **Responsive viewports:** Check `1440×900`, `1280×800`, `768×1024`, `375×812`, and `320×700` in DevTools Device Toolbar for zero horizontal overflow and clean card alignment.

---

## 13. GitHub Pages Deployment Instructions

This repository is ready for direct static deployment from the root directory:

- Root `index.html` is present.
- All asset, CSS, and ES module imports use relative paths (`./...`).
- `.nojekyll` is present at the repository root so GitHub Pages serves files directly without Jekyll processing.

To deploy:

1. Commit and push your approved project files to the `main` branch of your GitHub repository.
2. Open the repository on GitHub and navigate to **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **Deploy from a branch**.
4. Select branch **`main`** and folder **`/ (root)`**, then click **Save**.
5. Wait for GitHub Pages to publish the site, then verify the live URL in both desktop and mobile browsers.

---

## 14. Submission Links

- **Live Application URL:** `<ADD_GITHUB_PAGES_URL_AFTER_DEPLOYMENT>`
- **GitHub Repository URL:** `<ADD_GITHUB_REPOSITORY_URL>`

---

## 15. Attribution & License

Weather and geocoding data are provided by [Open-Meteo](https://open-meteo.com/). This project is an independent educational implementation with no official affiliation or endorsement from Open-Meteo.
