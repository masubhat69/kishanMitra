# KishanMitra Mobile Voice Assistant — Setup & Smartphone Demo Guide

Architecture:
```text
Smartphone Browser (HTTPS)
  -> Single HTTPS Tunnel (cloudflared / ngrok)
  -> Express Backend (localhost:5000 — serves React client/dist + /api + /uploads + /socket.io)
       -> Faster-Whisper Python STT (localhost:8000 — NOT exposed publicly)
       -> Ollama + Qwen 2.5 7B (localhost:11434 — NOT exposed publicly)
       -> MongoDB (existing database)
       -> ElevenLabs TTS API (server-side key only, graceful fallback if exhausted)
```

> **Security**: Only port `5000` (Express) is tunneled over HTTPS. Ollama (`11434`) and Faster-Whisper (`8000`) bind to `127.0.0.1` and are never exposed to the internet. `ELEVENLABS_API_KEY` stays strictly in `server/.env`.

---

## 1. One-Time Laptop Setup (Windows PowerShell)

### A. Pull Qwen 2.5 7B in Ollama
Ollama was detected at `%LOCALAPPDATA%\Programs\Ollama\ollama.exe` (not on `PATH`). Start the Ollama desktop app or run:
```powershell
& "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" serve
```
In a new terminal:
```powershell
& "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" pull qwen2.5:7b
```
Verify:
```powershell
& "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" list
```

### B. Set up Faster-Whisper Python microservice
```powershell
cd voice-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```
*(Optional, recommended for iPhone Safari `.mp4`/`.m4a` fallback: install `ffmpeg` and add it to `PATH`.)*

### C. Verify `server/.env` keys (do NOT commit `.env`)
Ensure these variable names are configured in `server/.env` (see `server/.env.example`):
- `MONGO_URI`, `JWT_SECRET` (32+ chars), `CLIENT_URL`
- `OLLAMA_BASE_URL=http://127.0.0.1:11434`
- `OLLAMA_MODEL=qwen2.5:7b`
- `WHISPER_SERVICE_URL=http://127.0.0.1:8000`
- `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL_ID=eleven_multilingual_v2`

### D. Install an HTTPS tunnel tool (one option)
- **Cloudflare Quick Tunnel (free, no account required)**: `winget install --id Cloudflare.cloudflared`
- Or **ngrok**: `winget install --id Ngrok.Ngrok`

---

## 2. Launch All Services for the Demo

### Terminal 1 — Ollama (keep running)
```powershell
& "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" serve
```

### Terminal 2 — Faster-Whisper STT (keep running)
```powershell
cd voice-service
.\.venv\Scripts\Activate.ps1
python app.py
```

### Terminal 3 — Build frontend & start Express single-origin server
```powershell
npm --prefix client run build
npm --prefix server start
```
Express serves both the built React app and `/api/*` from `http://localhost:5000`.

Quick laptop health check:
```powershell
curl.exe http://localhost:5000/api/voice/health
```
Confirm `stt.ok: true`, `llm.ok: true`, `llm.modelInstalled: true`, and `tts.apiKeyConfigured: true`.

### Terminal 4 — Expose port 5000 over HTTPS
```powershell
cloudflared tunnel --url http://localhost:5000
```
Copy the generated `https://*.trycloudflare.com` URL.

*(Optional: add that exact URL to `CLIENT_URL` in `server/.env` if you need cross-origin requests; same-origin works automatically.)*

---

## 3. Smartphone Testing Steps (Android Chrome / iPhone Safari)

1. Open the `https://*.trycloudflare.com` URL on your smartphone browser.
2. Log in with a farmer account (for seeded demo farmers, see `server/seeds/seed.js`).
3. Go to **Farmer Dashboard** → **Market** tab → **Voice Assistant** card at the top.
4. Confirm the status pills show `STT`, `Qwen 7B`, and `TTS`.
5. Tap the big circular microphone button (**बोल्न थिच्नुहोस्**), allow microphone permission, speak naturally in Nepali (or mixed Nepali-English), then tap again to stop & send.

### Suggested Judge Demo Script (Nepali)
1. **Market Price**: `"गोलभेँडाको मूल्य कति छ?"` → Replies with Biratnagar **demo reference** price (NPR 55–90/kg, clearly labeled as demo data).
2. **Create Listing (multi-turn or single turn)**: `"आज टिपेको ५० किलो गोलभेँडा ७० रुपैयाँमा बेच्नु छ"` → Extracts fields, runs spoilage risk check, displays the Confirmation Card, and speaks back the Nepali summary.
3. **Explicit Confirmation**: Tap green **पुष्टि र प्रकाशित गर्नुहोस्** (or say `"पुष्टि गर्नुहोस्"`) → Saves the real listing in MongoDB, displays the saved MongoDB ID card, and refreshes **My listings** immediately.
4. **Find Buyers**: `"गोलभेँडा किन्ने व्यापारी खोज"` → Queries real open `Demand` records in MongoDB.
5. **Collective Selling**: `"सामूहिक बिक्रीको अवसर बताऊ"` → Reads pending approvals and pooled open demands.
6. **Replay Audio**: Tap **🔊 फेरि सुन्नुहोस्**.
7. **Graceful TTS Fallback**: If ElevenLabs free quota runs out, text replies still display and browser speech synthesis acts as fallback.
