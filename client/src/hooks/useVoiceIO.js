/**
 * useVoiceIO — everything audio in one hook.
 *
 * LISTENING
 *  - "stream"  (Sarvam key on the server): mic → AudioWorklet (16 kHz PCM16, 100 ms frames)
 *              → WebSocket /api/stt/stream → Sarvam Saaras v4 realtime. The language is
 *              auto-detected on the first sentence of a case, then locked for clean live captions.
 *  - "browser" (no key, or the stream fails): Web Speech API in hi-IN / en-IN.
 *  - "none":   neither available → text box + demo scenarios.
 *
 *  End of turn ("has the senior finished?"):
 *    Sarvam VAD closes a sentence after 1.2 s of silence, then Kavach waits a short grace:
 *    0.5 s after a complete sentence, 1.5 s if it sounded unfinished (ends with a comma or
 *    "aur / matlab / toh / and / but…"). Speaking again during the grace continues the turn.
 *    Tapping the mic ends the turn at once. Max 60 s per turn; 10 s with no speech → stop.
 *
 * SPEAKING
 *  - Sarvam Bulbul v3 in the reply's language, one sentence at a time: the first sentence
 *    plays while the next is generated. Otherwise the browser voice (Hindi from Devanagari,
 *    or the Hinglish caption with an Indian-English voice when no Hindi voice is installed).
 *  - speak() resolves when playback finishes, so callers can listen again right after.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { speakable } from '../lib/pronunciation.js';
import { voiceRate } from '../lib/prefs.js';

/** The senior's voice speed (settings), pitch preserved. */
const withRate = (audio) => {
  const rate = voiceRate();
  audio.defaultPlaybackRate = rate;
  audio.playbackRate = rate;
  audio.preservesPitch = true;
  return audio;
};

const SpeechRecognitionImpl = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export const SILENCE_MS = 3000; // browser-recognition mode: quiet time before the turn ends
export const GRACE_COMPLETE_MS = 500; // stream mode: after a sentence that sounds complete
export const GRACE_INCOMPLETE_MS = 1500; // stream mode: after a sentence that trails off
const NO_SPEECH_MS = 10000;
const MAX_LISTEN_MS = 60000;
const FINISH_WAIT_MS = 2500; // after a tap, how long to wait for Sarvam's last words
const MAX_RESTARTS = 8;
const SPEECH_RATE = 0.92;
const LANGUAGE_LOCK_CONFIDENCE = 0.7;
const STREAM_CHUNK_CHARS = 600; // per streamed request (text travels in the URL; ~6 KB encoded)
const CLIP_CHUNK_CHARS = 1200; // per whole-clip request (POST body)

/** Speech-recognition error codes → translation keys (see client/src/i18n). */
const ERROR_KEYS = {
  'not-allowed': 'voice.errNotAllowed',
  'service-not-allowed': 'voice.errBlocked',
  'no-speech': 'voice.errNoSpeech',
  'audio-capture': 'voice.errNoMic',
  network: 'voice.errNetwork',
};

/** Browser recognisers only cover Hindi/English well enough for Kavach's rules without the
 *  cloud key: South Indian languages default to Indian English, the others to Hindi. */
const browserRecognitionLanguage = (speech) => {
  const base = String(speech).slice(0, 2);
  if (base === 'en' || base === 'hi') return `${base}-IN`;
  return ['ta', 'te', 'kn', 'ml'].includes(base) ? 'en-IN' : 'hi-IN';
};

// Words that, at the end of a sentence, mean the speaker is probably not finished.
const TRAILING_CONNECTORS = new Set([
  'aur', 'ki', 'ke', 'ka', 'toh', 'to', 'matlab', 'phir', 'fir', 'lekin', 'par', 'ya', 'jo', 'ko', 'se', 'mein', 'mera', 'mere', 'meri',
  'and', 'but', 'so', 'because', 'or', 'the', 'my', 'that', 'then', 'और', 'कि', 'के', 'का', 'तो', 'मतलब', 'फिर', 'लेकिन', 'या', 'को', 'से', 'में',
]);
/** Does this final transcript sound like the speaker trailed off mid-thought? */
export function soundsUnfinished(text) {
  const t = String(text).trim();
  if (!t) return true;
  if (/[,;:\-–—]$/.test(t)) return true;
  if (!/[.!?।॥]$/.test(t)) return true;
  const lastWord = t.replace(/[.!?।॥]+$/, '').split(/\s+/).pop()?.toLowerCase();
  return TRAILING_CONNECTORS.has(lastWord);
}

/** Long digit strings are read digit-by-digit ("9 8 7 6…"), not as one huge number. */
export const prepareForSpeech = (text) => String(text).replace(/\d{6,}/g, (d) => d.split('').join(' '));

/** Splits long text at sentence ends into chunks of at most `max` characters (a longer sentence stays whole). */
function chunkForSpeech(text, max = 200) {
  const sentences = text.replace(/\s+/g, ' ').match(/[^.!?।॥]+[.!?।॥]*/g) ?? [text];
  const chunks = [];
  let current = '';
  for (const s of sentences) {
    if ((current + s).length > max && current) {
      chunks.push(current.trim());
      current = s;
    } else current += s;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

const streamUrl = (text, lang) => `/api/tts/stream?language=${encodeURIComponent(lang)}&text=${encodeURIComponent(text)}`;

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
const findHindiVoice = (voices) => voices.find((v) => isLang(v, 'hi') && /google/i.test(v.name)) || voices.find((v) => isLang(v, 'hi')) || null;
const findEnglishVoice = (voices) =>
  voices.find((v) => isLang(v, 'en-in') && /google/i.test(v.name)) ||
  voices.find((v) => isLang(v, 'en-in')) ||
  voices.find((v) => isLang(v, 'en-gb') || isLang(v, 'en-us')) ||
  voices.find((v) => isLang(v, 'en')) ||
  null;

/** Gentle two-note chime: rising when listening starts, falling when it stops. */
let earconCtx = null;
function playEarcon(kind) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    earconCtx = earconCtx ?? new Ctx();
    const ctx = earconCtx;
    const notes = kind === 'start' ? [523.25, 783.99] : [783.99, 523.25];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime + i * 0.11;
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  } catch {
    /* decorative */
  }
}

const canStream = typeof window !== 'undefined' && Boolean(window.AudioWorkletNode && window.WebSocket && navigator.mediaDevices?.getUserMedia);

export function useVoiceIO({ cloudMode = false, t = (k) => k } = {}) {
  const recognitionSupported = Boolean(SpeechRecognitionImpl);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const [streamFailed, setStreamFailed] = useState(false);
  const sttEngine = cloudMode && canStream && !streamFailed ? 'stream' : recognitionSupported ? 'browser' : 'none';

  const [listening, setListening] = useState(false);
  const [heardSpeech, setHeardSpeech] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [interim, setInterim] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [error, setError] = useState(null);
  const [level, setLevel] = useState(0);
  const [hindiVoiceAvailable, setHindiVoiceAvailable] = useState(null);
  const [detectedLanguage, setDetectedLanguage] = useState(null);

  const sessionRef = useRef(null);
  const audioRef = useRef(null);
  const preloadRef = useRef([]);
  const speakTokenRef = useRef(0);
  const speakDoneRef = useRef(null);
  const lockedLanguageRef = useRef(null);
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    if (!ttsSupported) return;
    loadVoices().then((voices) => setHindiVoiceAvailable(Boolean(findHindiVoice(voices))));
  }, [ttsSupported]);

  const message = (code) => tRef.current(ERROR_KEYS[code] ?? 'voice.errGeneric');

  // ---------------------------------------------------------------------------
  // Speaking
  // ---------------------------------------------------------------------------
  const stopSpeaking = useCallback(() => {
    speakTokenRef.current += 1;
    if (ttsSupported) window.speechSynthesis.cancel();
    for (const audio of [audioRef.current, ...(preloadRef.current ?? [])]) {
      if (!audio) continue;
      audio.pause();
      audio.removeAttribute('src'); // also cancels a pre-fetch in flight
      audio.load();
    }
    audioRef.current = null;
    preloadRef.current = [];
    speakDoneRef.current?.();
    speakDoneRef.current = null;
    setSpeaking(false);
  }, [ttsSupported]);

  /** Plays one streamed clip; resolves true when it finishes, false on error / interruption. */
  const playElement = (audio, token) =>
    new Promise((resolve) => {
      if (token !== speakTokenRef.current) return resolve(false);
      audioRef.current = withRate(audio);
      audio.onended = () => resolve(true);
      audio.onerror = () => resolve(false);
      audio.play().catch(() => resolve(false));
    });

  const playClip = (res, token) =>
    new Promise((resolve) => {
      if (token !== speakTokenRef.current) return resolve(false);
      const audio = withRate(new Audio(`data:${res.mimeType || 'audio/wav'};base64,${res.audioBase64}`));
      audioRef.current = audio;
      audio.onended = () => resolve(true);
      audio.onerror = () => resolve(false);
      audio.play().catch(() => resolve(false));
    });

  const speakWithBrowser = useCallback(
    (text, lang, token, fallbackText) =>
      new Promise((resolve) => {
        if (!ttsSupported) return resolve();
        const synth = window.speechSynthesis;
        synth.cancel();
        loadVoices().then((voices) => {
          if (token !== speakTokenRef.current) return resolve();
          let voice;
          let spoken = text;
          let spokenLang = lang;
          if (lang.startsWith('hi')) {
            voice = findHindiVoice(voices);
            if (!voice && fallbackText) {
              voice = findEnglishVoice(voices);
              spoken = fallbackText;
              spokenLang = 'en-IN';
            }
          } else if (lang.startsWith('en')) voice = findEnglishVoice(voices);
          else voice = voices.find((v) => isLang(v, lang.slice(0, 2))) ?? null;

          // Same pronunciation rules as the cloud voice ("PhonePe" → "Phone Pay"); the screen keeps the real spelling.
          const chunks = chunkForSpeech(prepareForSpeech(speakable(spoken)), 180);
          chunks.forEach((chunk, i) => {
            const u = new SpeechSynthesisUtterance(chunk);
            u.lang = voice?.lang || spokenLang;
            if (voice) u.voice = voice;
            u.rate = SPEECH_RATE * voiceRate();
            if (i === chunks.length - 1) {
              u.onend = () => resolve();
              u.onerror = () => resolve();
            }
            synth.speak(u);
          });
        });
      }),
    [ttsSupported],
  );

  /**
   * Speaks text and resolves when playback ends (or is interrupted).
   * @param {string} text   what to say (native script: Devanagari for Hindi, Tamil script for Tamil…)
   * @param {string} lang   BCP-47 code, e.g. 'hi-IN', 'ta-IN'
   * @param {{ fallbackText?: string }} [opts]  Hinglish caption for browsers without a Hindi voice
   */
  const speak = useCallback(
    async (text, lang = 'hi-IN', { fallbackText, cloud = cloudMode } = {}) => {
      if (!text) return;
      stopSpeaking();
      const token = speakTokenRef.current;
      setSpeaking(true);
      const finished = new Promise((resolve) => {
        speakDoneRef.current = resolve;
      });
      const run = async () => {
        if (cloud) {
          // 1) Streaming voice: MP3 starts playing while Sarvam is still generating it (~0.3 s to
          //    first sound), so the whole reply goes in ONE request: one natural intonation and no
          //    gaps between sentences. Only very long text is split, to keep the URL short.
          const chunks = chunkForSpeech(prepareForSpeech(text), STREAM_CHUNK_CHARS);
          const makeAudio = (chunk) => {
            const audio = new Audio(streamUrl(chunk, lang));
            audio.preload = 'auto';
            preloadRef.current.push(audio);
            return audio;
          };
          let played = 0;
          let next = makeAudio(chunks[0]);
          for (let i = 0; i < chunks.length; i += 1) {
            const current = next;
            if (i + 1 < chunks.length) next = makeAudio(chunks[i + 1]); // fetch the next sentence while this one plays
            const ok = await playElement(current, token);
            if (token !== speakTokenRef.current) return;
            if (!ok) break;
            played += 1;
          }
          if (played === chunks.length) return;
          if (played > 0) return; // partially spoken; don't start over in another voice
          // 2) Whole-clip cloud voice (no streaming support / proxy issue).
          try {
            const chunks = chunkForSpeech(prepareForSpeech(text), CLIP_CHUNK_CHARS);
            let next = api.tts(chunks[0], lang);
            for (let i = 0; i < chunks.length; i += 1) {
              const res = await next;
              if (token !== speakTokenRef.current) return;
              if (!res.audioBase64) throw new Error('no cloud audio');
              if (i + 1 < chunks.length) next = api.tts(chunks[i + 1], lang); // generate the next sentence while this one plays
              const ok = await playClip(res, token);
              if (!ok) return;
            }
            return;
          } catch {
            if (token !== speakTokenRef.current) return;
            // fall through to the browser voice
          }
        }
        await speakWithBrowser(text, lang, token, fallbackText);
      };
      run().finally(() => {
        if (token === speakTokenRef.current) {
          setSpeaking(false);
          speakDoneRef.current?.();
          speakDoneRef.current = null;
        }
      });
      return finished;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cloudMode, speakWithBrowser, stopSpeaking],
  );

  // ---------------------------------------------------------------------------
  // Listening — browser Web Speech API (no key, or stream failure)
  // ---------------------------------------------------------------------------
  const startBrowserRecognition = useCallback((lang, onFinal) => {
    const session = { kind: 'browser', committed: '', current: '', interim: '', heard: false, stopping: false, done: false, restarts: 0, rec: null, timers: {} };
    sessionRef.current = session;
    const recLang = browserRecognitionLanguage(lang);
    const fullText = () => `${session.committed} ${session.current} ${session.interim}`.replace(/\s+/g, ' ').trim();
    const clearTimers = () => Object.values(session.timers).forEach(clearTimeout);

    const finish = () => {
      if (session.done) return;
      session.done = true;
      clearTimers();
      sessionRef.current = null;
      setListening(false);
      setHeardSpeech(false);
      playEarcon('stop');
      const text = fullText();
      if (text) onFinal(text, { language: recLang });
      else if (!session.errorShown) setError(message('no-speech'));
    };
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
      rec.lang = recLang;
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
          armSilenceTimer();
        }
      };
      rec.onerror = (event) => {
        if (['no-speech', 'aborted'].includes(event.error)) return;
        session.errorShown = true;
        setError(message(event.error));
        session.fatal = ['not-allowed', 'service-not-allowed', 'audio-capture'].includes(event.error);
      };
      rec.onend = () => {
        session.committed = `${session.committed} ${session.current} ${session.interim}`.trim();
        session.current = '';
        session.interim = '';
        if (session.stopping || session.done || session.fatal || session.restarts >= MAX_RESTARTS) return finish();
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
    playEarcon('start');
    startInstance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------------------------------------------------------------------
  // Listening — Sarvam realtime stream
  // ---------------------------------------------------------------------------
  const startStream = useCallback(
    async (lang, onFinal) => {
      const session = { kind: 'stream', finals: [], partial: '', heard: false, done: false, finishing: false, language: null, confidence: 0, timers: {}, preBuffer: [] };
      sessionRef.current = session;
      setListening(true);
      setHeardSpeech(false);
      setTranscribing(false);
      playEarcon('start');

      const clearTimers = () => Object.values(session.timers).forEach(clearTimeout);
      const teardown = () => {
        clearTimers();
        session.stream?.getTracks().forEach((t) => t.stop());
        session.node?.port && (session.node.port.onmessage = null);
        session.ctx?.close().catch(() => {});
        if (session.ws && session.ws.readyState <= 1) {
          try {
            session.ws.send(JSON.stringify({ type: 'close' }));
          } catch {
            /* ignore */
          }
          session.ws.close();
        }
        setLevel(0);
      };
      const shownText = () => [...session.finals, session.partial].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();

      const finish = () => {
        if (session.done) return;
        session.done = true;
        teardown();
        if (sessionRef.current === session) sessionRef.current = null;
        setListening(false);
        setHeardSpeech(false);
        setTranscribing(false);
        playEarcon('stop');
        const text = session.finals.join(' ').replace(/\s+/g, ' ').trim();
        if (session.language && session.confidence >= LANGUAGE_LOCK_CONFIDENCE) {
          lockedLanguageRef.current = session.language;
          setDetectedLanguage(session.language);
        }
        if (text) onFinal(text, { language: session.language ?? lockedLanguageRef.current ?? lang, confidence: session.confidence });
        else setError(message('no-speech'));
      };

      // Any failure before we heard words: switch to the browser recogniser for this turn.
      const failOver = (reason) => {
        if (session.done) return;
        session.done = true;
        teardown();
        console.warn(`[voice] realtime stream unavailable (${reason}); using browser speech recognition`);
        setStreamFailed(true);
        setListening(false);
        if (session.finals.length) {
          onFinal(session.finals.join(' '), { language: session.language ?? lang });
        } else if (SpeechRecognitionImpl) {
          startBrowserRecognition(lang, onFinal);
        } else {
          setError(message('service-not-allowed'));
        }
      };

      const armGrace = (lastText) => {
        clearTimeout(session.timers.grace);
        session.timers.grace = setTimeout(finish, soundsUnfinished(lastText) ? GRACE_INCOMPLETE_MS : GRACE_COMPLETE_MS);
      };

      session.requestStop = () => {
        if (session.done || session.finishing) return;
        session.finishing = true;
        if (!session.heard) return finish();
        // Ask Sarvam to close the sentence now, then wait briefly for its final words.
        try {
          session.ws?.send(JSON.stringify({ type: 'finish' }));
        } catch {
          /* ignore */
        }
        setTranscribing(true);
        clearTimeout(session.timers.grace);
        session.timers.finishWait = setTimeout(finish, FINISH_WAIT_MS);
      };

      try {
        session.stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
        });
      } catch (err) {
        session.done = true;
        teardown();
        sessionRef.current = null;
        setListening(false);
        setError(message(err?.name === 'NotFoundError' ? 'audio-capture' : 'not-allowed'));
        return;
      }
      if (session.done) return teardown();

      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const language = lockedLanguageRef.current ?? 'auto';
      const ws = new WebSocket(`${proto}://${window.location.host}/api/stt/stream?language=${encodeURIComponent(language)}`);
      ws.binaryType = 'arraybuffer';
      session.ws = ws;
      session.timers.connect = setTimeout(() => !session.ready && failOver('connection timeout'), 5000);

      ws.onopen = () => {
        for (const buf of session.preBuffer.splice(0)) ws.send(buf);
      };
      ws.onmessage = (event) => {
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg.type === 'ready') {
          session.ready = true;
          clearTimeout(session.timers.connect);
        } else if (msg.type === 'unavailable') {
          failOver(msg.reason);
        } else if (msg.type === 'speech_start') {
          clearTimeout(session.timers.grace);
          clearTimeout(session.timers.noSpeech);
          if (!session.heard) {
            session.heard = true;
            setHeardSpeech(true);
          }
        } else if (msg.type === 'partial') {
          session.partial = msg.text ?? '';
          // Before the language is known, auto-detect partials are unreliable guesses; show
          // them only once the language is locked or when they are already in a native script.
          if (lockedLanguageRef.current || /[^\x00-\x7F]/.test(session.partial)) setInterim(shownText());
        } else if (msg.type === 'speech_end') {
          setTranscribing(true);
        } else if (msg.type === 'final') {
          session.partial = '';
          setTranscribing(false);
          const text = (msg.text ?? '').trim();
          if (msg.language) {
            session.language = msg.language;
            session.confidence = msg.confidence ?? 1;
            if (!lockedLanguageRef.current && session.confidence >= LANGUAGE_LOCK_CONFIDENCE) {
              ws.send(JSON.stringify({ type: 'lock', language: msg.language })); // clean partials from the next sentence on
            }
          }
          if (text) {
            session.finals.push(text);
            setInterim(shownText());
          }
          if (session.finishing) return finish();
          if (text) armGrace(text);
        } else if (msg.type === 'error' && msg.fatal) {
          failOver(msg.message);
        }
      };
      ws.onerror = () => failOver('socket error');
      ws.onclose = () => {
        if (session.done) return;
        if (session.finals.length) finish();
        else failOver('socket closed');
      };

      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        const ctx = new Ctx();
        session.ctx = ctx;
        await ctx.audioWorklet.addModule('/pcm-worklet.js');
        if (session.done) return teardown();
        const node = new AudioWorkletNode(ctx, 'pcm16-downsampler');
        session.node = node;
        const sink = ctx.createGain();
        sink.gain.value = 0; // keep the graph pulling audio without playing the mic back
        ctx.createMediaStreamSource(session.stream).connect(node).connect(sink).connect(ctx.destination);
        node.port.onmessage = ({ data }) => {
          setLevel(data.level);
          if (ws.readyState === WebSocket.OPEN) ws.send(data.pcm);
          else if (session.preBuffer.length < 30) session.preBuffer.push(data.pcm);
        };
      } catch (err) {
        failOver(`audio capture failed: ${err?.message ?? err}`);
        return;
      }

      session.timers.noSpeech = setTimeout(() => !session.heard && finish(), NO_SPEECH_MS);
      session.timers.max = setTimeout(() => session.requestStop(), MAX_LISTEN_MS);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [startBrowserRecognition],
  );

  // ---------------------------------------------------------------------------
  // Public controls
  // ---------------------------------------------------------------------------
  /**
   * Starts listening. onFinal(text, { language, confidence }) fires once per turn.
   * @param {string} lang UI language — the browser recogniser uses it; the stream auto-detects.
   */
  const startListening = useCallback(
    (lang, onFinal) => {
      if (sessionRef.current) return undefined;
      setError(null);
      setInterim('');
      stopSpeaking();
      if (sttEngine === 'stream') return startStream(lang, onFinal);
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
    [sttEngine, startStream, startBrowserRecognition, stopSpeaking],
  );

  /** "I'm done speaking" — submits what was heard so far. */
  const stopListening = useCallback(() => sessionRef.current?.requestStop?.(), []);

  /** New case: forget the detected language so the next sentence is auto-detected again. */
  const resetLanguage = useCallback(() => {
    lockedLanguageRef.current = null;
    setDetectedLanguage(null);
  }, []);

  useEffect(
    () => () => {
      const s = sessionRef.current;
      if (s) {
        s.done = true;
        s.rec?.abort?.();
        s.stream?.getTracks().forEach((t) => t.stop());
        s.ctx?.close().catch(() => {});
        s.ws?.close();
      }
      if (ttsSupported) window.speechSynthesis.cancel();
    },
    [ttsSupported],
  );

  return {
    sttEngine,
    recognitionSupported,
    ttsSupported,
    hindiVoiceAvailable,
    detectedLanguage,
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
    resetLanguage,
    speak,
    stopSpeaking,
  };
}
