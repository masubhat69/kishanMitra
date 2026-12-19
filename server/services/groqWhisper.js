// Server-side Groq Whisper speech-to-text client.
// Uses process.env.GROQ_API_KEY strictly on the backend — never exposed to the frontend.

const DEFAULT_GROQ_MODEL = 'whisper-large-v3';
const DEFAULT_TIMEOUT_MS = 45_000;

class GroqWhisperError extends Error {
  constructor(message, code = 'GROQ_STT_ERROR', status = 502) {
    super(message);
    this.name = 'GroqWhisperError';
    this.code = code;
    this.status = status;
  }
}

function getStatus() {
  return {
    provider: 'groq',
    configured: Boolean(String(process.env.GROQ_API_KEY || '').trim()),
    model: String(process.env.GROQ_SPEECH_MODEL || DEFAULT_GROQ_MODEL).trim(),
  };
}

function extensionForMime(mimeType = '') {
  const mime = String(mimeType).toLowerCase();
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('mpeg') || mime.includes('mp3')) return 'mp3';
  return 'webm';
}

async function transcribeWithGroq({
  buffer,
  mimeType = 'audio/webm',
  originalName = '',
  language = 'ne',
  timeoutMs = Number(process.env.GROQ_STT_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
}) {
  const apiKey = String(process.env.GROQ_API_KEY || '').trim();
  if (!apiKey) {
    throw new GroqWhisperError('GROQ_API_KEY is not configured in server/.env.', 'GROQ_KEY_MISSING', 503);
  }
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new GroqWhisperError('Audio recording is empty.', 'GROQ_EMPTY_AUDIO', 400);
  }

  const ext = extensionForMime(mimeType);
  const safeName = originalName && /\.[a-z0-9]{2,5}$/i.test(originalName) ? originalName : `voice.${ext}`;
  const model = String(process.env.GROQ_SPEECH_MODEL || DEFAULT_GROQ_MODEL).trim();

  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mimeType || 'audio/webm' }), safeName);
  form.append('model', model);
  form.append('response_format', 'json');
  if (language === 'ne' || language === 'en') {
    form.append('language', language);
  }
  form.append(
    'prompt',
    'किसान मित्र। नमस्कार, मसँग ५० किलो टमाटर छ। विराटनगरमा बेच्न चाहन्छु। गोलभेँडा, आलु, काउली, बन्दा, प्याज, साग, काँक्रो, गाजर, मल, युरिया, डिएपी, बीउ, बोरा, किलो, रुपैयाँ, अर्डर, रद्द।'
  );

  let response;
  try {
    response = await fetchImpl('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new GroqWhisperError('Groq Whisper transcription timed out.', 'GROQ_STT_TIMEOUT', 504);
    }
    throw new GroqWhisperError('Could not reach Groq Whisper API.', 'GROQ_STT_UNREACHABLE', 503);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new GroqWhisperError(
      data.error?.message || `Groq Whisper failed (${response.status})`,
      'GROQ_STT_FAILED',
      response.status === 401 || response.status === 403 ? 503 : 502
    );
  }

  return {
    text: String(data.text || '').trim(),
    language: language || 'ne',
    model,
    provider: 'groq',
  };
}

module.exports = {
  GroqWhisperError,
  getStatus,
  transcribeWithGroq,
};
