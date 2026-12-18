// ARIA's voice: a warm feminine neural voice (Edge, via /v1/aria/speak), sentence by
// sentence so she starts talking on the first sentence, interruptible at any moment.
// Falls back to the browser's own female voice when the backend voice is unavailable.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { apiFetch } from './api';

export type SpeechLang = 'auto' | 'en' | 'he';
export type UiLang = 'en' | 'he';

export interface VoicePrefs {
  userName: string;
  uiLanguage: UiLang;
  speechLanguage: SpeechLang;
  englishVoice: string;
  speed: number; // 0.5 - 2.0
  autoSpeak: boolean;
  setPrefs: (p: Partial<Omit<VoicePrefs, 'setPrefs'>>) => void;
}

export const ENGLISH_VOICES = [
  { id: 'en-US-AvaNeural', label: 'Ava — warm, expressive (US)' },
  { id: 'en-US-AriaNeural', label: 'Aria — clear, confident (US)' },
  { id: 'en-US-JennyNeural', label: 'Jenny — friendly, calm (US)' },
  { id: 'en-GB-SoniaNeural', label: 'Sonia — composed (UK)' },
];

export const useVoicePrefs = create<VoicePrefs>()(
  persist(
    (set) => ({
      userName: '',
      uiLanguage: 'en',
      speechLanguage: 'auto',
      englishVoice: 'en-US-AvaNeural',
      speed: 1,
      autoSpeak: true,
      setPrefs: (p) => set(p),
    }),
    { name: 'aria-voice-prefs' },
  ),
);

export const isHebrew = (t: string) => /[\u0590-\u05FF]/.test(t);

interface SpeechStore {
  speaking: boolean;
  setSpeaking: (v: boolean) => void;
}
export const useSpeaking = create<SpeechStore>((set) => ({
  speaking: false,
  setSpeaking: (speaking) => set({ speaking }),
}));

let queue: string[] = [];
let current: HTMLAudioElement | null = null;
let generation = 0;
let ctx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
const buf = new Uint8Array(256);
let fallbackUtter = false;

/** 0..1 loudness of what ARIA is saying right now (for the orb). */
export function speechLevel(): number {
  if (fallbackUtter) return 0.35 + 0.25 * Math.abs(Math.sin(performance.now() / 120));
  if (!analyser || !current) return 0;
  analyser.getByteTimeDomainData(buf);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = (buf[i] - 128) / 128;
    sum += v * v;
  }
  return Math.min(1, Math.sqrt(sum / buf.length) * 4);
}

function wire(el: HTMLAudioElement) {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const src = ctx.createMediaElementSource(el);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    src.connect(analyser);
    analyser.connect(ctx.destination);
  } catch {
    /* no Web Audio: still plays, the orb just breathes */
  }
}

async function fetchClip(text: string): Promise<Blob | null> {
  const p = useVoicePrefs.getState();
  try {
    const r = await apiFetch('/v1/aria/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        language: p.speechLanguage,
        voice: isHebrew(text) || p.speechLanguage === 'he' ? undefined : p.englishVoice,
        speed: p.speed,
      }),
    });
    return r.ok ? await r.blob() : null;
  } catch {
    return null;
  }
}

function browserSpeak(text: string, gen: number): Promise<void> {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    const p = useVoicePrefs.getState();
    const u = new SpeechSynthesisUtterance(text);
    const he = p.speechLanguage === 'he' || (p.speechLanguage === 'auto' && isHebrew(text));
    u.lang = he ? 'he-IL' : 'en-US';
    u.rate = p.speed;
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith(he ? 'he' : 'en'));
    u.voice =
      voices.find((v) => /female|ava|aria|jenny|samantha|zira|hila|carmit|sonia/i.test(v.name)) ??
      voices[0] ??
      null;
    u.onend = u.onerror = () => {
      fallbackUtter = false;
      resolve();
    };
    if (gen !== generation) return resolve();
    fallbackUtter = true;
    speechSynthesis.speak(u);
  });
}

function playBlob(blob: Blob, gen: number): Promise<void> {
  return new Promise((resolve) => {
    if (gen !== generation) return resolve();
    const url = URL.createObjectURL(blob);
    const el = new Audio(url);
    current = el;
    wire(el);
    const done = () => {
      URL.revokeObjectURL(url);
      if (current === el) current = null;
      resolve();
    };
    el.onended = done;
    el.onerror = done;
    el.play().catch(done);
  });
}

async function pump(gen: number) {
  const { setSpeaking } = useSpeaking.getState();
  setSpeaking(true);
  // Prefetch the next clip while the current one plays.
  let next: Promise<Blob | null> | null = null;
  while (queue.length && gen === generation) {
    const text = queue.shift()!;
    const clip = await (next ?? fetchClip(text));
    next = queue.length ? fetchClip(queue[0]) : null;
    if (gen !== generation) break;
    if (clip) await playBlob(clip, gen);
    else await browserSpeak(text, gen);
  }
  if (gen === generation) setSpeaking(false);
}

/** Split into sentences (English and Hebrew punctuation). */
export function sentences(text: string): string[] {
  return (text.replace(/[*_#`>]/g, '').match(/[^.!?…\n]+[.!?…]*\s*/g) ?? [])
    .map((s) => s.trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s));
}

/** Queue text to be spoken; starts immediately if ARIA is quiet. */
export function speak(text: string) {
  const parts = sentences(text);
  if (!parts.length) return;
  const idle = queue.length === 0 && !useSpeaking.getState().speaking;
  queue.push(...parts);
  if (idle) void pump(generation);
}

/** Stop talking now and drop everything queued. */
export function interrupt() {
  generation++;
  queue = [];
  if (current) {
    current.pause();
    current = null;
  }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  fallbackUtter = false;
  useSpeaking.getState().setSpeaking(false);
}
