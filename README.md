# Vibe Dating Platform (Backend + Frontend Starter)

## Stack
- Backend: Django + DRF + Channels
- Database: PostgreSQL
- Cache/Realtime: Redis
- Frontend: React (Vite) + Tailwind + Framer Motion

## Features Included In This Starter
- Vibe-based candidate scoring (music + movie + coding style overlap)
- Swipe Right / Swipe Left APIs
- Temporary hide support for left-swipe profiles
- Instant match detection (`Its a Match!` response)
- Blind date room with 24-hour reveal timer
- OTP request + verify API skeleton
- Encrypted chat messages (Fernet) + WebSocket consumer
- Neon glass swipe UI with stacking cards + LIKE/NOPE overlays
- Basic haptic feedback support on mobile (`navigator.vibrate`)

## Folder Structure
- backend/
- frontend/

## Backend Setup
1. Create and activate virtual env.
2. Install dependencies:
   - `pip install -r requirements.txt`
3. Copy env file:
   - `cp .env.example .env` (Windows PowerShell: `Copy-Item .env.example .env`)
4. Run migrations:
   - `python manage.py makemigrations`
   - `python manage.py migrate`
5. Start server:
   - `python manage.py runserver`

## Production Run (No runserver warning)
Use the production script from `backend/`:

- ASGI (recommended, supports websocket chat):
   - `powershell -ExecutionPolicy Bypass -File .\start_production.ps1 -ServerType asgi`

- WSGI (HTTP only, no websocket chat):
   - `powershell -ExecutionPolicy Bypass -File .\start_production.ps1 -ServerType wsgi`

Optional flags:
- `-HostAddress 0.0.0.0 -Port 8000`
- `-SkipMigrate`
- `-SkipCollectStatic`

### Important Backend Endpoints
- `POST /api/accounts/register/`
- `POST /api/accounts/login/`
- `POST /api/accounts/otp/request/`
- `POST /api/accounts/otp/verify/`
- `GET,PATCH /api/accounts/me/profile/`
- `GET /api/matching/candidates/?max_distance_km=25`
- `POST /api/matching/swipe/`
- `GET /api/matching/matches/`
- `GET /api/matching/blind-reveal/<match_id>/`
- `GET /api/chat/matches/<match_id>/messages/`
- `POST /api/chat/matches/<match_id>/messages/send/`
- `WS /ws/chat/<match_id>/`

## Frontend Setup
1. Install dependencies:
   - `npm install`
2. Start dev server:
   - `npm run dev`

## Next Recommended Enhancements
- JWT auth + refresh tokens for production mobile/web clients
- Real OTP provider (Twilio/MSG91/SendGrid)
- PostGIS for accurate geo queries at scale
- Push notifications for new matches/messages
- Moderation and anti-abuse controls
