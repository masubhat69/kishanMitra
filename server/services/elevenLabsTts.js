// Server-side ElevenLabs Text-to-Speech client.
// ELEVENLABS_API_KEY stays strictly on the backend and is never sent to the frontend.
// Handles missing keys, quota exhaustion, and errors gracefully so text responses still work.

const DEFAULT_MODEL_ID = 'eleven_multilingual_v2';
const DEFAULT_MAX_CHARS = 900;
const DEFAULT_TIMEOUT_MS = 20_000;

function getTtsConfig() {
  return {
    apiKey: String(process.env.ELEVENLABS_API_KEY || '').trim(),
    voiceId: String(process.env.ELEVENLABS_VOICE_ID || '').trim(),
    modelId: String(process.env.ELEVENLABS_MODEL_ID || DEFAULT_MODEL_ID).trim(),
    maxChars: Number(process.env.ELEVENLABS_MAX_CHARS) || DEFAULT_MAX_CHARS,
    enabled: process.env.ELEVENLABS_TTS_ENABLED !== 'false',
  };
}

function getTtsStatus() {
  const cfg = getTtsConfig();
  return {
    enabled: cfg.enabled,
    apiKeyConfigured: Boolean(cfg.apiKey),
    voiceIdConfigured: Boolean(cfg.voiceId),
    modelId: cfg.modelId,
  };
}

/**
 * Converts text to MP3 audio (base64) via ElevenLabs TTS.
 * Never throws for quota/config failures — returns { available: false, reason, message }
 * so the caller can deliver the text reply and let the client use fallback playback.
 */
async function synthesizeSpeech({
  text,
  timeoutMs = Number(process.env.ELEVENLABS_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
}) {
  const cfg = getTtsConfig();
  if (!cfg.enabled) {
    return { available: false, reason: 'disabled', message: 'ElevenLabs TTS is disabled by configuration.', audioBase64: null, mimeType: null };
  }
  if (!cfg.apiKey) {
    return { available: false, reason: 'missing_api_key', message: 'ELEVENLABS_API_KEY is not configured on the server.', audioBase64: null, mimeType: null };
  }
  if (!cfg.voiceId) {
    return { available: false, reason: 'missing_voice_id', message: 'ELEVENLABS_VOICE_ID is not configured on the server.', audioBase64: null, mimeType: null };
  }

  const cleaned = String(text || '').trim().slice(0, cfg.maxChars);
  if (!cleaned) {
    return { available: false, reason: 'empty_text', message: 'No text to synthesize.', audioBase64: null, mimeType: null };
  }

  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(cfg.voiceId)}?output_format=mp3_44100_128`;

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'xi-api-key': cfg.apiKey,
        'Content-Type': 'application/json',
        Accept: 'audio/mpeg',
      },
      body: JSON.stringify({
        text: cleaned,
        model_id: cfg.modelId,
        voice_settings: {
          stability: 0.45,
          similarity_boost: 0.75,
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const isTimeout = err && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return {
      available: false,
      reason: isTimeout ? 'timeout' : 'network_error',
      message: isTimeout ? 'Voice synthesis timed out.' : 'Could not reach ElevenLabs TTS service.',
      audioBase64: null,
      mimeType: null,
    };
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '');
    const isQuota = response.status === 402 || response.status === 429 || /quota|limit|credit/i.test(bodyText);
    const isAuth = response.status === 401 || response.status === 403;
    if (isAuth) {
      console.error('[elevenLabsTts] Auth/permission error:', response.status, bodyText);
    }
    return {
      available: false,
      reason: isQuota ? 'quota_exhausted' : isAuth ? 'auth_error' : 'provider_error',
      message: isQuota
        ? 'ElevenLabs free TTS allowance appears exhausted or rate-limited; showing text response.'
        : isAuth
        ? 'ElevenLabs API key lacks text_to_speech permission or is invalid. Please update ELEVENLABS_API_KEY in server/.env.'
        : `ElevenLabs TTS returned status ${response.status}.`,
      audioBase64: null,
      mimeType: null,
    };
  }

  const arrayBuffer = await response.arrayBuffer();
  if (!arrayBuffer || arrayBuffer.byteLength === 0) {
    return {
      available: false,
      reason: 'empty_audio',
      message: 'ElevenLabs returned empty audio.',
      audioBase64: null,
      mimeType: null,
    };
  }

  return {
    available: true,
    reason: null,
    message: null,
    mimeType: 'audio/mpeg',
    audioBase64: Buffer.from(arrayBuffer).toString('base64'),
    modelId: cfg.modelId,
    charactersUsed: cleaned.length,
  };
}

module.exports = {
  getTtsStatus,
  synthesizeSpeech,
};
