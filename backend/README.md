# Live Weather Dashboard — FastAPI Backend

Production-ready Python **FastAPI** backend for the **Live Weather Dashboard (ClearSky Weather)**, providing normalized Open-Meteo weather data and secure, server-side Google Gemini AI weather insights.

---

## Requirements

- Python 3.11+
- Google Gemini API key (optional for weather endpoints; required for live AI endpoints)

---

## Local Installation (Windows PowerShell)

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
Copy-Item .env.example .env
```

> **macOS / Linux:** replace activation with `source .venv/bin/activate` and copy with `cp .env.example .env`.

Edit `backend/.env` and set your newly generated `GEMINI_API_KEY`. **Never commit `.env` or paste real keys into source files, docs, or chat logs.**

---

## Environment Variables

See [`.env.example`](./.env.example) for placeholders:

| Variable | Default | Description |
| --- | --- | --- |
| `APP_NAME` | `Live Weather Dashboard API` | Display name returned by `/api/health` and OpenAPI docs |
| `APP_VERSION` | `1.0.0` | API version string |
| `ENVIRONMENT` | `development` | `development` or `production` |
| `GEMINI_API_KEY` | *(empty)* | Server-side Google Gemini API key (never exposed) |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Configurable Gemini model name |
| `WEATHER_API_TIMEOUT` | `15` | Timeout in seconds for Open-Meteo requests (`1–60`) |
| `GEMINI_TIMEOUT` | `30` | Timeout in seconds for Gemini requests (`1–120`) |
| `FRONTEND_ORIGINS` | local dev origins | Comma-separated allowed CORS origins (no trailing slash) |
| `AI_RATE_LIMIT_PER_MINUTE` | `15` | Per-IP rate limit for `/api/ai/*` endpoints |
| `MAX_REQUEST_SIZE_BYTES` | `65536` | Maximum allowed request body size in bytes |

---

## Running Locally

```powershell
cd backend
.venv\Scripts\activate
uvicorn app.main:app --reload
```

- Health check: `http://127.0.0.1:8000/api/health`
- Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

---

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service status & availability (never exposes secrets) |
| `GET` | `/api/weather?city={city}` | Geocoding + current weather + 5-day forecast via Open-Meteo |
| `POST` | `/api/ai/weather-insights` | Structured 8-field weather analysis via Gemini (rate-limited) |
| `POST` | `/api/ai/weather-question` | Context-scoped weather Q&A via Gemini (rate-limited) |

All error responses follow a consistent JSON envelope:

```json
{
  "error": {
    "code": "CITY_NOT_FOUND",
    "message": "City not found. Please check the city name."
  }
}
```

---

## Running Automated Tests

All automated tests mock Open-Meteo and Gemini calls so no API quota is consumed:

```powershell
cd backend
.venv\Scripts\pytest.exe -v
```

---

## Production Startup Command

```bash
uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}
```

Configure `ENVIRONMENT=production`, `GEMINI_API_KEY`, `GEMINI_MODEL`, and exact `FRONTEND_ORIGINS` (your deployed frontend domain) on your hosting platform.
