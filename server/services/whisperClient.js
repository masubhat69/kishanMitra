// Server-side client for the local Faster-Whisper Python microservice.
// Keeps STT entirely local on the laptop. Never called directly from the browser.

const DEFAULT_WHISPER_URL = 'http://127.0.0.1:8000';
const DEFAULT_TIMEOUT_MS = 60_000;

class WhisperError extends Error {
  constructor(message, code = 'WHISPER_ERROR', status = 502) {
    super(message);
    this.name = 'WhisperError';
    this.code = code;
    this.status = status;
  }
}

function getBaseUrl() {
  return String(process.env.WHISPER_SERVICE_URL || DEFAULT_WHISPER_URL).replace(/\/+$/, '');
}

function getExtensionForMime(mimeType = '') {
  const mime = String(mimeType).toLowerCase();
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  return 'webm';
}

async function transcribeAudio({
  buffer,
  mimeType = 'audio/webm',
  originalName = '',
  language = 'ne',
  timeoutMs = Number(process.env.WHISPER_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
}) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new WhisperError('Audio recording is empty.', 'WHISPER_EMPTY_AUDIO', 400);
  }

  const ext = getExtensionForMime(mimeType);
  const safeName = originalName && /\.[a-z0-9]{2,5}$/i.test(originalName) ? originalName : `recording.${ext}`;

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType || 'audio/webm' }), safeName);
  // Pass 'auto' for mixed Nepali-English detection, or 'ne' / 'en'
  form.append('language', language === 'en' ? 'en' : language === 'auto' ? 'auto' : 'ne');

  let response;
  try {
    response = await fetchImpl(`${getBaseUrl()}/transcribe`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new WhisperError(
        'Speech recognition timed out. Please speak a shorter sentence and try again.',
        'WHISPER_TIMEOUT',
        504
      );
    }
    throw new WhisperError(
      'Local Faster-Whisper service is unreachable. Start voice-service/app.py on the laptop.',
      'WHISPER_UNREACHABLE',
      503
    );
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new WhisperError(
      payload.detail || payload.message || `Faster-Whisper failed (${response.status})`,
      'WHISPER_FAILED',
      response.status >= 400 && response.status < 500 ? 400 : 502
    );
  }

  const text = String(payload.text || '').trim();
  return {
    text,
    language: payload.language || language,
    durationSeconds: payload.duration ?? null,
    model: payload.model || 'faster-whisper',
  };
}

async function checkWhisperHealth({ fetchImpl = fetch, timeoutMs = 4000 } = {}) {
  try {
    const res = await fetchImpl(`${getBaseUrl()}/health`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, status: res.status, url: getBaseUrl() };
    const data = await res.json().catch(() => ({}));
    return { ok: true, model: data.model || null, device: data.device || null, url: getBaseUrl() };
  } catch (err) {
    return { ok: false, error: err?.message || 'unreachable', url: getBaseUrl() };
  }
}

module.exports = {
  WhisperError,
  getExtensionForMime,
  transcribeAudio,
  checkWhisperHealth,
};
