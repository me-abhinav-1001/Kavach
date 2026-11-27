/**
 * useVoiceIO — everything audio in one hook.
 *
 * Speech-to-text:
 *   - "cloud":   MediaRecorder → POST /api/stt (Sarvam) when the server is in cloud mode.
 *   - "browser": Web Speech API (SpeechRecognition / webkitSpeechRecognition, hi-IN / en-IN).
 *   - "none":    neither is available → the UI shows text input + demo presets.
 *
 * Seniors pause mid-sentence, so listening never stops at the first pause: it runs in
 * continuous mode and finishes only after SILENCE_MS of quiet (or when the user taps the
 * mic again). If Chrome ends a recognition session early, it is restarted transparently
 * and the words heard so far are kept.
 *
 * Text-to-speech:
 *   - POST /api/tts (Sarvam Bulbul) in cloud mode, else window.speechSynthesis at a calm 0.92x.
 *   - Hindi is spoken from Devanagari text with a Hindi voice; if the browser has no Hindi
 *     voice, the Hinglish caption is read by an Indian-English voice instead.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

const SpeechRecognitionImpl = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export const SILENCE_MS = 3000; // quiet time after speech before we treat the sentence as finished
const NO_SPEECH_MS = 10000; // give up if nothing at all is said
const MAX_LISTEN_MS = 60000; // hard cap on one answer
const MAX_RESTARTS = 8;
const SPEECH_RATE = 0.92;
const VOICE_LEVEL_THRESHOLD = 0.08; // mic level that counts as speech (cloud recording mode)

const RECOGNITION_ERRORS = {
  'not-allowed': { hi: 'Mic ki permission nahi mili. Neeche likh kar bhejiye ya Demo try kijiye.', en: 'Microphone permission was denied. Type below or try a demo scenario.' },
  'service-not-allowed': { hi: 'Is browser mein awaaz pehchaan band hai. Neeche likh kar bhejiye.', en: 'Speech recognition is blocked in this browser. Please type below.' },
  'no-speech': { hi: 'Kuch sunaai nahi diya. Mic dabakar phir se boliye.', en: "I didn't hear anything. Tap the mic and speak again." },
  'audio-capture': { hi: 'Mic nahi mila. Neeche likh kar bhejiye.', en: 'No microphone found. Please type below.' },
  network: { hi: 'Awaaz pehchaanne ke liye internet chahiye. Neeche likh kar bhejiye.', en: 'Speech recognition needs internet. Please type below.' },
};

/** Long digit strings are read digit-by-digit ("9 8 7 6…"), not as "nine hundred eighty-seven crore". */
export const prepareForSpeech = (text) => String(text).replace(/\d{6,}/g, (d) => d.split('').join(' '));

/** Splits long text so Chrome's speechSynthesis does not cut off after ~15 seconds. */
function chunkForSpeech(text) {
  const sentences = text.replace(/\s+/g, ' ').match(/[^.!?।]+[.!?।]*/g) ?? [text];
  const chunks = [];
  let current = '';
  for (const s of sentences) {
    if ((current + s).length > 180 && current) {
      chunks.push(current.trim());
      current = s;
    } else current += s;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function loadVoices() {
  const synth = window.speechSynthesis;
  const voices = synth.getVoices();
  if (voices.length) return Promise.resolve(voices);
  return new Promise((resolve) => {
    const done = () => resolve(synth.getVoices());
    synth.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1200);
  });
}

const isLang = (v, code) => v.lang.toLowerCase().replace('_', '-').startsWith(code);
/** Best available Hindi voice: Google हिन्दी (most natural in Chrome), then any hi-IN voice. */
const findHindiVoice = (voices) => voices.find((v) => isLang(v, 'hi') && /google/i.test(v.name)) || voices.find((v) => isLang(v, 'hi')) || null;
const findEnglishVoice = (voices) =>
  voices.find((v) => isLang(v, 'en-in') && /google/i.test(v.name)) ||
  voices.find((v) => isLang(v, 'en-in')) ||
  voices.find((v) => isLang(v, 'en-gb') || isLang(v, 'en-us')) ||
  voices.find((v) => isLang(v, 'en')) ||
  null;

export function useVoiceIO({ cloudMode = false, uiLang = 'hi-IN' } = {}) {
  const recognitionSupported = Boolean(SpeechRecognitionImpl);
  const recorderSupported = typeof window !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [cloudSttFailed, setCloudSttFailed] = useState(false);
  const sttEngine = cloudMode && recorderSupported && !cloudSttFailed ? 'cloud' : recognitionSupported ? 'browser' : 'none';

  const [listening, setListening] = useState(false);
  const [heardSpeech, setHeardSpeech] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [interim, setInterim] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState(null);
  const [level, setLevel] = useState(0);
  const [hindiVoiceAvailable, setHindiVoiceAvailable] = useState(null);

  const sessionRef = useRef(null); // current listening session (browser or cloud)
  const streamRef = useRef(null);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(0);
  const audioRef = useRef(null);
  const speakTokenRef = useRef(0);
  const uiLangRef = useRef(uiLang);
  uiLangRef.current = uiLang;

  useEffect(() => {
    if (!ttsSupported) return;
    loadVoices().then((voices) => setHindiVoiceAvailable(Boolean(findHindiVoice(voices))));
  }, [ttsSupported]);

  const message = (key) => {
    const entry = RECOGNITION_ERRORS[key] ?? { hi: 'Awaaz sunne mein dikkat hui. Neeche likh kar bhejiye.', en: 'Something went wrong with the microphone. Please type below.' };
    return uiLangRef.current.startsWith('en') ? entry.en : entry.hi;
  };

  const cleanupAudioGraph = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setLevel(0);
  }, []);

  const stopSpeaking = useCallback(() => {
    speakTokenRef.current += 1;
    if (ttsSupported) window.speechSynthesis.cancel();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setSpeaking(false);
  }, [ttsSupported]);

  // ---------------------------------------------------------------------------
  // Browser speech recognition (continuous, silence-based end of sentence)
  // ---------------------------------------------------------------------------
  const startBrowserRecognition = useCallback((lang, onFinal) => {
    const session = {
      kind: 'browser',
      committed: '', // final text from recognition instances that already ended
      current: '', // final text from the running instance
      interim: '',
      heard: false,
      stopping: false,
      done: false,
      restarts: 0,
      rec: null,
      timers: {},
    };
    sessionRef.current = session;

    const fullText = () => `${session.committed} ${session.current} ${session.interim}`.replace(/\s+/g, ' ').trim();
    const clearTimers = () => Object.values(session.timers).forEach(clearTimeout);

    const finish = () => {
      if (session.done) return;
      session.done = true;
      clearTimers();
      sessionRef.current = null;
      setListening(false);
      setHeardSpeech(false);
      const text = fullText();
      if (text) onFinal(text);
      else if (!session.errorShown) setError(message('no-speech'));
    };

    // Ask Chrome to stop; it delivers any pending words, then fires onend → finish().
    const requestStop = () => {
      if (session.stopping || session.done) return;
      session.stopping = true;
      clearTimers();
      try {
        session.rec?.stop();
      } catch {
        finish();
      }
      session.timers.safety = setTimeout(finish, 1500);
    };
    session.requestStop = requestStop;

    const armSilenceTimer = () => {
      clearTimeout(session.timers.silence);
      session.timers.silence = setTimeout(requestStop, SILENCE_MS);
    };

    const startInstance = () => {
      const rec = new SpeechRecognitionImpl();
      rec.lang = lang;
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = 1;
      session.rec = rec;
      rec.onresult = (event) => {
        let finals = '';
        let interimText = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const r = event.results[i];
          if (r.isFinal) finals += `${r[0].transcript} `;
          else interimText += `${r[0].transcript} `;
        }
        session.current = finals.trim();
        session.interim = interimText.trim();
        if (fullText()) {
          if (!session.heard) {
            session.heard = true;
            setHeardSpeech(true);
            clearTimeout(session.timers.noSpeech);
          }
          setInterim(fullText());
          armSilenceTimer(); // every new word restarts the "finished speaking?" countdown
        }
      };
      rec.onerror = (event) => {
        if (['no-speech', 'aborted'].includes(event.error)) return; // handled by our own timers
        session.errorShown = true;
        setError(message(event.error));
        session.fatal = ['not-allowed', 'service-not-allowed', 'audio-capture'].includes(event.error);
      };
      rec.onend = () => {
        // Keep what this instance heard (including words still marked interim).
        session.committed = `${session.committed} ${session.current} ${session.interim}`.trim();
        session.current = '';
        session.interim = '';
        if (session.stopping || session.done || session.fatal || session.restarts >= MAX_RESTARTS) {
          finish();
          return;
        }
        // Chrome ended on its own (network hiccup / its own silence rule) — keep listening.
        session.restarts += 1;
        try {
          startInstance();
        } catch {
          finish();
        }
      };
      rec.start();
    };

    session.timers.noSpeech = setTimeout(() => !session.heard && requestStop(), NO_SPEECH_MS);
    session.timers.max = setTimeout(requestStop, MAX_LISTEN_MS);
    setListening(true);
    setHeardSpeech(false);
    startInstance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------------------
  // Cloud recording (MediaRecorder + level-based silence detection)
  // ---------------------------------------------------------------------------
  const startCloudRecording = useCallback(
    async (lang, onFinal) => {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      } catch (err) {
        setError(message(err?.name === 'NotFoundError' ? 'audio-capture' : 'not-allowed'));
        return;
      }
      streamRef.current = stream;
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => window.MediaRecorder.isTypeSupported?.(t));
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const session = { kind: 'cloud', recorder, heard: false, startedAt: performance.now(), lastVoiceAt: performance.now() };
      session.requestStop = () => recorder.state === 'recording' && recorder.stop();
      sessionRef.current = session;

      // Live waveform + "has the speaker gone quiet?" detection from the real mic signal.
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        const ctx = new Ctx();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(analyser);
        audioCtxRef.current = ctx;
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let peak = 0;
          for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
          const lvl = Math.min(1, peak / 64);
          setLevel(lvl);
          const now = performance.now();
          if (lvl > VOICE_LEVEL_THRESHOLD) {
            session.lastVoiceAt = now;
            if (!session.heard) {
              session.heard = true;
              setHeardSpeech(true);
            }
          }
          const quietFor = now - session.lastVoiceAt;
          const elapsed = now - session.startedAt;
          if ((session.heard && quietFor > SILENCE_MS) || (!session.heard && elapsed > NO_SPEECH_MS) || elapsed > MAX_LISTEN_MS) {
            session.requestStop();
            return;
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        /* no Web Audio: the user taps the mic to finish */
      }

      const chunks = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = async () => {
        sessionRef.current = null;
        cleanupAudioGraph();
        setListening(false);
        setHeardSpeech(false);
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (!session.heard || blob.size < 1200) {
          setError(message('no-speech'));
          return;
        }
        setTranscribing(true);
        try {
          const res = await api.stt(blob, lang);
          if (res.transcript) {
            setInterim(res.transcript);
            onFinal(res.transcript);
          } else {
            setCloudSttFailed(true);
            setError(
              recognitionSupported
                ? uiLangRef.current.startsWith('en')
                  ? 'Cloud speech is unavailable — switched to browser speech. Tap the mic again.'
                  : 'Cloud awaaz abhi uplabdh nahi — browser awaaz chalu kar di. Mic phir se dabaiye.'
                : message('service-not-allowed'),
            );
          }
        } catch {
          setCloudSttFailed(true);
          setError(message('network'));
        } finally {
          setTranscribing(false);
        }
      };
      recorder.start(250);
      setListening(true);
      setHeardSpeech(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cleanupAudioGraph, recognitionSupported],
  );

  const startListening = useCallback(
    (lang, onFinal) => {
      setError(null);
      setInterim('');
      stopSpeaking();
      if (sttEngine === 'cloud') return startCloudRecording(lang, onFinal);
      if (sttEngine === 'browser') {
        try {
          return startBrowserRecognition(lang, onFinal);
        } catch {
          sessionRef.current = null;
          setListening(false);
          setError(message('service-not-allowed'));
          return undefined;
        }
      }
      setError(message('service-not-allowed'));
      return undefined;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sttEngine, startCloudRecording, startBrowserRecognition, stopSpeaking],
  );

  /** "I'm done speaking" — submits what was heard so far. */
  const stopListening = useCallback(() => sessionRef.current?.requestStop?.(), []);

  // ---------------------------------------------------------------------------
  // Text-to-speech
  // ---------------------------------------------------------------------------
  const speakWithBrowser = useCallback(
    async (text, lang, token, fallbackText) => {
      if (!ttsSupported) return;
      const synth = window.speechSynthesis;
      synth.cancel();
      const voices = await loadVoices();
      if (token !== speakTokenRef.current) return;
      let voice;
      let spoken = text;
      let spokenLang = lang;
      if (lang.startsWith('hi')) {
        voice = findHindiVoice(voices);
        if (!voice && fallbackText) {
          // No Hindi voice installed: an Indian-English voice reads the Hinglish caption well.
          voice = findEnglishVoice(voices);
          spoken = fallbackText;
          spokenLang = 'en-IN';
        }
      } else voice = findEnglishVoice(voices);

      const chunks = chunkForSpeech(prepareForSpeech(spoken));
      setSpeaking(true);
      chunks.forEach((chunk, i) => {
        const u = new SpeechSynthesisUtterance(chunk);
        u.lang = voice?.lang || spokenLang;
        if (voice) u.voice = voice;
        u.rate = SPEECH_RATE;
        u.pitch = 1;
        if (i === chunks.length - 1) {
          u.onend = () => token === speakTokenRef.current && setSpeaking(false);
          u.onerror = () => token === speakTokenRef.current && setSpeaking(false);
        }
        synth.speak(u);
      });
    },
    [ttsSupported],
  );

  /**
   * Speaks text aloud (cloud voice if available, else the browser voice).
   * @param {string} text  what to say (Devanagari for Hindi)
   * @param {string} lang  'hi-IN' | 'en-IN'
   * @param {{ fallbackText?: string, cloud?: boolean }} [opts] fallbackText = Hinglish caption,
   *        read by an Indian-English voice when no Hindi voice exists
   */
  const speak = useCallback(
    async (text, lang = 'hi-IN', { fallbackText, cloud = cloudMode } = {}) => {
      if (!text) return;
      stopSpeaking();
      const token = speakTokenRef.current;
      if (cloud) {
        try {
          setSpeaking(true);
          const res = await api.tts(prepareForSpeech(text), lang);
          if (token !== speakTokenRef.current) return;
          if (res.audioBase64) {
            const audio = new Audio(`data:${res.mimeType || 'audio/wav'};base64,${res.audioBase64}`);
            audioRef.current = audio;
            audio.onended = () => token === speakTokenRef.current && setSpeaking(false);
            audio.onerror = () => token === speakTokenRef.current && speakWithBrowser(text, lang, token, fallbackText);
            await audio.play();
            return;
          }
        } catch {
          /* fall back to browser voice below */
        }
        if (token !== speakTokenRef.current) return;
      }
      try {
        await speakWithBrowser(text, lang, token, fallbackText);
      } catch {
        setSpeaking(false);
      }
    },
    [cloudMode, speakWithBrowser, stopSpeaking],
  );

  useEffect(
    () => () => {
      const s = sessionRef.current;
      if (s?.kind === 'browser') {
        s.done = true;
        s.rec?.abort?.();
      }
      if (s?.kind === 'cloud' && s.recorder.state === 'recording') s.recorder.stop();
      cleanupAudioGraph();
      if (ttsSupported) window.speechSynthesis.cancel();
    },
    [cleanupAudioGraph, ttsSupported],
  );

  return {
    sttEngine,
    recognitionSupported,
    ttsSupported,
    hindiVoiceAvailable,
    listening,
    heardSpeech,
    transcribing,
    interim,
    level,
    speaking,
    error,
    clearError: () => setError(null),
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
