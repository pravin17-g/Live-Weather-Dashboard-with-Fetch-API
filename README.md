# Live Weather Dashboard (ClearSky Weather)

A full-stack weather dashboard pairing a **Vanilla HTML5 / CSS3 / ES Modules** frontend with a secure **Python FastAPI** backend integrating the **Open-Meteo** Geocoding & Forecast APIs and **Google Gemini AI** (via the official `google-genai` SDK).

---

## 1. Project Overview

- **Live Weather Search:** Geocode supported cities worldwide—including international/accented names (`São Paulo`, `Zürich`, `St. John's`)—through the FastAPI backend.
- **Current Weather & 5-Day Forecast:** Displays temperature, feels-like, humidity, wind speed, precipitation, local date/time with timezone abbreviation, day/night theming, local SVG weather icons (WMO mapped), and a 5-day outlook with rain probability.
- **AI Weather Insights (Gemini):** Generates a structured, plain-language weather breakdown covering all 8 sections: summary, temperature explanation, rain probability interpretation, wind conditions, clothing suggestions, outdoor activity recommendations, precautions, and short-term practical advice.
- **Weather-Scoped Q&A:** Lets users ask focused questions (or click suggested prompt chips) grounded strictly in the displayed Open-Meteo data. Never operates as an unrestricted general chatbot.
- **Resilient UX:** Debounced validation, loading/empty/error/warning states, duplicate-submission prevention, `AbortController` race-condition protection, `localStorage` last-city persistence, and responsive layouts from `320px` to `1440px+`.
- **Security by Design:** API keys remain strictly server-side inside `backend/.env`, CORS is origin-restricted, AI endpoints are rate-limited, request sizes are capped, error responses hide internal details, and the frontend renders all dynamic content using `textContent` (zero `innerHTML`).

---

## 2. Full-Stack Architecture

```text
┌───────────────────────────┐        HTTPS / JSON        ┌───────────────────────────────┐
│  Browser Frontend         │ ─────────────────────────► │  FastAPI Backend              │
│  HTML5 / CSS3 / ES Modules│                            │  (backend/app/main.py)        │
│                           │ ◄───────────────────────── │                               │
│  • Configurable API URL   │   Normalized weather &     │  • GET  /api/health           │
│  • Zero API keys stored   │   validated AI insights    │  • GET  /api/weather?city=... │
│  • localStorage last city │                            │  • POST /api/ai/weather-...   │
└───────────────────────────┘                            │  • CORS + size limit + rate   │
                                                         └───────┬───────────────┬───────┘
                                                                 │               │
                                                  Async httpx    │               │ google-genai SDK
                                                                 ▼               ▼
                                                     ┌──────────────────┐ ┌──────────────────┐
                                                     │ Open-Meteo APIs  │ │ Google Gemini API│
                                                     │ Geocoding +      │ │ Server-side key  │
                                                     │ Forecast (5-day) │ │ (backend/.env)   │
                                                     └──────────────────┘ └──────────────────┘
```

---

## 3. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | HTML5, CSS3 (Custom Properties, Grid, Flexbox), Vanilla ES6+ JavaScript (ES Modules), Fetch API, `localStorage` |
| **Backend** | Python 3.11+, FastAPI, Uvicorn, Pydantic v2, `httpx` (async), `python-dotenv`, `google-genai` |
| **Testing** | `pytest` (mocked Open-Meteo & Gemini), Node.js regression/security checks, headless browser E2E |
| **External APIs** | Open-Meteo Geocoding API, Open-Meteo Forecast API, Google Gemini API |

---

## 4. Folder Structure

```text
.
├── .gitignore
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
├── js/
│   ├── config.js                  # Centralized backend URL & messages
│   ├── main.js                    # App orchestration & request guards
│   ├── api/
│   │   ├── ai.js                  # FastAPI Gemini AI client
│   │   ├── geocoding.js           # Error classes & legacy geocoding module
│   │   └── weather.js             # FastAPI /api/weather client & normalizer
│   ├── modules/
│   │   ├── date-utils.js          # Timezone-safe date/time formatters
│   │   ├── storage.js             # localStorage last-city persistence
│   │   ├── validation.js          # Unicode city validation & debounce
│   │   └── weather-codes.js       # WMO weather code mapping
│   └── ui/
│       ├── render-ai.js           # Safe DOM renderer for AI insights & Q&A
│       ├── render-current.js      # Current weather hero card renderer
│       ├── render-forecast.js     # 5-day forecast card renderer
│       ├── render-icons.js        # Allowlisted local SVG icon builder
│       └── render-status.js       # Initial / loading / error / banner states
└── backend/
    ├── .env.example               # Placeholder env vars (safe to commit)
    ├── .gitignore
    ├── README.md
    ├── requirements.txt
    ├── app/
    │   ├── __init__.py
    │   ├── config.py              # Env-based Settings (secrets hidden from repr)
    │   ├── main.py                # FastAPI app factory, CORS, size limit middleware
    │   ├── routes/
    │   │   ├── ai.py              # /api/ai/weather-insights & /weather-question
    │   │   ├── health.py          # /api/health
    │   │   └── weather.py         # /api/weather?city={city}
    │   ├── schemas/
    │   │   ├── ai.py              # Strict AI request/response schemas
    │   │   ├── health.py
    │   │   └── weather.py
    │   ├── services/
    │   │   ├── gemini_service.py  # Grounded async google-genai service
    │   │   └── weather_service.py # Async httpx Open-Meteo service
    │   └── utils/
    │       ├── exceptions.py      # Consistent error envelope & handlers
    │       └── rate_limit.py      # Sliding-window IP rate limiter
    └── tests/
        ├── conftest.py
        ├── test_ai.py
        ├── test_health.py
        └── test_weather.py
```

---

## 5. Backend Setup & Environment Configuration

### Create Virtual Environment & Install Dependencies

**Windows (PowerShell):**

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

**macOS / Linux:**

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### Configure Environment Variables

Copy the example file and fill in your values locally:

```powershell
# Windows PowerShell
Copy-Item .env.example .env

# macOS / Linux
cp .env.example .env
```

`backend/.env.example` contains placeholders only:

```env
APP_NAME=Live Weather Dashboard API
APP_VERSION=1.0.0
ENVIRONMENT=development

GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash

WEATHER_API_TIMEOUT=15
GEMINI_TIMEOUT=30

FRONTEND_ORIGINS=http://localhost:5500,http://127.0.0.1:5500,http://localhost:8000,http://127.0.0.1:8000,http://localhost:3000,http://127.0.0.1:3000

AI_RATE_LIMIT_PER_MINUTE=15
MAX_REQUEST_SIZE_BYTES=65536
```

### Obtaining a Google Gemini API Key

1. Open [Google AI Studio](https://aistudio.google.com/) and sign in with your Google account.
2. Create a new API key (restrict it appropriately if supported in your project).
3. Paste the key into `GEMINI_API_KEY=` inside **`backend/.env`** only.
4. Set `GEMINI_MODEL=` to a supported Gemini model (default: `gemini-2.5-flash`).
5. **Never** place the API key in `index.html`, `js/`, `css/`, `README.md`, or commit `backend/.env` to Git.

---

## 6. Running Locally

Start the **backend** in Terminal 1:

```powershell
cd backend
.venv\Scripts\activate
uvicorn app.main:app --reload
```

- API Base URL: `http://127.0.0.1:8000`
- Health Check: `http://127.0.0.1:8000/api/health`
- Swagger UI Docs: `http://127.0.0.1:8000/docs`

Start the **frontend** in Terminal 2 from the repository root (ES Modules require HTTP, not `file://`):

```powershell
python -m http.server 5500
```

Open `http://127.0.0.1:5500` in your browser. On `localhost` / `127.0.0.1`, [`js/config.js`](./js/config.js) automatically targets `http://127.0.0.1:8000` unless overridden.

---

## 7. Frontend Backend URL Configuration

No `localhost` URL is assumed in production. [`resolveBackendBaseUrl()`](./js/config.js) checks in this exact order:

1. `window.__WEATHER_APP_CONFIG__.apiBaseUrl` (runtime JS override)
2. `<meta name="weather-api-base-url" content="https://your-api.example.com">` in [`index.html`](./index.html)
3. `http://127.0.0.1:8000` *(only when running on `localhost`, `127.0.0.1`, `[::1]`, or `file:`)*
4. `""` *(same-origin relative `/api/...` paths in production)*

---

## 8. API Endpoint Documentation

### `GET /api/health`
Returns server status, app metadata, and service availability without exposing credentials:

```json
{
  "status": "ok",
  "app_name": "Live Weather Dashboard API",
  "version": "1.0.0",
  "environment": "development",
  "services": {
    "weather_api": "available",
    "gemini_ai": "configured"
  }
}
```

### `GET /api/weather?city={city}`
Validates the city name, geocodes it via Open-Meteo, fetches current conditions + 5-day forecast, and returns normalized JSON (`city`, `timezone`, `timezone_abbreviation`, `current`, `current_units`, `daily`, `daily_units`).

Errors: `400 INVALID_CITY`, `404 CITY_NOT_FOUND`, `502 WEATHER_API_UNAVAILABLE`, `502 INVALID_WEATHER_RESPONSE`, `504 WEATHER_API_TIMEOUT`.

### `POST /api/ai/weather-insights` *(rate-limited)*
Accepts `{ "weather": <WeatherContext> }` and returns structured JSON containing all 8 fields:
- `weather_summary`
- `temperature_explanation`
- `rain_probability_interpretation`
- `wind_condition_explanation`
- `clothing_suggestions`
- `outdoor_activity_recommendations`
- `weather_precautions`
- `short_term_practical_advice`

### `POST /api/ai/weather-question` *(rate-limited)*
Accepts `{ "weather": <WeatherContext>, "question": "..." }` (2–300 chars) and returns `{ city, question, model, result: { answer, in_scope, based_on_fields, missing_data_note } }`.

AI Errors: `422 VALIDATION_ERROR`, `429 RATE_LIMIT_EXCEEDED` (with `Retry-After`), `429 AI_QUOTA_EXCEEDED`, `502 AI_AUTH_ERROR`, `502 INVALID_AI_RESPONSE`, `502 AI_UNAVAILABLE`, `503 AI_NOT_CONFIGURED`, `504 AI_TIMEOUT`.

---

## 9. Testing

### Backend Tests (pytest — mocked external APIs)

```powershell
cd backend
.venv\Scripts\pytest.exe -v
```

Covers health checks, secret non-exposure, CORS, request-size limits, valid/invalid/unknown cities, upstream timeouts/failures/invalid JSON, Gemini success & privacy checks, missing API key, quota/auth/unavailable/timeout errors, invalid Gemini outputs, payload validation, and rate limiting.

### Frontend & Manual Checks

- Verify initial state, empty/invalid input validation, live city search (`London`, `Tokyo`, `São Paulo`), unknown city `404`, backend offline handling, and `localStorage` reload restoration.
- With a valid `GEMINI_API_KEY` in `backend/.env`, test **Generate AI Insights**, quick-prompt chips, custom weather questions, and out-of-scope question rejection.
- Inspect DevTools responsive viewports (`1440×900`, `768×1024`, `375×812`, `320×700`) for zero horizontal overflow.

---

## 10. Deployment Guide (Frontend & Backend Separately)

### Backend (Render, Railway, Fly.io, Cloud Run, etc.)
1. Point the service root directory to `backend/`.
2. Install command: `pip install -r requirements.txt`
3. Start command: `uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}`
4. Health check path: `/api/health`
5. Set environment variables on the host:
   - `ENVIRONMENT=production`
   - `GEMINI_API_KEY=<your-server-side-key>`
   - `GEMINI_MODEL=gemini-2.5-flash`
   - `FRONTEND_ORIGINS=https://<your-frontend-domain>` (comma-separated, no trailing slashes)

### Frontend (GitHub Pages, Netlify, Vercel Static, etc.)
1. Set `<meta name="weather-api-base-url" content="https://<your-backend-domain>">` in [`index.html`](./index.html) (or inject `window.__WEATHER_APP_CONFIG__ = { apiBaseUrl: "https://<your-backend-domain>" }` before `js/main.js`).
2. Deploy the repository root as a static site (`.nojekyll` is already included for GitHub Pages).
3. Ensure the exact deployed frontend origin is listed in the backend's `FRONTEND_ORIGINS`.

> **Important:** GitHub Pages serves static files only—it cannot run FastAPI or store server-side secrets. Always host `backend/` on a Python-capable platform.

---

## 11. Security Notes

- Keep `backend/.env` out of Git (ignored by both root `.gitignore` and `backend/.gitignore`).
- Never expose `GEMINI_API_KEY` in frontend files, browser logs, or API responses.
- Restrict `FRONTEND_ORIGINS` in production to your exact HTTPS frontend origin(s) — never use `*` carelessly.
- Coordinates (`latitude`, `longitude`) are omitted from the prompt sent to Gemini to minimize transmitted data.
- Dynamic UI text is rendered strictly via `textContent` and DOM APIs (`createElement`/`replaceChildren`) with zero `innerHTML`.
- The built-in AI rate limiter is in-memory per process; if running multiple workers/replicas in production, back rate limiting with a shared store (e.g., Redis).

---

## 12. Attribution

Weather and geocoding data are provided by [Open-Meteo](https://open-meteo.com/). AI weather explanations are generated server-side via Google Gemini.
