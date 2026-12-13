/**
 * Senior's display and voice preferences, kept on this device.
 *   textScale  'md' | 'lg' | 'xl'     → the root font size, so every rem-based size grows together
 *   voiceSpeed 'slow' | 'normal' | 'fast' → playback rate (pitch preserved) for the cloud voice,
 *                                        and the speaking rate for the browser voice
 *   aiOnly     'off' | 'on'            → experimental: the AI alone decides the verdict (needs a key)
 */
import { useEffect, useState } from 'react';

const KEYS = { textScale: 'kavach.textScale', voiceSpeed: 'kavach.voiceSpeed', aiOnly: 'kavach.aiOnly' };
export const TEXT_SCALES = { md: '100%', lg: '112.5%', xl: '125%' };
export const VOICE_SPEEDS = { slow: 0.85, normal: 1, fast: 1.15 };
const AI_ONLY = { off: true, on: true };
const DEFAULTS = { textScale: 'md', voiceSpeed: 'normal', aiOnly: 'off' };
const listeners = new Set();

const read = (name) => {
  try {
    const v = localStorage.getItem(KEYS[name]);
    const allowed = name === 'textScale' ? TEXT_SCALES : name === 'aiOnly' ? AI_ONLY : VOICE_SPEEDS;
    return v && v in allowed ? v : DEFAULTS[name];
  } catch {
    return DEFAULTS[name];
  }
};

export const getPref = (name) => read(name);
export const voiceRate = () => VOICE_SPEEDS[read('voiceSpeed')];

export function applyTextScale(scale = read('textScale')) {
  document.documentElement.style.fontSize = TEXT_SCALES[scale] ?? TEXT_SCALES.md;
  document.documentElement.dataset.textScale = TEXT_SCALES[scale] ? scale : 'md';
}

export function setPref(name, value) {
  try {
    localStorage.setItem(KEYS[name], value);
  } catch {
    /* private mode: applies for this visit only */
  }
  if (name === 'textScale') applyTextScale(value);
  listeners.forEach((fn) => fn());
}

/** React hook: [value, setValue] for one preference, kept in sync across components. */
export function usePref(name) {
  const [value, setValue] = useState(() => read(name));
  useEffect(() => {
    const fn = () => setValue(read(name));
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, [name]);
  return [value, (v) => setPref(name, v)];
}
