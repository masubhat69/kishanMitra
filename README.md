# KishanMitra

AI-assisted direct agricultural marketplace connecting farmers across Koshi Province with vendors in Biratnagar.

## Project structure
- `client/` React + Vite frontend
- `server/` Express + MongoDB backend

## Requirements
- Node.js 22.18+ recommended (Node 22.16 may emit engine warnings for some dependencies)
- MongoDB Atlas or local MongoDB

## Setup

1. In `server/`, copy `.env.example` to `.env` and fill in your own values. Do not commit `.env`.
2. Install and run the backend:
   ```bash
   cd server
   npm install
   npm run dev
   ```
3. In another terminal, install and run the frontend:
   ```bash
   cd client
   npm install
   npm run dev
   ```
4. Open the Vite URL shown in the terminal (normally `http://localhost:5173`).

The Vite development server proxies `/api` and `/uploads` to `http://localhost:5000`. `CLIENT_URL` in the server environment should include `http://localhost:5173`.

## Environment variables
`server/.env.example` lists the required configuration keys. Use a random `JWT_SECRET` of at least 32 characters. The existing private `.env` file is deliberately not included in this source archive; copy your own local values into `server/.env`.

## Farm locations
Farmers can enter a village/tole and optionally share browser GPS coordinates while creating a listing. Coordinates are saved with the listing and the listing detail page provides a Google Maps link. Location permission is optional.

## AI capability notes
The farmer selling assistant currently uses market reference data, freshness rules, and open vendor demand to generate suggestions. It does not claim to identify crops from images unless a vision-capable model is configured. Groq Whisper is used for audio transcription when `GROQ_API_KEY` is configured. Collective selling proposes grouped supply and requires each farmer's approval before vendor confirmation.

## Security
Never commit `.env`, API keys, database credentials, or user data. Rotate any credentials that have been shared outside your private development environment.
