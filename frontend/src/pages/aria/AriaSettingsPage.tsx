import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { Check, Cpu, Keyboard, Mail, Mic2, Play, Square, User } from 'lucide-react';
import { ENGLISH_VOICES, interrupt, speak, useSpeaking, useVoicePrefs, type SpeechLang, type UiLang } from '../../lib/aria-voice';
import { useT } from '../../lib/aria-i18n';

type Tab = 'personal' | 'models';

export function AriaSettingsPage() {
  const t = useT();
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mx-auto w-full max-w-[980px] px-10 pt-10">
        <h1 className="text-[24px] font-semibold">{t('settings')}</h1>
      </div>
      <PersonalSettings />
    </div>
  );
}

function PersonalSettings() {
  const t = useT();
  const p = useVoicePrefs();
  const speaking = useSpeaking((s) => s.speaking);

  const preview = () => {
    interrupt();
    const he = p.speechLanguage === 'he' || (p.speechLanguage === 'auto' && p.uiLanguage === 'he');
    speak(
      he
        ? `שלום${p.userName ? ` ${p.userName}` : ''}, אני ARIA. אני כאן כדי לעזור לך לנהל את היום שלך.`
        : `Hello${p.userName ? ` ${p.userName}` : ''}, I'm ARIA. I'm here to help you run your day, calmly and on time.`,
    );
  };

  return (
    <div className="aria-scroll flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-[980px] flex-col gap-6 px-10 pb-14 pt-8">
        <Card icon={User} title={t('personal')}>
          <Row label={t('yourName')}>
            <input className="aria-input !w-[280px]" dir="auto" value={p.userName} onChange={(e) => p.setPrefs({ userName: e.target.value })} placeholder="Dana" />
          </Row>
          <Row label={t('interfaceLang')}>
            <Segmented
              value={p.uiLanguage}
              options={[['en', 'English'], ['he', 'עברית']]}
              onChange={(v) => p.setPrefs({ uiLanguage: v as UiLang })}
            />
          </Row>
        </Card>

        <Card icon={Mic2} title={t('voice')}>
          <Row label={t('speechLang')} hint="Hebrew text is always read by the Hebrew voice.">
            <Segmented
              value={p.speechLanguage}
              options={[['auto', t('auto')], ['en', 'English'], ['he', 'עברית']]}
              onChange={(v) => p.setPrefs({ speechLanguage: v as SpeechLang })}
            />
          </Row>
          <Row label={t('englishVoice')}>
            <select className="aria-input !w-[280px]" value={p.englishVoice} onChange={(e) => p.setPrefs({ englishVoice: e.target.value })}>
              {ENGLISH_VOICES.map((v) => (
                <option key={v.id} value={v.id}>{v.label}</option>
              ))}
            </select>
          </Row>
          <Row label={t('hebrewVoice')}>
            <span className="text-[13.5px] text-[var(--color-text-secondary)]">Hila — warm, natural (he-IL)</span>
          </Row>
          <Row label={t('speed')} hint={`${p.speed.toFixed(2)}×`}>
            <input
              type="range"
              className="aria-range !w-[280px]"
              min={0.6}
              max={1.6}
              step={0.05}
              value={p.speed}
              onChange={(e) => p.setPrefs({ speed: Number(e.target.value) })}
            />
          </Row>
          <Row label={t('autoSpeak')}>
            <Toggle on={p.autoSpeak} onChange={(v) => p.setPrefs({ autoSpeak: v })} />
          </Row>
          <div className="mt-2 flex gap-2">
            <button className="aria-btn aria-btn-primary" onClick={preview}>
              <Play size={14} /> {t('preview')}
            </button>
            {speaking && (
              <button className="aria-btn" onClick={interrupt}>
                <Square size={12} /> {t('interrupt')}
              </button>
            )}
          </div>
        </Card>

        <DesktopSettings />

        <ModelsKeys />
      </div>
    </div>
  );
}

type DesktopPrefs = { hotkey: 'right' | 'left' | 'rctrl' | 'ralt' | 'off'; always_show: boolean };

function DesktopSettings() {
  const he = useVoicePrefs((s) => s.uiLanguage) === 'he';
  const [prefs, setPrefs] = useState<DesktopPrefs | null>(null);
  useEffect(() => {
    apiFetch('/v1/aria/desktop').then((r) => (r.ok ? r.json() : null)).then(setPrefs).catch(() => {});
  }, []);
  const save = async (patch: Partial<DesktopPrefs>) => {
    setPrefs((p) => (p ? { ...p, ...patch } : p));
    const r = await apiFetch('/v1/aria/desktop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).catch(() => null);
    if (r?.ok) setPrefs(await r.json());
  };
  if (!prefs) return null;
  return (
    <Card icon={Keyboard} title={he ? 'אפליקציית שולחן העבודה' : 'Desktop app'}>
      <Row
        label={he ? 'מקש לדיבור עם ARIA' : 'Talk-to-ARIA key'}
        hint={he ? 'הקשה קצרה על המקש לבד מקפיצה את הכדור ומקשיבה' : 'A quick tap on its own pops the orb up and listens'}
      >
        <Segmented
          value={prefs.hotkey}
          options={[['right', he ? 'Shift ימני' : 'Right Shift'], ['left', he ? 'Shift שמאלי' : 'Left Shift'], ['rctrl', he ? 'Ctrl ימני' : 'Right Ctrl'], ['ralt', he ? 'Alt ימני' : 'Right Alt'], ['off', he ? 'כבוי' : 'Off']]}
          onChange={(v) => void save({ hotkey: v as DesktopPrefs['hotkey'] })}
        />
      </Row>
      <Row
        label={he ? 'להציג את האי בראש המסך' : 'Show the status island'}
        hint={he ? 'גלולה קטנה בראש המסך שמראה אם ARIA מקשיבה, חושבת או מדברת' : 'A small pill at the top of the screen that shows when ARIA listens, thinks or speaks'}
      >
        <Toggle on={prefs.always_show} onChange={(v) => void save({ always_show: v })} />
      </Row>
    </Card>
  );
}

type KeyStatus = { provider: string; providers: string[]; keys: Record<string, boolean> };

const PROVIDERS: Record<string, { label: string; key?: string; hint: string }> = {
  nvidia: { label: 'NVIDIA Nemotron', key: 'NVIDIA_API_KEY', hint: 'Free key at build.nvidia.com (nvapi-…)' },
  openrouter: { label: 'OpenRouter', key: 'OPENROUTER_API_KEY', hint: 'openrouter.ai › Keys (sk-or-…)' },
  gemini: { label: 'Google Gemini', key: 'GEMINI_API_KEY', hint: 'aistudio.google.com/apikey' },
  openai: { label: 'OpenAI', key: 'OPENAI_API_KEY', hint: 'platform.openai.com (sk-…)' },
  claude: { label: 'Anthropic Claude', key: 'ANTHROPIC_API_KEY', hint: 'console.anthropic.com (sk-ant-…)' },
  omniroute: { label: 'OmniRoute (local router)', hint: 'Runs on 127.0.0.1:20128 with your own combo' },
};

function ModelsKeys() {
  const he = useVoicePrefs((s) => s.uiLanguage) === 'he';
  const [st, setSt] = useState<KeyStatus | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<string | null>(null);
  const load = () =>
    apiFetch('/v1/aria/keys').then((r) => (r.ok ? r.json() : null)).then(setSt).catch(() => setSt(null));
  useEffect(() => {
    void load();
  }, []);
  const save = async (values: Record<string, string>) => {
    const r = await apiFetch('/v1/aria/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values }),
    }).catch(() => null);
    if (r?.ok) {
      setSt(await r.json());
      setDrafts({});
      setSaved(Object.keys(values)[0]);
      setTimeout(() => setSaved(null), 1800);
    }
  };
  if (!st) return null;
  const p = PROVIDERS[st.provider] ?? PROVIDERS.omniroute;
  const keyRow = (name: string, label: string, hint: string, secret = true) => (
    <Row key={name} label={label} hint={hint}>
      <div className="flex items-center gap-2">
        <input
          className="aria-input !w-[280px]"
          type={secret ? 'password' : 'text'}
          placeholder={st.keys[name] ? (he ? 'שמור • הקלד כדי להחליף' : 'Saved • type to replace') : ''}
          value={drafts[name] ?? ''}
          onChange={(e) => setDrafts({ ...drafts, [name]: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && drafts[name]?.trim() && void save({ [name]: drafts[name].trim() })}
        />
        <button
          className="aria-btn !h-[42px]"
          disabled={!drafts[name]?.trim()}
          onClick={() => void save({ [name]: drafts[name].trim() })}
        >
          {saved === name ? <Check size={14} /> : he ? 'שמור' : 'Save'}
        </button>
      </div>
    </Row>
  );
  return (
    <>
      <Card icon={Cpu} title={he ? 'המוח של ARIA' : "ARIA's brain"}>
        <Row label={he ? 'ספק AI' : 'AI provider'} hint={he ? 'נשמר בקובץ המפתחות שלך, על המחשב בלבד' : 'Saved in your local keys file only'}>
          <select className="aria-input !w-[280px]" value={st.provider} onChange={(e) => void save({ ARIA_PROVIDER: e.target.value })}>
            {st.providers.map((k) => (
              <option key={k} value={k}>{PROVIDERS[k]?.label ?? k}</option>
            ))}
          </select>
        </Row>
        {p.key ? keyRow(p.key, he ? 'מפתח API' : 'API key', p.hint) : (
          <Row label="OmniRoute" hint={p.hint}><span /></Row>
        )}
      </Card>
      <Card icon={Mail} title="Gmail">
        {keyRow('GMAIL_ADDRESS', he ? 'כתובת Gmail' : 'Gmail address', 'you@gmail.com', false)}
        {keyRow('GMAIL_APP_PASSWORD', he ? 'סיסמת אפליקציה' : 'App password', he ? 'myaccount.google.com › אבטחה › סיסמאות לאפליקציות' : 'myaccount.google.com › Security › App passwords')}
      </Card>
    </>
  );
}

function Card({ icon: Icon, title, children }: { icon: typeof User; title: string; children: React.ReactNode }) {
  return (
    <section className="aria-glass aria-rise p-7">
      <div className="mb-5 flex items-center gap-2.5 text-[15px] font-medium">
        <Icon size={16} strokeWidth={1.6} className="text-[var(--aria-ice)]" /> {title}
      </div>
      <div className="flex flex-col">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-[var(--color-border-subtle)] py-4 last:border-0">
      <div>
        <div className="text-[14px]">{label}</div>
        {hint && <div className="mt-0.5 text-[12px] text-[var(--color-text-tertiary)]">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function Segmented({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="flex rounded-full border border-[var(--color-border)] p-1">
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          className="h-8 cursor-pointer rounded-full px-4 text-[13px] transition-all duration-300"
          style={{
            background: value === v ? 'linear-gradient(180deg,#f4f7ff,#c9d6f2)' : undefined,
            color: value === v ? '#05070f' : 'var(--color-text-secondary)',
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="relative h-6 w-11 cursor-pointer rounded-full transition-colors duration-300"
      style={{ background: on ? 'var(--aria-ice)' : 'rgba(143,184,255,0.15)' }}
    >
      <span
        className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-300"
        style={{ insetInlineStart: on ? 22 : 2 }}
      />
    </button>
  );
}
