import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { cropLabel, districtLabel, localizedError } from '../lib/i18n';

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

function formatDuration(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function VoiceCallModal({ ne = true, onClose, onMarketplaceChanged }) {
  // Voice agent always speaks Nepali by default (including Nepali-English mixed speech)
  const lang = 'ne';

  const [callStatus, setCallStatus] = useState('connecting'); // connecting | connected | error | ended
  const [turnPhase, setTurnPhase] = useState('connecting'); // connecting | speaking | listening | processing
  const [durationSec, setDurationSec] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [micLevel, setMicLevel] = useState(0);

  const [sessionState, setSessionState] = useState('active');
  const [lastUserText, setLastUserText] = useState('');
  const [lastAiText, setLastAiText] = useState('');
  const [draft, setDraft] = useState(null);
  const [pendingAction, setPendingAction] = useState(null);
  const [buyerMatches, setBuyerMatches] = useState([]);
  const [productResults, setProductResults] = useState([]);
  const [orderResults, setOrderResults] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');

  const activeRef = useRef(true);
  const mutedRef = useRef(false);
  const speakerOnRef = useRef(true);
  const sessionIdRef = useRef(null);
  const durationRef = useRef(0);

  const streamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const analyserRef = useRef(null);
  const vadTimerRef = useRef(null);
  const durationTimerRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const audioRef = useRef(null);
  const audioUrlRef = useRef('');
  const mimeRef = useRef({ mimeType: '', ext: 'webm' });

  function cleanupResources() {
    activeRef.current = false;
    if (vadTimerRef.current) {
      clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    if (durationTimerRef.current) {
      clearInterval(durationTimerRef.current);
      durationTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      try {
        recorderRef.current.onstop = null;
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = '';
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  function speakBrowserFallback(text, onDone) {
    if (!text || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      if (onDone) onDone();
      return;
    }
    try {
      const vs = window.speechSynthesis.getVoices();
      const nepaliOrHindiVoice =
        vs.find((v) => /^ne(-|_)/i.test(v.lang)) ||
        vs.find((v) => /^hi(-|_)/i.test(v.lang));
      // Never speak Nepali Devanagari text using an English browser voice
      if (!nepaliOrHindiVoice) {
        if (onDone) onDone();
        return;
      }
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = nepaliOrHindiVoice.lang || 'ne-NP';
      u.voice = nepaliOrHindiVoice;
      u.onend = () => {
        if (onDone) onDone();
      };
      u.onerror = () => {
        if (onDone) onDone();
      };
      window.speechSynthesis.speak(u);
    } catch {
      if (onDone) onDone();
    }
  }

  function playAiSpeech(tts, text) {
    if (!activeRef.current) return;
    setTurnPhase('speaking');

    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = '';
    }

    const onFinished = () => {
      if (!activeRef.current) return;
      startListeningTurn();
    };

    if (tts && tts.available && tts.audioBase64 && audioRef.current) {
      setErrorMsg('');
      const url = base64ToBlobUrl(tts.audioBase64, tts.mimeType || 'audio/mpeg');
      audioUrlRef.current = url;
      audioRef.current.src = url;
      audioRef.current.muted = !speakerOnRef.current;
      audioRef.current.onended = onFinished;
      audioRef.current.onerror = () => speakBrowserFallback(text, onFinished);
      audioRef.current.play().catch(() => {
        speakBrowserFallback(text, onFinished);
      });
      return;
    }

    if (tts && tts.available === false && tts.message) {
      setErrorMsg(
        tts.reason === 'auth_error'
          ? 'ElevenLabs आवाज सेवा सक्रिय छैन (API key मा text_to_speech अनुमति आवश्यक छ)।'
          : tts.message
      );
    }

    speakBrowserFallback(text, onFinished);
  }

  function stopVadMonitor() {
    if (vadTimerRef.current) {
      clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    setMicLevel(0);
  }

  function startListeningTurn() {
    if (!activeRef.current || !streamRef.current) return;
    if (recorderRef.current && recorderRef.current.state === 'recording') return;

    stopVadMonitor();
    setTurnPhase('listening');
    chunksRef.current = [];

    const chosen = mimeRef.current;
    let recorder;
    try {
      recorder = chosen.mimeType
        ? new MediaRecorder(streamRef.current, { mimeType: chosen.mimeType })
        : new MediaRecorder(streamRef.current);
    } catch {
      setErrorMsg(ne ? 'माइक्रोफोन रेकर्डिङ सुरु गर्न सकिएन।' : 'Could not start microphone recording.');
      return;
    }

    const startedAt = Date.now();
    let speechDetected = false;
    let lastSpeechAt = Date.now();

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };

    recorder.onstop = async () => {
      stopVadMonitor();
      if (!activeRef.current) return;
      const blobType = chosen.mimeType || recorder.mimeType || 'audio/webm';
      const blob = new Blob(chunksRef.current, { type: blobType });
      chunksRef.current = [];

      if (!speechDetected || blob.size < 600) {
        if (activeRef.current) startListeningTurn();
        return;
      }

      await sendAudioUtterance(blob);
    };

    recorderRef.current = recorder;
    recorder.start(250);

    // Real-time RMS Voice Activity Detection
    if (analyserRef.current) {
      const dataArray = new Uint8Array(analyserRef.current.fftSize);
      vadTimerRef.current = setInterval(() => {
        if (!activeRef.current || !analyserRef.current) return;
        if (mutedRef.current) {
          setMicLevel(0);
          return;
        }
        analyserRef.current.getByteTimeDomainData(dataArray);
        let sumSq = 0;
        for (let i = 0; i < dataArray.length; i += 1) {
          const v = (dataArray[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / dataArray.length);
        setMicLevel(Math.min(1, rms * 6));

        const now = Date.now();
        if (rms > 0.025) {
          speechDetected = true;
          lastSpeechAt = now;
        } else if (speechDetected && now - lastSpeechAt > 1300 && now - startedAt > 700) {
          if (recorder.state === 'recording') recorder.stop();
        } else if (now - startedAt > 25000) {
          if (recorder.state === 'recording') recorder.stop();
        }
      }, 100);
    }
  }

  function finishCurrentUtterance() {
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.stop();
    }
  }

  async function sendAudioUtterance(blob) {
    if (!activeRef.current) return;
    setTurnPhase('processing');
    setErrorMsg('');

    try {
      const fd = new FormData();
      const ext = mimeRef.current.ext || 'webm';
      fd.append('audio', blob, `call-turn.${ext}`);
      fd.append('language', 'ne');
      fd.append('sttLanguage', 'ne');
      if (sessionIdRef.current) fd.append('sessionId', sessionIdRef.current);

      const res = await api('/voice/turn', { method: 'POST', body: fd });
      if (!activeRef.current) return;

      if (res.sessionId) {
        sessionIdRef.current = res.sessionId;
      }
      setSessionState(res.sessionState || 'active');
      if (res.transcript) setLastUserText(res.transcript);
      if (res.replyText) setLastAiText(res.replyText);
      setDraft(res.draftListing || null);
      setPendingAction(res.pendingAction || null);
      setBuyerMatches(Array.isArray(res.buyerMatches) ? res.buyerMatches : []);
      setProductResults(Array.isArray(res.productResults) ? res.productResults : []);
      setOrderResults(Array.isArray(res.orderResults) ? res.orderResults : []);

      if ((res.publishedListing || res.createdOrder || res.cancelledOrder) && onMarketplaceChanged) {
        onMarketplaceChanged();
      }

      playAiSpeech(res.tts, res.replyText);
    } catch (err) {
      if (!activeRef.current) return;
      if (err.message && /EMPTY_TRANSCRIPT|No speech/i.test(err.message)) {
        startListeningTurn();
        return;
      }
      setErrorMsg(localizedError(err.message, ne));
      setTimeout(() => {
        if (activeRef.current) startListeningTurn();
      }, 1500);
    }
  }

  async function handleConfirmTap() {
    if (!sessionIdRef.current || turnPhase === 'processing') return;
    stopVadMonitor();
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    setTurnPhase('processing');
    setErrorMsg('');
    try {
      const res = await api(`/voice/sessions/${encodeURIComponent(sessionIdRef.current)}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ language: lang }),
      });
      setSessionState(res.sessionState || 'confirmed');
      setPendingAction(null);
      setLastAiText(res.replyText);
      if (onMarketplaceChanged) onMarketplaceChanged();
      playAiSpeech(res.tts, res.replyText);
    } catch (err) {
      setErrorMsg(localizedError(err.message, ne));
      startListeningTurn();
    }
  }

  async function handleCancelTap() {
    if (!sessionIdRef.current || turnPhase === 'processing') return;
    stopVadMonitor();
    if (recorderRef.current && recorderRef.current.state === 'recording') {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    setTurnPhase('processing');
    try {
      const res = await api(`/voice/sessions/${encodeURIComponent(sessionIdRef.current)}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ language: lang }),
      });
      setSessionState(res.sessionState || 'cancelled');
      setDraft(null);
      setPendingAction(null);
      setLastAiText(res.replyText);
      startListeningTurn();
    } catch (err) {
      setErrorMsg(localizedError(err.message, ne));
      startListeningTurn();
    }
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    mutedRef.current = next;
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
  }

  function toggleSpeaker() {
    const next = !speakerOn;
    setSpeakerOn(next);
    speakerOnRef.current = next;
    if (audioRef.current) {
      audioRef.current.muted = !next;
    }
  }

  async function handleEndCall() {
    const sid = sessionIdRef.current;
    const dur = durationRef.current;
    cleanupResources();
    setCallStatus('ended');
    if (sid) {
      api(`/voice/sessions/${encodeURIComponent(sid)}/end`, {
        method: 'POST',
        body: JSON.stringify({ durationSeconds: dur }),
      }).catch(() => {});
    }
    if (onClose) onClose();
  }

  useEffect(() => {
    activeRef.current = true;

    async function initCall() {
      if (
        typeof window !== 'undefined' &&
        window.isSecureContext === false &&
        !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname)
      ) {
        setCallStatus('error');
        setErrorMsg(
          ne
            ? 'माइक्रोफोन प्रयोग गर्न HTTPS वा localhost आवश्यक छ।'
            : 'Microphone access requires HTTPS or localhost.'
        );
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
        setCallStatus('error');
        setErrorMsg(
          ne
            ? 'तपाईंको ब्राउजरमा भ्वाइस कल समर्थित छैन।'
            : 'Your browser does not support voice calling.'
        );
        return;
      }

      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch {
        setCallStatus('error');
        setErrorMsg(
          ne
            ? 'माइक्रोफोन अनुमति अस्वीकृत गरियो। कृपया ब्राउजर सेटिङबाट अनुमति दिनुहोस्।'
            : 'Microphone permission was denied. Please allow microphone access and try again.'
        );
        return;
      }

      if (!activeRef.current) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }

      streamRef.current = stream;
      mimeRef.current = pickSupportedAudioMime();

      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          audioCtxRef.current = ctx;
          analyserRef.current = analyser;
        }
      } catch {
        // Fallback if Web Audio API analyser is unavailable
      }

      try {
        const res = await api('/voice/call/start', {
          method: 'POST',
          body: JSON.stringify({ language: lang }),
        });
        if (!activeRef.current) return;

        sessionIdRef.current = res.sessionId;
        setSessionState(res.state || 'active');
        setLastAiText(res.greetingText || '');
        setCallStatus('connected');

        durationTimerRef.current = setInterval(() => {
          durationRef.current += 1;
          setDurationSec(durationRef.current);
        }, 1000);

        playAiSpeech(res.tts, res.greetingText);
      } catch (err) {
        if (!activeRef.current) return;
        setCallStatus('error');
        setErrorMsg(
          localizedError(err.message, ne) ||
            (ne ? 'किसानमित्र सेवामा जडान हुन सकेन।' : 'Could not connect to KishanMitra voice service.')
        );
      }
    }

    initCall();

    return () => {
      cleanupResources();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const phaseText =
    callStatus === 'connecting'
      ? ne ? 'जडान हुँदैछ...' : 'Connecting...'
      : callStatus === 'error'
      ? ne ? 'जडान समस्या' : 'Connection Error'
      : turnPhase === 'speaking'
      ? ne ? 'किसानमित्र बोल्दैछ...' : 'KishanMitra speaking...'
      : turnPhase === 'processing'
      ? ne ? 'बुझ्दैछ...' : 'Thinking...'
      : muted
      ? ne ? 'माइक म्यूट छ' : 'Microphone muted'
      : ne ? 'सुन्दैछ... बोल्नुहोस्' : 'Listening... Speak naturally';

  return (
    <div className="call-overlay" role="dialog" aria-modal="true" aria-label="KishanMitra Voice Call">
      <div className="call-phone-shell">
        {/* Top status bar */}
        <header className="call-topbar">
          <div className="call-brand">
            <span className="call-brand-dot" />
            <strong>{ne ? 'किसानमित्र' : 'KishanMitra'}</strong>
          </div>
          <div className="call-status-meta">
            <span className={`call-conn-pill status-${callStatus}`}>
              {callStatus === 'connected'
                ? ne ? 'जडान भयो' : 'Connected'
                : callStatus === 'connecting'
                ? ne ? 'जडान हुँदैछ' : 'Connecting'
                : ne ? 'त्रुटि' : 'Error'}
            </span>
            <span className="call-timer">{formatDuration(durationSec)}</span>
          </div>
        </header>

        {/* AI Identity & Animated Waveform */}
        <div className="call-center-stage">
          <div className={`call-avatar-ring phase-${turnPhase}`}>
            <div className="call-avatar-core">🌾</div>
          </div>
          <h2 className="call-ai-name">{ne ? 'किसानमित्र एआई सहायक' : 'KishanMitra AI Assistant'}</h2>
          <p className="call-phase-label" role="status" aria-live="polite">
            {phaseText}
          </p>

          <div className={`call-waveform phase-${turnPhase}`} aria-hidden="true">
            {Array.from({ length: 13 }).map((_, i) => {
              const scale =
                turnPhase === 'listening' && !muted
                  ? 0.35 + micLevel * (0.65 + ((i % 4) * 0.15))
                  : turnPhase === 'speaking'
                  ? 0.9
                  : 0.25;
              return <span key={i} style={{ '--bar-i': i, '--bar-scale': scale }} />;
            })}
          </div>
        </div>

        {/* Error banner */}
        {errorMsg && (
          <div className="call-error-box" role="alert">
            <p>{errorMsg}</p>
          </div>
        )}

        {/* Live transcript & marketplace action summary */}
        <div className="call-live-feed">
          {lastUserText && (
            <div className="call-bubble user">
              <small>{ne ? 'तपाईं' : 'You'}</small>
              <p>{lastUserText}</p>
            </div>
          )}
          {lastAiText && (
            <div className="call-bubble ai">
              <small>{ne ? 'किसानमित्र एआई' : 'KishanMitra AI'}</small>
              <p>{lastAiText}</p>
            </div>
          )}

          {sessionState === 'awaiting_confirmation' && (draft?.crop || pendingAction) && (
            <div className="call-confirm-box">
              <p className="kicker">✓ {ne ? 'पुष्टि आवश्यक' : 'Confirmation Needed'}</p>
              {pendingAction?.type === 'BUY_PRODUCT' && pendingAction.pricing && (
                <p className="small">
                  {pendingAction.productName} ({pendingAction.quantity} {pendingAction.unit}) ·{' '}
                  {ne ? 'जम्मा' : 'Total'}:{' '}
                  {pendingAction.pricing.totalAmount !== null
                    ? `NPR ${pendingAction.pricing.totalAmount}`
                    : `NPR ${pendingAction.pricing.payableSubtotalPlusFee} (${ne ? 'ढुवानी शुल्क बाँकी' : 'Delivery fee pending'})`}
                </p>
              )}
              {!pendingAction && draft?.crop && (
                <p className="small">
                  {cropLabel(draft.crop, ne)} · {draft.quantityKg} kg · NPR {draft.pricePerKg}/kg ·{' '}
                  {districtLabel(draft.district, ne)}
                </p>
              )}
              <div className="call-confirm-actions">
                <button type="button" className="btn btn-confirm btn-sm" onClick={handleConfirmTap}>
                  ✓ {ne ? 'पुष्टि गर्नुहोस्' : 'Confirm'}
                </button>
                <button type="button" className="btn btn-cancel btn-sm" onClick={handleCancelTap}>
                  {ne ? 'रद्द गर्नुहोस्' : 'Cancel'}
                </button>
              </div>
            </div>
          )}

          {buyerMatches.length > 0 && (
            <div className="call-mini-list">
              <small className="kicker">{ne ? 'भेटिएका खरिदकर्ता' : 'Matching Buyers'}</small>
              {buyerMatches.slice(0, 3).map((m) => (
                <div key={m.demandId} className="call-mini-item">
                  <strong>{m.vendor}</strong> · {m.quantityKg} kg · {districtLabel(m.district, ne)}
                </div>
              ))}
            </div>
          )}

          {productResults.length > 0 && (
            <div className="call-mini-list">
              <small className="kicker">{ne ? 'उपलब्ध सामग्री' : 'Available Products'}</small>
              {productResults.slice(0, 3).map((p) => (
                <div key={p._id} className="call-mini-item">
                  <strong>{p.name}</strong> · NPR {p.pricePerUnit}/{p.unit} ({p.availableQty} {p.unit})
                </div>
              ))}
            </div>
          )}

          {orderResults.length > 0 && (
            <div className="call-mini-list">
              <small className="kicker">{ne ? 'अर्डर विवरण' : 'Orders'}</small>
              {orderResults.slice(0, 3).map((o) => (
                <div key={o._id} className="call-mini-item">
                  <strong>#{o.shortId}</strong> · {o.itemName} · {o.status}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Bottom dialer controls */}
        <footer className="call-controls">
          <button
            type="button"
            className={`call-ctrl-btn ${muted ? 'is-active' : ''}`}
            onClick={toggleMute}
            disabled={callStatus !== 'connected'}
            aria-pressed={muted}
          >
            <span>{muted ? '🔇' : '🎙️'}</span>
            <small>{muted ? (ne ? 'अनम्यूट' : 'Unmute') : (ne ? 'म्यूट' : 'Mute')}</small>
          </button>

          {turnPhase === 'listening' && !muted && (
            <button
              type="button"
              className="call-ctrl-btn"
              onClick={finishCurrentUtterance}
              title={ne ? 'बोलेर सकियो' : 'Finish speaking'}
            >
              <span>✓</span>
              <small>{ne ? 'पठाउनुहोस्' : 'Send'}</small>
            </button>
          )}

          <button
            type="button"
            className="call-hangup-btn"
            onClick={handleEndCall}
            aria-label={ne ? 'कल अन्त्य गर्नुहोस्' : 'End Call'}
          >
            <span>📵</span>
            <small>{ne ? 'कल काट्नुहोस्' : 'End Call'}</small>
          </button>

          <button
            type="button"
            className={`call-ctrl-btn ${!speakerOn ? 'is-active' : ''}`}
            onClick={toggleSpeaker}
            aria-pressed={speakerOn}
          >
            <span>{speakerOn ? '🔊' : '🔈'}</span>
            <small>{speakerOn ? (ne ? 'स्पिकर' : 'Speaker') : (ne ? 'स्पिकर बन्द' : 'Muted')}</small>
          </button>
        </footer>

        <audio ref={audioRef} hidden playsInline />
      </div>
    </div>
  );
}
