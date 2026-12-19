// Server-side client for local Ollama (Qwen 2.5 7B).
// Forces structured JSON responses and safely recovers from malformed output or timeouts.

const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';
const DEFAULT_OLLAMA_MODEL = 'qwen2.5:7b';
const DEFAULT_TIMEOUT_MS = 90_000;

class OllamaError extends Error {
  constructor(message, code = 'OLLAMA_ERROR', status = 502) {
    super(message);
    this.name = 'OllamaError';
    this.code = code;
    this.status = status;
  }
}

function getConfig() {
  return {
    baseUrl: String(process.env.OLLAMA_BASE_URL || DEFAULT_OLLAMA_URL).replace(/\/+$/, ''),
    model: String(process.env.OLLAMA_MODEL || DEFAULT_OLLAMA_MODEL).trim(),
    timeoutMs: Number(process.env.OLLAMA_TIMEOUT_MS) || DEFAULT_TIMEOUT_MS,
  };
}

/**
 * Extracts a JSON object from raw LLM text, tolerating markdown fences or stray text.
 */
function extractJsonObject(raw) {
  const text = String(raw || '').trim();
  if (!text) {
    throw new OllamaError('Ollama returned an empty response.', 'OLLAMA_BAD_JSON', 502);
  }

  // Direct parse first
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {
    // Fall through to fence/brace extraction
  }

  // Strip ```json ... ``` fences
  const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    try {
      const parsed = JSON.parse(fenceMatch[1].trim());
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {
      // Fall through to brace scan
    }
  }

  // First balanced JSON object substring
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(text.slice(start, end + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch {
      // Fall through
    }
  }

  throw new OllamaError('Ollama returned malformed JSON.', 'OLLAMA_BAD_JSON', 502);
}

/**
 * Sends a multi-turn chat request to local Ollama with JSON output formatting.
 */
async function chatJson({
  messages,
  model,
  temperature = 0.2,
  timeoutMs,
  fetchImpl = fetch,
}) {
  const cfg = getConfig();
  const targetModel = model || cfg.model;
  const targetTimeout = timeoutMs || cfg.timeoutMs;

  let response;
  try {
    response = await fetchImpl(`${cfg.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: targetModel,
        messages,
        stream: false,
        format: 'json',
        options: {
          temperature,
          num_ctx: 4096,
        },
      }),
      signal: AbortSignal.timeout(targetTimeout),
    });
  } catch (err) {
    if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new OllamaError(
        'Local Ollama reasoning timed out. Please try again with a shorter message.',
        'OLLAMA_TIMEOUT',
        504
      );
    }
    throw new OllamaError(
      'Local Ollama server is unreachable. Make sure Ollama is running on the laptop.',
      'OLLAMA_UNREACHABLE',
      503
    );
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errText = String(data.error || data.message || '');
    if (/not found/i.test(errText)) {
      throw new OllamaError(
        `Ollama model "${targetModel}" is not installed. Run: ollama pull ${targetModel}`,
        'OLLAMA_MODEL_MISSING',
        503
      );
    }
    throw new OllamaError(
      errText || `Ollama request failed (${response.status})`,
      'OLLAMA_FAILED',
      502
    );
  }

  const content = data?.message?.content ?? '';
  const parsed = extractJsonObject(content);
  return { parsed, rawContent: content, model: data.model || targetModel };
}

async function checkOllamaHealth({ fetchImpl = fetch, timeoutMs = 4000 } = {}) {
  const cfg = getConfig();
  try {
    const res = await fetchImpl(`${cfg.baseUrl}/api/tags`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, status: res.status, model: cfg.model };
    const data = await res.json().catch(() => ({}));
    const models = Array.isArray(data.models) ? data.models.map((m) => m.name) : [];
    const hasTargetModel = models.some(
      (name) => name === cfg.model || name.startsWith(cfg.model + ':') || cfg.model.startsWith(name)
    );
    return { ok: true, model: cfg.model, modelInstalled: hasTargetModel, availableModels: models };
  } catch (err) {
    return { ok: false, model: cfg.model, modelInstalled: false, error: err?.message || 'unreachable' };
  }
}

module.exports = {
  OllamaError,
  getConfig,
  extractJsonObject,
  chatJson,
  checkOllamaHealth,
};
