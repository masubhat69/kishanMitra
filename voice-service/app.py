"""
KishanMitra Local Faster-Whisper Speech-to-Text Microservice.
Runs strictly on localhost (127.0.0.1:8000) — never expose this port publicly.
Supports Android (webm/opus), iPhone (mp4/m4a/aac), ogg, wav, and mp3 uploads.
"""

import os
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import JSONResponse
from faster_whisper import WhisperModel

WHISPER_MODEL_NAME = os.getenv("WHISPER_MODEL", "small")
WHISPER_DEVICE = os.getenv("WHISPER_DEVICE", "cpu")
WHISPER_COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
MAX_AUDIO_BYTES = int(os.getenv("WHISPER_MAX_BYTES", str(15 * 1024 * 1024)))

# Light domain prompt helps Faster-Whisper recognize Nepali crop names & mixed terms
NEPALI_DOMAIN_PROMPT = (
    "किसान मित्र। गोलभेँडा, आलु, काउली, बन्दा, प्याज, साग, काँक्रो, गाजर, "
    "किलो, रुपैयाँ, विराटनगर, मोरङ, सुनसरी, झापा, धनकुटा, इलाम, tomato, potato, kg, NPR."
)

app = FastAPI(title="KishanMitra Faster-Whisper STT", version="1.0.0")

_model: Optional[WhisperModel] = None
_model_lock = threading.Lock()


def get_model() -> WhisperModel:
    global _model
    if _model is None:
        with _model_lock:
            if _model is None:
                _model = WhisperModel(
                    WHISPER_MODEL_NAME,
                    device=WHISPER_DEVICE,
                    compute_type=WHISPER_COMPUTE_TYPE,
                )
    return _model


def convert_to_wav_if_possible(src_path: str) -> Optional[str]:
    """Optional ffmpeg fallback for unusual browser containers (e.g. iOS mp4 edge cases)."""
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        return None
    wav_path = src_path + ".converted.wav"
    try:
        proc = subprocess.run(
            [ffmpeg_bin, "-y", "-i", src_path, "-ar", "16000", "-ac", "1", wav_path],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=30,
        )
        if proc.returncode == 0 and os.path.exists(wav_path) and os.path.getsize(wav_path) > 0:
            return wav_path
    except Exception:
        pass
    if os.path.exists(wav_path):
        try:
            os.remove(wav_path)
        except OSError:
            pass
    return None


@app.get("/health")
def health():
    return {
        "ok": True,
        "model": WHISPER_MODEL_NAME,
        "device": WHISPER_DEVICE,
        "computeType": WHISPER_COMPUTE_TYPE,
        "modelLoaded": _model is not None,
        "ffmpegAvailable": bool(shutil.which("ffmpeg")),
    }


@app.post("/transcribe")
async def transcribe(
    file: UploadFile = File(...),
    language: str = Form("ne"),
):
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio file exceeds 15 MB limit.")

    suffix = Path(file.filename or "recording.webm").suffix.lower()
    if suffix not in {".webm", ".m4a", ".mp4", ".aac", ".ogg", ".wav", ".mp3"}:
        suffix = ".webm"

    temp_src = None
    temp_wav = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(data)
            temp_src = tmp.name

        lang_param = None if language == "auto" else ("en" if language == "en" else "ne")
        prompt = NEPALI_DOMAIN_PROMPT if lang_param in ("ne", None) else None

        model = get_model()

        def run_whisper(audio_path: str):
            segments, info = model.transcribe(
                audio_path,
                language=lang_param,
                initial_prompt=prompt,
                vad_filter=True,
                beam_size=3,
            )
            text = " ".join(seg.text.strip() for seg in segments if seg.text and seg.text.strip()).strip()
            return text, info

        try:
            text, info = run_whisper(temp_src)
        except Exception as first_err:
            # Retry once with ffmpeg conversion to 16 kHz mono WAV if ffmpeg is available
            temp_wav = convert_to_wav_if_possible(temp_src)
            if not temp_wav:
                raise HTTPException(
                    status_code=422,
                    detail=f"Could not decode audio format ({suffix}). Install ffmpeg or try again. Error: {first_err}",
                )
            text, info = run_whisper(temp_wav)

        return JSONResponse(
            {
                "text": text,
                "language": getattr(info, "language", lang_param or "ne"),
                "languageProbability": round(float(getattr(info, "language_probability", 0.0)), 3),
                "duration": round(float(getattr(info, "duration", 0.0)), 2),
                "model": WHISPER_MODEL_NAME,
            }
        )
    finally:
        for p in (temp_src, temp_wav):
            if p and os.path.exists(p):
                try:
                    os.remove(p)
                except OSError:
                    pass


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("WHISPER_PORT", "8000"))
    # Bind strictly to localhost so the STT service is never exposed directly to the internet
    uvicorn.run("app:app", host="127.0.0.1", port=port, reload=False)
