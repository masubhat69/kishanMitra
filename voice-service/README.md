# KishanMitra Faster-Whisper Service

Local speech-to-text microservice for Nepali and mixed Nepali-English farmer voice input.
Always runs on `127.0.0.1:8000` (localhost only — do NOT expose this port publicly).

## Setup (Windows PowerShell)

```powershell
cd voice-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## Run

```powershell
.\.venv\Scripts\Activate.ps1
python app.py
```

The first transcription downloads the Whisper model weights (~460 MB for `small`).

## Optional environment variables
- `WHISPER_MODEL` (default: `small`; options: `base`, `small`, `medium`, `large-v3`)
- `WHISPER_DEVICE` (default: `cpu`; set `cuda` if you have an NVIDIA GPU)
- `WHISPER_COMPUTE_TYPE` (default: `int8` for CPU, `float16` for CUDA)
- `WHISPER_PORT` (default: `8000`)

## Optional ffmpeg (recommended for iPhone Safari `.mp4`/`.m4a` fallback)
PyAV (bundled with `faster-whisper`) handles most `.webm`/`.m4a`/`.wav` files automatically. If iOS Safari recordings ever fail to decode, install `ffmpeg` and add it to `PATH`.
