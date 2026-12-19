import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { useLanguage } from '../context/LanguageContext';
import { cropLabel, districtLabel, riskLabel, localizedError } from '../lib/i18n';

function pickSupportedAudioMime() {
  if (typeof window === 'undefined' || !window.MediaRecorder) return { mimeType: '', ext: 'webm' };
  const candidates = [
    { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
    { mimeType: 'audio/webm', ext: 'webm' },
    { mimeType: 'audio/mp4', ext: 'm4a' },
    { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: '', ext: 'webm' };
}

function base64ToBlobUrl(base64, mimeType = 'audio/mpeg') {
  const bytes = atob(base64);
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) arr[i] = bytes.charCodeAt(i);
  return URL.createObjectURL(new Blob([arr], { type: mimeType }));
}

const PROMPT_KEY_TEXT = {
  ne: {
    sell: 'मसँग ५० किलो टमाटर छ, बेच्न चाहन्छु।',
    buy: 'मलाई दुई बोरा युरिया मल किन्नु छ।',
    order: 'मेरो अर्डर कहाँ पुग्यो?',
    buyers: 'मेरो टमाटर किन्ने व्यापारी खोजिदिनुहोस्।',
    prices: 'गोलभेँडाको मूल्य कति छ?',
  },
  en: {
    sell: 'I have 50 kg of tomato to sell',
    buy: 'I want to buy 2 bags of urea fertilizer',
    order: 'Where is my order?',
    buyers: 'Find buyers for my tomato',
    prices: 'What is the price of tomato?',
  },
};

export default function VoiceAssistant({
  ne = true,
  initialMode = 'voice',
  initialPromptKey = '',
  standalone = false,
  onListingPublished,
}) {
  const { t } = useLanguage();
  const [sessionId, setSessionId] = useState(null);
  const [sessionState, setSessionState] = useState('active');
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState(null);
  const [pendingAction, setPendingAction] = useState(null);
  const [buyerMatches, setBuyerMatches] = useState([]);
  const [productResults, setProductResults] = useState([]);
  const [productQuantities, setProductQuantities] = useState({});
  const [orderResults, setOrderResults] = useState([]);
  const [collectiveInfo, setCollectiveInfo] = useState(null);
  const [marketInfo, setMarketInfo] = useState(null);
  const [publishedListing, setPublishedListing] = useState(null);
  const [createdOrder, setCreatedOrder] = useState(null);
  const [createdDemand, setCreatedDemand] = useState(null);
  const [cancelledOrder, setCancelledOrder] = useState(null);
  const [health, setHealth] = useState(null);

  const [mode, setMode] = useState(initialMode === 'text' ? 'text' : 'voice');
  const [recording, setRecording] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ttsNotice, setTtsNotice] = useState('');
  const [textInput, setTextInput] = useState('');
  const [recognizedTranscript, setRecognizedTranscript] = useState('');
  const [editingTranscript, setEditingTranscript] = useState(false);
  const [lastAudioUrl, setLastAudioUrl] = useState('');
  const [lastReplyText, setLastReplyText] = useState('');

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);
  const audioRef = useRef(null);
  const endRef = useRef(null);
  const audioUrlRef = useRef('');
  const mimeRef = useRef({ mimeType: '', ext: 'webm' });

  const lang = ne ? 'ne' : 'en';
  const initialLangRef = useRef(lang);
  const promptAppliedRef = useRef(false);

  const isInsecureOrigin =
    typeof window !== 'undefined' &&
    window.isSecureContext === false &&
    !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);

  const visualState = busy
    ? 'processing'
    : recording
    ? 'listening'
    : speaking
    ? 'speaking'
    : 'idle';

  useEffect(() => {
    api('/voice/health')
      .then(setHealth)
      .catch(() => setHealth(null));

    api('/voice/sessions', {
      method: 'POST',
      body: JSON.stringify({ language: initialLangRef.current }),
    })
      .then((s) => {
        setSessionId(s.sessionId);
        setSessionState(s.state || 'active');
        setDraft(s.draftListing || null);
        setPendingAction(s.pendingAction || null);
        if (Array.isArray(s.messages) && s.messages.length) {
          setMessages(s.messages);
        }
        if (initialPromptKey && !promptAppliedRef.current) {
          const preset = PROMPT_KEY_TEXT[initialLangRef.current]?.[initialPromptKey];
          if (preset) {
            promptAppliedRef.current = true;
            setTextInput(preset);
          }
        }
      })
      .catch(() => {});

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (streamRef.current) streamRef.current.getTracks().forEach((tr) => tr.stop());
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [initialPromptKey]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, busy, publishedListing]);

  function stopSpeaking() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }

  function speakBrowserFallback(text) {
    if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const vs = window.speechSynthesis.getVoices();
      const nepaliOrHindiVoice =
        vs.find((v) => /^ne(-|_)/i.test(v.lang)) ||
        vs.find((v) => /^hi(-|_)/i.test(v.lang));
      if (ne && !nepaliOrHindiVoice) {
        setSpeaking(false);
        return;
      }
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = ne ? (nepaliOrHindiVoice?.lang || 'ne-NP') : 'en-US';
      if (ne && nepaliOrHindiVoice) {
        u.voice = nepaliOrHindiVoice;
      }
      u.onstart = () => setSpeaking(true);
      u.onend = () => setSpeaking(false);
      u.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(u);
    } catch {
      setSpeaking(false);
    }
  }

  function applyAudioAndPlay(tts, replyText) {
    stopSpeaking();
    setLastReplyText(replyText || '');
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = '';
    }

    if (tts && tts.available && tts.audioBase64) {
      setTtsNotice('');
      const url = base64ToBlobUrl(tts.audioBase64, tts.mimeType || 'audio/mpeg');
      audioUrlRef.current = url;
      setLastAudioUrl(url);
      if (audioRef.current) {
        audioRef.current.src = url;
        audioRef.current.play().catch(() => {
          setSpeaking(false);
          setTtsNotice(t('ai.autoplayBlocked'));
        });
      }
      return;
    }

    setLastAudioUrl('');
    if (tts && tts.reason && tts.reason !== 'skipped') {
      setTtsNotice(tts.reason === 'quota_exhausted' ? t('ai.ttsQuota') : t('ai.ttsFallback'));
    }
    speakBrowserFallback(replyText);
  }

  function handleTurnResponse(res, fallbackUserText = '') {
    if (res.sessionId) setSessionId(res.sessionId);
    setSessionState(res.sessionState || 'active');
    setDraft(res.draftListing || null);
    setPendingAction(res.pendingAction || null);
    setBuyerMatches(Array.isArray(res.buyerMatches) ? res.buyerMatches : []);
    setProductResults(Array.isArray(res.productResults) ? res.productResults : []);
    setOrderResults(Array.isArray(res.orderResults) ? res.orderResults : []);
    setCollectiveInfo(res.collectiveInfo || null);
    setMarketInfo(res.marketInfo || null);

    if (res.transcript) {
      setRecognizedTranscript(res.transcript);
      setEditingTranscript(false);
    }

    const userText = res.transcript || fallbackUserText;
    setMessages((prev) => [
      ...prev,
      ...(userText ? [{ role: 'user', content: userText, createdAt: new Date().toISOString() }] : []),
      { role: 'assistant', content: res.replyText, createdAt: new Date().toISOString() },
    ]);

    if (res.publishedListing && (res.publishedListing._id || res.publishedListing.id)) {
      setPublishedListing(res.publishedListing);
      if (typeof onListingPublished === 'function') onListingPublished(res.publishedListing);
    }
    if (res.createdOrder) setCreatedOrder(res.createdOrder);
    if (res.createdDemand) setCreatedDemand(res.createdDemand);
    if (res.cancelledOrder) setCancelledOrder(res.cancelledOrder);

    applyAudioAndPlay(res.tts, res.replyText);
  }

  async function selectProductForOrder(product) {
    if (!sessionId || busy) return;
    const qty = Number(productQuantities[product._id] || 1);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError(ne ? 'कृपया मान्य परिमाण लेख्नुहोस्।' : 'Please enter a valid quantity.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await api(`/voice/sessions/${encodeURIComponent(sessionId)}/select-product`, {
        method: 'POST',
        body: JSON.stringify({ productId: product._id, quantity: qty, language: lang }),
      });
      setSessionState(res.sessionState || 'awaiting_confirmation');
      setPendingAction(res.pendingAction || null);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.replyText, createdAt: new Date().toISOString() },
      ]);
      applyAudioAndPlay(res.tts, res.replyText);
    } catch (err) {
      setError(localizedError(err.message, ne));
    } finally {
      setBusy(false);
    }
  }

  async function sendAudioBlob(blob) {
    setBusy(true);
    setError('');
    try {
      const fd = new FormData();
      const ext = mimeRef.current.ext || 'webm';
      fd.append('audio', blob, `farmer-voice.${ext}`);
      fd.append('language', lang);
      fd.append('sttLanguage', lang);
      if (sessionId) fd.append('sessionId', sessionId);
      const res = await api('/voice/turn', { method: 'POST', body: fd });
      handleTurnResponse(res);
    } catch (err) {
      setError(localizedError(err.message, ne));
    } finally {
      setBusy(false);
    }
  }

  async function sendTextTurn(overrideText) {
    const content = String(overrideText ?? textInput).trim();
    if (!content || busy || recording) return;
    setBusy(true);
    setError('');
    setTextInput('');
    try {
      const res = await api('/voice/turn', {
        method: 'POST',
        body: JSON.stringify({ sessionId, text: content, language: lang }),
      });
      handleTurnResponse(res, content);
    } catch (err) {
      setError(localizedError(err.message, ne));
    } finally {
      setBusy(false);
    }
  }

  async function startRecording() {
    setError('');
    setTtsNotice('');
    stopSpeaking();

    if (isInsecureOrigin) {
      setError(t('ai.httpsWarning'));
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      setError(t('ai.micUnsupported'));
      return;
    }

    if (audioRef.current) {
      audioRef.current.load();
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const chosen = pickSupportedAudioMime();
      mimeRef.current = chosen;
      chunksRef.current = [];

      const recorder = chosen.mimeType
        ? new MediaRecorder(stream, { mimeType: chosen.mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        const blobType = chosen.mimeType || recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: blobType });
        chunksRef.current = [];
        setRecordSeconds(0);
        if (blob.size < 400) {
          setError(t('ai.tooShort'));
          return;
        }
        sendAudioBlob(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setError(t('ai.micDenied'));
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  }

  async function confirmPublish() {
    if (!sessionId || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await api(`/voice/sessions/${encodeURIComponent(sessionId)}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ language: lang }),
      });
      setSessionState(res.sessionState || 'confirmed');
      setPendingAction(null);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.replyText, createdAt: new Date().toISOString() },
      ]);
      if (res.listing && (res.listing._id || res.listing.id)) {
        setPublishedListing(res.listing);
        if (typeof onListingPublished === 'function') onListingPublished(res.listing);
      }
      if (res.createdOrder) setCreatedOrder(res.createdOrder);
      if (res.createdDemand) setCreatedDemand(res.createdDemand);
      if (res.cancelledOrder) setCancelledOrder(res.cancelledOrder);
      applyAudioAndPlay(res.tts, res.replyText);
    } catch (err) {
      setError(localizedError(err.message, ne));
    } finally {
      setBusy(false);
    }
  }

  async function cancelDraft() {
    if (!sessionId || busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await api(`/voice/sessions/${encodeURIComponent(sessionId)}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ language: lang }),
      });
      setSessionState(res.sessionState || 'cancelled');
      setDraft(null);
      setPendingAction(null);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.replyText, createdAt: new Date().toISOString() },
      ]);
    } catch (err) {
      setError(localizedError(err.message, ne));
    } finally {
      setBusy(false);
    }
  }

  async function endConversation() {
    stopRecording();
    stopSpeaking();
    setDraft(null);
    setPendingAction(null);
    setBuyerMatches([]);
    setProductResults([]);
    setOrderResults([]);
    setCollectiveInfo(null);
    setMarketInfo(null);
    setPublishedListing(null);
    setCreatedOrder(null);
    setCreatedDemand(null);
    setCancelledOrder(null);
    setRecognizedTranscript('');
    setEditingTranscript(false);
    setError('');
    setTtsNotice('');
    setLastReplyText('');
    setLastAudioUrl('');
    try {
      const s = await api('/voice/sessions', {
        method: 'POST',
        body: JSON.stringify({ language: lang }),
      });
      setSessionId(s.sessionId);
      setSessionState(s.state || 'active');
    } catch {
      setSessionId(null);
      setSessionState('active');
    }
    setMessages([{ role: 'assistant', content: t('ai.conversationEnded'), createdAt: new Date().toISOString() }]);
  }

  function replayLastAudio() {
    stopSpeaking();
    if (lastAudioUrl && audioRef.current) {
      audioRef.current.currentTime = 0;
      audioRef.current.play().catch(() => speakBrowserFallback(lastReplyText));
    } else if (lastReplyText) {
      speakBrowserFallback(lastReplyText);
    }
  }

  const quickPrompts = Object.values(PROMPT_KEY_TEXT[lang] || PROMPT_KEY_TEXT.ne);
  const hasDraftDetails = draft && (draft.crop || draft.quantityKg || draft.pricePerKg);

  const stateLabel =
    visualState === 'listening'
      ? t('ai.stateListening')
      : visualState === 'processing'
      ? t('ai.stateProcessing')
      : visualState === 'speaking'
      ? t('ai.stateSpeaking')
      : t('ai.stateIdle');

  return (
    <section
      className={`voice-assistant glass panel ${standalone ? 'is-standalone' : ''}`}
      aria-label={t('ai.entryTitle')}
    >
      <div className="voice-head">
        <div>
          <p className="kicker">✦ {t('appName')} · {t('ai.convKicker')}</p>
          <h1>{t('ai.convTitle')}</h1>
          <p className="muted small">{t('ai.convLead')}</p>
        </div>

        <div className="voice-meta-right">
          <span className="voice-lang-badge">{t('lang.label')}: {ne ? t('lang.ne') : t('lang.en')}</span>
          {health && (
            <div className="voice-status-pills" aria-label={t('status.title')}>
              <span className={`voice-pill ${health.stt?.ok ? 'ok' : ''}`}>{t('ai.sttLabel')}</span>
              <span className={`voice-pill ${health.llm?.ok && health.llm?.modelInstalled ? 'ok' : ''}`}>{t('ai.llmLabel')}</span>
              <span className={`voice-pill ${health.tts?.apiKeyConfigured && health.tts?.voiceIdConfigured ? 'ok' : ''}`}>{t('ai.ttsLabel')}</span>
            </div>
          )}
        </div>
      </div>

      {/* Mode switch: Voice primary vs Text interface */}
      <div className="voice-mode-toggle">
        <button
          type="button"
          className={`ai-lang-pill ${mode === 'voice' ? 'active' : ''}`}
          onClick={() => setMode('voice')}
        >
          🎙️ {t('ai.switchToVoice')}
        </button>
        <button
          type="button"
          className={`ai-lang-pill ${mode === 'text' ? 'active' : ''}`}
          onClick={() => setMode('text')}
        >
          ⌨️ {t('ai.switchToText')}
        </button>
      </div>

      {isInsecureOrigin && <p className="error">⚠️ {t('ai.httpsWarning')}</p>}

      {/* Voice interaction stage */}
      {mode === 'voice' && (
        <div className="voice-mic-stage">
          <div className={`voice-state-chip state-${visualState}`} role="status" aria-live="polite">
            <span className="voice-state-dot" aria-hidden="true" />
            {stateLabel}
            {recording ? ` · ${recordSeconds}s` : ''}
          </div>

          {/* Animated waveform visualizer */}
          <div className={`voice-waveform state-${visualState}`} aria-hidden="true">
            {Array.from({ length: 11 }).map((_, idx) => (
              <span key={idx} style={{ '--bar-i': idx }} />
            ))}
          </div>

          <button
            type="button"
            className={`voice-mic-btn ${recording ? 'is-recording' : ''} ${busy ? 'is-busy' : ''} ${speaking ? 'is-speaking' : ''}`}
            onClick={recording ? stopRecording : startRecording}
            disabled={busy}
            aria-pressed={recording}
            aria-label={recording ? t('ai.stopListening') : t('ai.speakNow')}
          >
            <span className="voice-mic-icon" aria-hidden="true">
              {busy ? '⏳' : recording ? '■' : speaking ? '🔊' : '🎙️'}
            </span>
            <span className="voice-mic-label">
              {busy
                ? t('ai.stateProcessing')
                : recording
                ? t('ai.stopListening')
                : t('ai.speakNow')}
            </span>
          </button>

          {/* Audio & session controls */}
          <div className="voice-control-row">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={replayLastAudio}
              disabled={!lastReplyText}
            >
              🔊 {t('ai.replay')}
            </button>
            {speaking && (
              <button type="button" className="btn btn-cancel" onClick={stopSpeaking}>
                ⏹ {t('ai.stopSpeaking')}
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={endConversation}>
              {t('ai.endConversation')}
            </button>
          </div>
        </div>
      )}

      <audio
        ref={audioRef}
        hidden
        playsInline
        onPlay={() => setSpeaking(true)}
        onEnded={() => setSpeaking(false)}
        onPause={() => setSpeaking(false)}
        onError={() => setSpeaking(false)}
      />

      {/* Quick topic chips */}
      <div className="voice-chips">
        {quickPrompts.map((p) => (
          <button
            key={p}
            type="button"
            className="voice-chip"
            disabled={busy || recording}
            onClick={() => sendTextTurn(p)}
          >
            {p}
          </button>
        ))}
      </div>

      {error && <p className="error">{error}</p>}
      {ttsNotice && <p className="muted small voice-tts-note">{ttsNotice}</p>}

      {/* Recognized transcript with correction capability */}
      {recognizedTranscript && (
        <div className="voice-transcript-box glass panel">
          <div className="voice-transcript-head">
            <small className="kicker">
              {ne ? 'सुनिएको वाक्य' : 'Recognized Transcript'}
            </small>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setEditingTranscript((v) => !v)}
            >
              ✏️ {editingTranscript ? (ne ? 'बन्द गर्नुहोस्' : 'Close') : (ne ? 'सच्याउनुहोस्' : 'Edit')}
            </button>
          </div>
          {editingTranscript ? (
            <form
              className="voice-text-form"
              onSubmit={(e) => {
                e.preventDefault();
                setEditingTranscript(false);
                sendTextTurn(recognizedTranscript);
              }}
            >
              <input
                value={recognizedTranscript}
                onChange={(e) => setRecognizedTranscript(e.target.value)}
                disabled={busy || recording}
              />
              <button type="submit" className="btn btn-confirm" disabled={busy || !recognizedTranscript.trim()}>
                {ne ? 'सच्याएर पठाउनुहोस्' : 'Re-send'}
              </button>
            </form>
          ) : (
            <p className="voice-transcript-text">{recognizedTranscript}</p>
          )}
        </div>
      )}

      {/* Conversation transcript */}
      <div className="voice-thread" aria-live="polite">
        {messages.length === 0 ? (
          <p className="empty-state voice-empty">{t('ai.emptyThread')}</p>
        ) : (
          messages.map((m, idx) => (
            <div key={idx} className={`voice-bubble ${m.role === 'user' ? 'is-user' : 'is-ai'}`}>
              <small>{m.role === 'user' ? t('ai.youLabel') : t('ai.aiLabel')}</small>
              <p>{m.content}</p>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {/* Confirmation card before publishing any listing */}
      {hasDraftDetails && sessionState !== 'confirmed' && sessionState !== 'cancelled' && (
        <div className={`voice-draft-card ${sessionState === 'awaiting_confirmation' ? 'ready' : ''}`}>
          <p className="kicker">
            {sessionState === 'awaiting_confirmation' ? `✓ ${t('ai.draftReady')}` : t('ai.draftProgress')}
          </p>
          <div className="voice-draft-grid">
            <div><small>{t('dash.cropWanted').replace('?', '')}</small><strong>{draft.crop ? cropLabel(draft.crop, ne) : '—'}</strong></div>
            <div><small>{t('dash.quantity')}</small><strong>{draft.quantityKg ? `${draft.quantityKg} ${t('common.kg')}` : '—'}</strong></div>
            <div><small>{t('dash.price')}</small><strong>{draft.pricePerKg ? `${t('common.npr')} ${draft.pricePerKg}` : '—'}</strong></div>
            <div><small>{t('dash.location')}</small><strong>{draft.district ? districtLabel(draft.district, ne) : '—'}</strong></div>
            <div>
              <small>{t('dash.harvestDate')}</small>
              <strong>{draft.harvestDate ? new Date(draft.harvestDate).toISOString().slice(0, 10) : '—'}</strong>
            </div>
            <div><small>{t('dash.freshnessRisk')}</small><strong>{draft.spoilageRisk?.risk ? riskLabel(draft.spoilageRisk.risk, ne) : '—'}</strong></div>
          </div>
          {draft.suggestedPrice?.min && (
            <p className="muted small">
              {t('listing.refBand')}: {t('common.npr')} {draft.suggestedPrice.min}–{draft.suggestedPrice.max}
              {t('common.perKg')} · {t('ai.demoPriceNote')}
            </p>
          )}
          <div className="voice-draft-actions">
            {sessionState === 'awaiting_confirmation' && (
              <button type="button" className="btn btn-confirm" disabled={busy} onClick={confirmPublish}>
                ✓ {t('ai.confirmPublish')}
              </button>
            )}
            <button type="button" className="btn btn-cancel" disabled={busy} onClick={cancelDraft}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Pending non-listing action confirmation card (BUY_PRODUCT, CREATE_DEMAND, CANCEL_ORDER) */}
      {pendingAction && sessionState === 'awaiting_confirmation' && (
        <div className="voice-draft-card ready">
          <p className="kicker">
            ✓ {ne ? 'पुष्टि गर्नुहोस्' : 'Confirm Action'}
          </p>
          {pendingAction.type === 'BUY_PRODUCT' && pendingAction.pricing && (
            <div className="voice-draft-grid">
              <div><small>{ne ? 'सामग्री' : 'Product'}</small><strong>{pendingAction.productName}</strong></div>
              <div><small>{ne ? 'व्यापारी' : 'Vendor'}</small><strong>{pendingAction.vendorName}</strong></div>
              <div><small>{ne ? 'परिमाण' : 'Quantity'}</small><strong>{pendingAction.quantity} {pendingAction.unit}</strong></div>
              <div><small>{ne ? 'सामानको मूल्य' : 'Product Subtotal'}</small><strong>{t('common.npr')} {pendingAction.pricing.productSubtotal}</strong></div>
              <div>
                <small>{ne ? 'ढुवानी शुल्क' : 'Logistics Fee'}</small>
                <strong>
                  {pendingAction.pricing.logisticsFee !== null
                    ? `${t('common.npr')} ${pendingAction.pricing.logisticsFee}`
                    : ne ? 'डेलिभरी शुल्क बाँकी' : 'Delivery fee pending'}
                </strong>
              </div>
              <div><small>{ne ? '२% प्लेटफर्म शुल्क' : 'Platform Fee (2%)'}</small><strong>{t('common.npr')} {pendingAction.pricing.transactionFee}</strong></div>
              <div>
                <small>{ne ? 'जम्मा तिर्नुपर्ने' : 'Total Payable'}</small>
                <strong>
                  {pendingAction.pricing.totalAmount !== null
                    ? `${t('common.npr')} ${pendingAction.pricing.totalAmount}`
                    : `${t('common.npr')} ${pendingAction.pricing.payableSubtotalPlusFee} (${ne ? 'ढुवानी बाहेक' : 'excl. delivery'})`}
                </strong>
              </div>
            </div>
          )}
          {pendingAction.type === 'CREATE_DEMAND' && (
            <div className="voice-draft-grid">
              <div><small>{ne ? 'बाली' : 'Crop'}</small><strong>{cropLabel(pendingAction.crop, ne)}</strong></div>
              <div><small>{ne ? 'परिमाण' : 'Quantity'}</small><strong>{pendingAction.quantityKg} kg</strong></div>
              <div><small>{ne ? 'लक्षित मूल्य' : 'Target Price'}</small><strong>{pendingAction.targetPricePerKg ? `NPR ${pendingAction.targetPricePerKg}/kg` : '—'}</strong></div>
              <div><small>{ne ? 'जिल्ला' : 'District'}</small><strong>{districtLabel(pendingAction.district, ne)}</strong></div>
            </div>
          )}
          {pendingAction.type === 'CANCEL_ORDER' && (
            <div className="voice-draft-grid">
              <div><small>{ne ? 'अर्डर नं.' : 'Order ID'}</small><strong>#{String(pendingAction.orderId).slice(-6)}</strong></div>
              <div><small>{ne ? 'सामग्री' : 'Item'}</small><strong>{pendingAction.itemName}</strong></div>
              <div><small>{ne ? 'परिमाण' : 'Quantity'}</small><strong>{pendingAction.quantityKg} {pendingAction.unit}</strong></div>
              <div><small>{ne ? 'स्थिति' : 'Status'}</small><strong>{pendingAction.status}</strong></div>
            </div>
          )}
          <div className="voice-draft-actions">
            <button type="button" className="btn btn-confirm" disabled={busy} onClick={confirmPublish}>
              ✓ {ne ? 'पुष्टि गर्नुहोस्' : 'Confirm'}
            </button>
            <button type="button" className="btn btn-cancel" disabled={busy} onClick={cancelDraft}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Verified saved listing card (only after MongoDB confirms save) */}
      {publishedListing && (publishedListing._id || publishedListing.id) && (
        <div className="voice-published-card" role="status">
          <p className="kicker">✓ {t('ai.savedTitle')}</p>
          <strong>
            {cropLabel(publishedListing.crop, ne)} · {publishedListing.quantityKg} {t('common.kg')} ·{' '}
            {t('common.npr')} {publishedListing.pricePerKg}
            {t('common.perKg')}
          </strong>
          <small className="muted">
            {t('pay.orderRef')}: {String(publishedListing._id || publishedListing.id)} ·{' '}
            {districtLabel(publishedListing.district, ne)}
          </small>
        </div>
      )}

      {/* Verified created product order card */}
      {createdOrder && (createdOrder._id || createdOrder.id) && (
        <div className="voice-published-card" role="status">
          <p className="kicker">✓ {ne ? 'अर्डर दर्ता भयो' : 'Order Confirmed'}</p>
          <strong>
            {createdOrder.itemName} · {createdOrder.quantityKg} {createdOrder.unit || ''}
          </strong>
          <small className="muted">
            {ne ? 'अर्डर नं.' : 'Order Ref'}: #{String(createdOrder._id || createdOrder.id).slice(-6)} ·{' '}
            {createdOrder.totalAmount !== null
              ? `NPR ${createdOrder.totalAmount}`
              : `NPR ${createdOrder.payableSubtotalPlusFee} (${ne ? 'ढुवानी शुल्क बाँकी' : 'Delivery fee pending'})`}
          </small>
        </div>
      )}

      {/* Verified created demand or cancelled order card */}
      {createdDemand && createdDemand._id && (
        <div className="voice-published-card" role="status">
          <p className="kicker">✓ {ne ? 'खरिद माग प्रकाशित भयो' : 'Buying Demand Created'}</p>
          <strong>{cropLabel(createdDemand.crop, ne)} · {createdDemand.quantityKg} kg</strong>
        </div>
      )}
      {cancelledOrder && cancelledOrder._id && (
        <div className="voice-published-card" role="status">
          <p className="kicker">✓ {ne ? 'अर्डर रद्द भयो' : 'Order Cancelled'}</p>
          <strong>#{String(cancelledOrder._id).slice(-6)} · {cancelledOrder.itemName}</strong>
        </div>
      )}

      {/* Product search results with transparent pricing breakdown */}
      {productResults.length > 0 && (
        <div className="voice-matches">
          <p className="kicker">{ne ? 'भेटिएका सामग्रीहरू' : 'Available Products'}</p>
          {productResults.map((p) => {
            const qtyVal = productQuantities[p._id] ?? 1;
            const sub = Number((p.pricePerUnit * Number(qtyVal || 1)).toFixed(2));
            const fee = Number((sub * 0.02).toFixed(2));
            const logFee = p.logisticsFee !== null && p.logisticsFee !== undefined ? Number(p.logisticsFee) : null;
            const total = logFee !== null ? Number((sub + logFee + fee).toFixed(2)) : null;
            return (
              <div key={p._id} className="agent-match product-result-card">
                <div>
                  <strong>{p.name}</strong>
                  <small className="muted">
                    {ne ? 'व्यापारी' : 'Vendor'}: {p.vendorName} · {ne ? 'उपलब्ध' : 'Available'}: {p.availableQty} {p.unit}
                  </small>
                  <div className="muted small">
                    {ne ? 'मूल्य' : 'Price'}: {t('common.npr')} {p.pricePerUnit}/{p.unit} · {ne ? 'सामान' : 'Subtotal'}: {t('common.npr')} {sub} ·{' '}
                    {ne ? 'ढुवानी' : 'Logistics'}: {logFee !== null ? `${t('common.npr')} ${logFee}` : (ne ? 'डेलिभरी शुल्क बाँकी' : 'Delivery fee pending')} ·{' '}
                    {ne ? '२% शुल्क' : '2% Fee'}: {t('common.npr')} {fee} ·{' '}
                    <strong>{ne ? 'जम्मा' : 'Total'}: {total !== null ? `${t('common.npr')} ${total}` : `${t('common.npr')} ${Number((sub + fee).toFixed(2))} (${ne ? 'ढुवानी बाहेक' : 'excl. delivery'})`}</strong>
                  </div>
                </div>
                <div className="product-select-row">
                  <input
                    type="number"
                    min="1"
                    max={p.availableQty}
                    value={qtyVal}
                    onChange={(e) => setProductQuantities((prev) => ({ ...prev, [p._id]: e.target.value }))}
                    style={{ width: '72px' }}
                    aria-label={ne ? 'परिमाण' : 'Quantity'}
                  />
                  <button
                    type="button"
                    className="btn btn-confirm btn-sm"
                    disabled={busy || p.availableQty < 1}
                    onClick={() => selectProductForOrder(p)}
                  >
                    {ne ? 'छान्नुहोस्' : 'Select'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* User orders list (from CHECK_ORDER / CANCEL_ORDER) */}
      {orderResults.length > 0 && (
        <div className="voice-matches">
          <p className="kicker">{ne ? 'तपाईंका अर्डरहरू' : 'Your Orders'}</p>
          {orderResults.map((o) => (
            <div key={o._id} className="agent-match">
              <strong>#{o.shortId} · {o.itemName}</strong>
              <span>{o.quantityKg} {o.unit} · {ne ? 'स्थिति' : 'Status'}: <strong>{o.status}</strong></span>
              <small>
                {o.totalAmount !== null
                  ? `${t('common.npr')} ${o.totalAmount}`
                  : o.payableSubtotalPlusFee
                  ? `${t('common.npr')} ${o.payableSubtotalPlusFee} (${ne ? 'ढुवानी शुल्क बाँकी' : 'Delivery fee pending'})`
                  : `${t('common.npr')} ${o.productSubtotal || 0}`}
              </small>
            </div>
          ))}
        </div>
      )}

      {/* Market demo reference card */}
      {marketInfo?.min && (
        <div className="price-hint">
          {t('listing.refBand')}: {cropLabel(marketInfo.crop, ne)} · {t('common.npr')} {marketInfo.min}–
          {marketInfo.max}
          {t('common.perKg')}
          <small>{t('ai.demoPriceNote')}</small>
        </div>
      )}

      {/* Matching vendor demands */}
      {buyerMatches.length > 0 && (
        <div className="voice-matches">
          <p className="kicker">{t('ai.buyersTitle')}</p>
          {buyerMatches.map((m) => (
            <div key={m.demandId} className="agent-match">
              <strong>{m.vendor}</strong>
              <span>
                {cropLabel(m.crop, ne)} · {m.quantityKg} {t('common.kg')} · {districtLabel(m.district, ne)}
              </span>
              <small>
                {m.targetPricePerKg != null
                  ? `${t('common.npr')} ${m.targetPricePerKg}${t('common.perKg')}`
                  : t('dash.priceNegotiable')}
              </small>
            </div>
          ))}
        </div>
      )}

      {/* Collective selling opportunities */}
      {collectiveInfo && (
        <div className="voice-matches">
          <p className="kicker">{t('ai.collectiveTitle')}</p>
          <p className="muted small">
            {collectiveInfo.pendingApprovals?.length || 0} {t('ai.pendingApprovals')}
          </p>
          {(collectiveInfo.pooledDemands || []).slice(0, 3).map((d) => (
            <div key={d.crop} className="agent-match">
              <strong>
                {cropLabel(d.crop, ne)} · {d.totalKg} {t('common.kg')}
              </strong>
              <small>
                {d.demandCount} {t('ai.openPooled')} · {d.districts.map((dist) => districtLabel(dist, ne)).join(', ')}
              </small>
            </div>
          ))}
        </div>
      )}

      {/* Text input form (prominent in text mode, always available as fallback) */}
      <form
        className="voice-text-form"
        onSubmit={(e) => {
          e.preventDefault();
          sendTextTurn();
        }}
      >
        <input
          value={textInput}
          onChange={(e) => setTextInput(e.target.value)}
          placeholder={t('ai.textPlaceholder')}
          disabled={busy || recording}
        />
        <button type="submit" className="btn btn-accent" disabled={busy || recording || !textInput.trim()}>
          {t('ai.send')}
        </button>
      </form>

      {mode === 'text' && (
        <div className="voice-control-row text-mode-controls">
          <button type="button" className="btn btn-ghost" onClick={replayLastAudio} disabled={!lastReplyText}>
            🔊 {t('ai.replay')}
          </button>
          {speaking && (
            <button type="button" className="btn btn-cancel" onClick={stopSpeaking}>
              ⏹ {t('ai.stopSpeaking')}
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={endConversation}>
            {t('ai.endConversation')}
          </button>
        </div>
      )}
    </section>
  );
}
