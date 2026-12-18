// ARIA's conversation engine, shared by Home and Assistant: sessions (kept locally),
// voice capture with live transcription, the brain's streamed reply (with tool use
// status for the orb) and spoken answers that the user can interrupt.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { apiFetch, transcribeAudio } from './api';
import { splitStatusFrames, type OrbEvent } from './orbStates';
import { interrupt, speak, sentences, useSpeaking, useVoicePrefs, isHebrew } from './aria-voice';
import type { AriaOrbState } from '../components/aria/AriaOrb';

export interface AriaMessage {
  id: string;
  role: 'user' | 'aria';
  text: string;
  ts: number;
  tools?: string[];
  error?: boolean;
  voice?: boolean;
}
export interface AriaSession {
  id: string;
  title: string;
  created: number;
  updated: number;
  messages: AriaMessage[];
}

type Phase = 'idle' | 'listening' | 'transcribing' | 'thinking' | 'executing';

interface AssistantStore {
  sessions: AriaSession[];
  activeId: string | null;
  phase: Phase;
  interim: string;
  micError: string | null;
  activeTool: string | null;
  newSession: () => string;
  selectSession: (id: string) => void;
  deleteSession: (id: string) => void;
  clearAll: () => void;
  send: (text: string, opts?: { voice?: boolean }) => Promise<void>;
  stop: () => void;
  toggleListening: () => void;
}

const uid = () => crypto.randomUUID();
const now = () => Date.now();

let abort: AbortController | null = null;
let recognition: SpeechRecognitionLike | null = null;
let recorder: MediaRecorder | null = null;
let micStream: MediaStream | null = null;
let micAnalyser: AnalyserNode | null = null;
let micCtx: AudioContext | null = null;
let useRecorderFallback = false;
const micBuf = new Uint8Array(256);

/** 0..1 loudness of the microphone while listening (for the orb). */
export function micLevel(): number {
  if (!micAnalyser) return 0;
  micAnalyser.getByteTimeDomainData(micBuf);
  let sum = 0;
  for (let i = 0; i < micBuf.length; i++) {
    const v = (micBuf[i] - 128) / 128;
    sum += v * v;
  }
  return Math.min(1, Math.sqrt(sum / micBuf.length) * 5);
}

async function openMic(): Promise<MediaStream> {
  micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  try {
    micCtx = new AudioContext();
    micAnalyser = micCtx.createAnalyser();
    micAnalyser.fftSize = 256;
    micCtx.createMediaStreamSource(micStream).connect(micAnalyser);
  } catch { /* level meter only */ }
  return micStream;
}

function closeMic() {
  micStream?.getTracks().forEach((t) => t.stop());
  micStream = null;
  micAnalyser = null;
  void micCtx?.close().catch(() => {});
  micCtx = null;
}

// Minimal typing for the Web Speech API (not in lib.dom for every TS target).
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
const SR = (): (new () => SpeechRecognitionLike) | null => {
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as (new () => SpeechRecognitionLike) | null;
};

function recognitionLang(): string {
  const p = useVoicePrefs.getState();
  if (p.speechLanguage === 'he') return 'he-IL';
  if (p.speechLanguage === 'en') return 'en-US';
  return p.uiLanguage === 'he' ? 'he-IL' : 'en-US';
}

export function titleFrom(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  return t.length > 42 ? `${t.slice(0, 40)}…` : t || 'New conversation';
}

export const useAssistant = create<AssistantStore>()(
  persist(
    (set, get) => {
      const patchMsg = (sid: string, mid: string, fn: (m: AriaMessage) => AriaMessage) =>
        set((s) => ({
          sessions: s.sessions.map((x) =>
            x.id !== sid ? x : { ...x, updated: now(), messages: x.messages.map((m) => (m.id === mid ? fn(m) : m)) },
          ),
        }));

      const finishListening = (text: string) => {
        set({ phase: 'idle', interim: '' });
        closeMic();
        if (text.trim()) void get().send(text.trim(), { voice: true });
      };

      return {
        sessions: [],
        activeId: null,
        phase: 'idle',
        interim: '',
        micError: null,
        activeTool: null,

        newSession: () => {
          const s: AriaSession = { id: uid(), title: 'New conversation', created: now(), updated: now(), messages: [] };
          set((st) => ({ sessions: [s, ...st.sessions.filter((x) => x.messages.length)], activeId: s.id }));
          return s.id;
        },
        selectSession: (id) => set({ activeId: id }),
        deleteSession: (id) =>
          set((s) => ({ sessions: s.sessions.filter((x) => x.id !== id), activeId: s.activeId === id ? null : s.activeId })),
        clearAll: () => set({ sessions: [], activeId: null }),

        stop: () => {
          abort?.abort();
          abort = null;
          interrupt();
          recognition?.abort();
          if (recorder?.state === 'recording') {
            recorder.onstop = null;
            recorder.stop();
          }
          closeMic();
          set({ phase: 'idle', interim: '', activeTool: null });
        },

        toggleListening: () => {
          const { phase } = get();
          if (phase === 'listening') {
            if (recognition) recognition.stop();
            else if (recorder?.state === 'recording') recorder.stop();
            return;
          }
          // Talking over ARIA interrupts her.
          get().stop();
          set({ micError: null });
          const Ctor = SR();
          if (Ctor && !useRecorderFallback) {
            const rec = new Ctor();
            recognition = rec;
            rec.lang = recognitionLang();
            rec.interimResults = true;
            rec.continuous = false;
            let finalText = '';
            rec.onresult = (e) => {
              let interim = '';
              for (let i = e.resultIndex; i < e.results.length; i++) {
                const r = e.results[i];
                if (r.isFinal) finalText += r[0].transcript;
                else interim += r[0].transcript;
              }
              set({ interim: (finalText + ' ' + interim).trim() });
            };
            rec.onerror = (e) => {
              if (e.error === 'network' || e.error === 'service-not-allowed' || e.error === 'language-not-supported') {
                useRecorderFallback = true; // this webview has no speech service: use the local Whisper path
              }
              if (e.error === 'not-allowed') set({ micError: 'Microphone access was denied.' });
            };
            rec.onend = () => {
              recognition = null;
              finishListening(finalText || get().interim);
            };
            void openMic().catch(() => {});
            try {
              rec.start();
              set({ phase: 'listening', interim: '' });
            } catch {
              recognition = null;
              useRecorderFallback = true;
            }
            if (!useRecorderFallback) return;
          }
          // Fallback: record, then transcribe on the local speech backend.
          void openMic()
            .then((stream) => {
              const chunks: Blob[] = [];
              const r = new MediaRecorder(stream);
              recorder = r;
              r.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);
              r.onstop = async () => {
                recorder = null;
                closeMic();
                set({ phase: 'transcribing', interim: '' });
                try {
                  const res = await transcribeAudio(new Blob(chunks, { type: r.mimeType || 'audio/webm' }));
                  set({ interim: res.text });
                  finishListening(res.text);
                } catch {
                  set({ phase: 'idle', micError: 'I could not transcribe that. Is the speech backend running?' });
                }
              };
              r.start();
              set({ phase: 'listening', interim: '' });
            })
            .catch(() => set({ phase: 'idle', micError: 'Microphone access was denied.' }));
        },

        send: async (text, opts = {}) => {
          const st = get();
          abort?.abort();
          interrupt();
          let sid = st.activeId && st.sessions.some((s) => s.id === st.activeId) ? st.activeId : null;
          if (!sid) sid = get().newSession();
          const userMsg: AriaMessage = { id: uid(), role: 'user', text, ts: now(), voice: opts.voice };
          const reply: AriaMessage = { id: uid(), role: 'aria', text: '', ts: now(), tools: [] };
          set((s) => ({
            phase: 'thinking',
            activeTool: null,
            sessions: s.sessions.map((x) =>
              x.id !== sid
                ? x
                : {
                    ...x,
                    title: x.messages.length ? x.title : titleFrom(text),
                    updated: now(),
                    messages: [...x.messages, userMsg, reply],
                  },
            ),
          }));
          const session = get().sessions.find((x) => x.id === sid)!;
          const history = session.messages
            .filter((m) => m.id !== reply.id && m.text && !m.error)
            .slice(-14)
            .map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.text }));

          const speakOut = useVoicePrefs.getState().autoSpeak || opts.voice;
          const ctrl = new AbortController();
          abort = ctrl;
          let full = '';
          let spokenUpTo = 0;
          let tools = 0;
          const speakReady = (final: boolean) => {
            if (!speakOut) return;
            const rest = full.slice(spokenUpTo);
            const m = final ? rest.length : Math.max(rest.search(/[.!?…\n][^.!?…\n]*$/) + 1, 0);
            if (m > 0 && (final || /[.!?…\n]/.test(rest))) {
              const chunk = rest.slice(0, m);
              if (sentences(chunk).length) speak(chunk);
              spokenUpTo += m;
            }
          };
          try {
            const r = await apiFetch('/v1/ultron/reply/stream', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ conversation_id: `aria-${sid}`, messages: history, events: true }),
              signal: ctrl.signal,
            });
            if (!r.ok || !r.body) throw new Error(`ARIA could not answer (${r.status}).`);
            const reader = r.body.getReader();
            const dec = new TextDecoder();
            let partial = '';
            const onEvent = (ev: OrbEvent) => {
              if (ev.type === 'tool') {
                tools += ev.phase === 'start' ? 1 : -1;
                if (ev.phase === 'start') patchMsg(sid!, reply.id, (m) => ({ ...m, tools: [...(m.tools ?? []), ev.name] }));
                set({ phase: tools > 0 ? 'executing' : 'thinking', activeTool: tools > 0 ? ev.name : null });
              }
            };
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              const { text: chunk, events, rest } = splitStatusFrames(partial + dec.decode(value, { stream: true }));
              partial = rest;
              events.forEach(onEvent);
              if (chunk) {
                full += chunk;
                patchMsg(sid!, reply.id, (m) => ({ ...m, text: full }));
                if (get().phase !== 'executing') set({ phase: 'idle' });
                speakReady(false);
              }
            }
            speakReady(true);
            if (!full.trim()) {
              patchMsg(sid!, reply.id, (m) => ({ ...m, text: isHebrew(text) ? 'לא קיבלתי תשובה. נסה שוב.' : 'I did not get an answer. Please try again.', error: true }));
            }
          } catch (err) {
            if ((err as Error).name !== 'AbortError') {
              patchMsg(sid!, reply.id, (m) => ({
                ...m,
                error: true,
                text: full || `I can't reach my brain right now. Check that the ARIA backend is running and a model is set in Settings.`,
              }));
            }
          } finally {
            if (abort === ctrl) abort = null;
            set({ phase: 'idle', activeTool: null });
          }
        },
      };
    },
    {
      name: 'aria-sessions',
      partialize: (s) => ({ sessions: s.sessions.slice(0, 100), activeId: s.activeId }),
    },
  ),
);

/** The orb's look from the assistant phase and whether ARIA is talking. */
export function useOrbState(): AriaOrbState {
  const phase = useAssistant((s) => s.phase);
  const speaking = useSpeaking((s) => s.speaking);
  if (phase === 'listening') return 'listening';
  if (phase === 'executing') return 'executing';
  if (phase === 'thinking' || phase === 'transcribing') return 'thinking';
  if (speaking) return 'speaking';
  return 'idle';
}
