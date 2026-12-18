import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { useNavigate } from 'react-router';
import { Cpu, Keyboard, Mic2, Play, Plug, Square, User } from 'lucide-react';
import { SettingsPage } from '../SettingsPage';
import { ENGLISH_VOICES, interrupt, speak, useSpeaking, useVoicePrefs, type SpeechLang, type UiLang } from '../../lib/aria-voice';
import { useT } from '../../lib/aria-i18n';

type Tab = 'personal' | 'models';

export function AriaSettingsPage() {
  const t = useT();
  const [tab, setTab] = useState<Tab>('personal');
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mx-auto w-full max-w-[980px] px-10 pt-10">
        <div className="aria-eyebrow aria-rise">ARIA</div>
        <h1 className="aria-title aria-rise mt-2 text-[38px]">{t('settings')}</h1>
        <div className="aria-rise aria-rise-1 mt-6 flex gap-1 border-b border-[var(--color-border-subtle)]">
          {(
            [
              ['personal', t('personal') + ' · ' + t('voice')],
              ['models', t('models') + ' · ' + t('integrations')],
            ] as [Tab, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className="relative cursor-pointer px-4 pb-3 text-[13.5px] transition-colors"
              style={{ color: tab === k ? 'var(--color-text)' : 'var(--color-text-tertiary)' }}
            >
              {label}
              {tab === k && <span className="absolute inset-x-3 -bottom-px h-px bg-[var(--aria-ice)] shadow-[0_0_10px_var(--aria-ice)]" />}
            </button>
          ))}
        </div>
      </div>
      {tab === 'personal' ? (
        <PersonalSettings />
      ) : (
        <div className="aria-settings-legacy flex min-h-0 flex-1 flex-col">
          <SettingsPage />
        </div>
      )}
    </div>
  );
}

function PersonalSettings() {
  const t = useT();
  const navigate = useNavigate();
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

        <Card icon={Cpu} title={t('models')}>
          <p className="text-[13.5px] leading-relaxed text-[var(--color-text-secondary)]">
            ARIA's brain runs through OmniRoute with NVIDIA Nemotron, OpenRouter or a local Ollama model as fallback.
            Choose the inference source and add keys in the models tab above.
          </p>
        </Card>

        <Card icon={Plug} title={t('integrations')}>
          <div className="grid grid-cols-2 gap-3">
            {[
              ['Gmail', 'GMAIL_ADDRESS + GMAIL_APP_PASSWORD in cloud-keys.env'],
              ['Data sources', 'Documents, notes and accounts ARIA can search'],
              ['Agents', 'Scheduled background assistants'],
              ['Voice HUD', 'Full-screen wake-word voice mode'],
            ].map(([name, desc]) => (
              <button
                key={name}
                className="aria-glass-soft aria-card-hover cursor-pointer p-4 text-start"
                onClick={() =>
                  navigate(name === 'Data sources' ? '/data-sources' : name === 'Agents' ? '/agents' : name === 'Voice HUD' ? '/ultron' : '/emails')
                }
              >
                <div className="text-[14px]">{name}</div>
                <div className="mt-1 text-[12px] text-[var(--color-text-tertiary)]">{desc}</div>
              </button>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

type DesktopPrefs = { hotkey: 'right' | 'left' | 'off'; always_show: boolean };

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
          options={[['right', he ? 'Shift ימני' : 'Right Shift'], ['left', he ? 'Shift שמאלי' : 'Left Shift'], ['off', he ? 'כבוי' : 'Off']]}
          onChange={(v) => void save({ hotkey: v as DesktopPrefs['hotkey'] })}
        />
      </Row>
      <Row
        label={he ? 'להציג את הכדור תמיד' : 'Always show the orb'}
        hint={he ? 'כבוי: הכדור מופיע רק כשמקישים על המקש או כשהיא מדברת' : 'Off: the orb appears only when you tap the key or while ARIA talks'}
      >
        <Toggle on={prefs.always_show} onChange={(v) => void save({ always_show: v })} />
      </Row>
    </Card>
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
