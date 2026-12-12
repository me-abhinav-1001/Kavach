/**
 * useLiveGuard — continuous listening during a suspicious call on speakerphone.
 *
 * Unlike useVoiceIO (one turn at a time, ends on silence), Live Guard keeps listening until the
 * senior stops it, and reports every finished sentence through onSentence(text, { language }).
 * It hears the CALLER's own words, so Kavach no longer depends on the senior retelling the call.
 *
 *  - "stream"  (Sarvam key on the server): mic → AudioWorklet → /api/stt/stream (Saaras v4),
 *              one `final` event per sentence; reconnects if the relay closes (10-min cap).
 *  - "browser" (no key): Web Speech API, continuous, restarted whenever the browser stops it.
 *
 * Echo/noise suppression is OFF: they are tuned to remove exactly the far-away loudspeaker voice
 * we want to hear. Nothing is recorded or stored — audio goes only to the speech recogniser.
 * Sentences that arrive while `mutedRef.current` is true (Kavach is speaking) are dropped, so
 * Kavach never hears and reacts to its own warning.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

const SpeechRecognitionImpl = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
const canStream = typeof window !== 'undefined' && Boolean(window.AudioWorkletNode && window.WebSocket && navigator.mediaDevices?.getUserMedia);
const MAX_RECONNECTS = 5;

export function useLiveGuard({ cloudMode = false } = {}) {
  const [active, setActive] = useState(false);
  const [interim, setInterim] = useState('');
  const [level, setLevel] = useState(0);
  const [error, setError] = useState(null);
  const sessionRef = useRef(null);
  const mutedRef = useRef(false);

  const stop = useCallback(() => {
    const s = sessionRef.current;
    sessionRef.current = null;
    if (s) {
      s.done = true;
      try {
        s.rec?.abort?.();
      } catch {
        /* ignore */
      }
      s.stream?.getTracks().forEach((t) => t.stop());
      if (s.node?.port) s.node.port.onmessage = null;
      s.ctx?.close().catch(() => {});
      if (s.ws && s.ws.readyState <= 1) {
        try {
          s.ws.send(JSON.stringify({ type: 'close' }));
        } catch {
          /* ignore */
        }
        s.ws.close();
      }
    }
    setActive(false);
    setInterim('');
    setLevel(0);
  }, []);

  const emit = (s, text, language) => {
    const clean = String(text ?? '').trim();
    if (!clean || s.done || mutedRef.current) return;
    s.onSentence(clean, { language });
  };

  const startBrowser = (s, lang) => {
    if (!SpeechRecognitionImpl) {
      setError('not-supported');
      return stop();
    }
    const run = () => {
      if (s.done) return;
      const rec = new SpeechRecognitionImpl();
      rec.lang = lang === 'en-IN' ? 'en-IN' : 'hi-IN';
      rec.continuous = true;
      rec.interimResults = true;
      s.rec = rec;
      rec.onresult = (event) => {
        let partial = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const r = event.results[i];
          if (r.isFinal) emit(s, r[0].transcript, rec.lang);
          else partial += r[0].transcript;
        }
        setInterim(partial.trim());
      };
      rec.onerror = (event) => {
        if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(event.error)) {
          setError(event.error);
          s.fatal = true;
        }
      };
      rec.onend = () => {
        if (!s.done && !s.fatal) setTimeout(run, 150); // browsers stop after a pause: keep going
        else if (s.fatal) stop();
      };
      rec.start();
    };
    run();
  };

  const startStream = async (s, lang) => {
    try {
      s.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 },
      });
    } catch (err) {
      setError(err?.name === 'NotFoundError' ? 'audio-capture' : 'not-allowed');
      return stop();
    }
    if (s.done) return undefined;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    s.ctx = new Ctx();
    await s.ctx.audioWorklet.addModule('/pcm-worklet.js');
    if (s.done) return undefined;
    s.node = new AudioWorkletNode(s.ctx, 'pcm16-downsampler');
    const sink = s.ctx.createGain();
    sink.gain.value = 0;
    s.ctx.createMediaStreamSource(s.stream).connect(s.node).connect(sink).connect(s.ctx.destination);

    const connect = () => {
      if (s.done) return;
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${proto}://${window.location.host}/api/stt/stream?language=${encodeURIComponent(s.language ?? lang ?? 'auto')}`);
      ws.binaryType = 'arraybuffer';
      s.ws = ws;
      ws.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg.type === 'partial') setInterim(msg.text ?? '');
        else if (msg.type === 'final') {
          setInterim('');
          if (msg.language && !s.language && (msg.confidence ?? 1) >= 0.7) {
            s.language = msg.language;
            ws.send(JSON.stringify({ type: 'lock', language: msg.language }));
          }
          emit(s, msg.text, msg.language ?? s.language ?? lang);
        } else if (msg.type === 'unavailable' || (msg.type === 'error' && msg.fatal)) {
          s.streamFailed = true;
          ws.close();
        }
      };
      ws.onclose = () => {
        if (s.done) return;
        // The relay caps a session at 10 minutes, and networks blip: reconnect a few times,
        // then fall back to the browser's recogniser.
        if (!s.streamFailed && s.reconnects < MAX_RECONNECTS) {
          s.reconnects += 1;
          setTimeout(connect, 300);
        } else {
          s.stream?.getTracks().forEach((t) => t.stop());
          s.ctx?.close().catch(() => {});
          startBrowser(s, lang);
        }
      };
    };
    s.node.port.onmessage = ({ data }) => {
      setLevel(data.level);
      if (s.ws?.readyState === WebSocket.OPEN) s.ws.send(data.pcm);
    };
    connect();
    return undefined;
  };

  /** Starts guarding. onSentence(text, { language }) fires for every sentence heard. */
  const start = useCallback(
    (lang, onSentence) => {
      stop();
      const s = { done: false, onSentence, reconnects: 0, language: null };
      sessionRef.current = s;
      setError(null);
      setActive(true);
      if (cloudMode && canStream) startStream(s, lang);
      else startBrowser(s, lang);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cloudMode, stop],
  );

  useEffect(() => stop, [stop]);

  return { active, interim, level, error, start, stop, mutedRef, supported: Boolean((cloudMode && canStream) || SpeechRecognitionImpl) };
}
