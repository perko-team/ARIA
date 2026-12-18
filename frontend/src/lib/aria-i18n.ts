// ARIA's interface strings in English and Hebrew. Hebrew switches the layout to RTL.
import { useEffect } from 'react';
import { useVoicePrefs, type UiLang } from './aria-voice';

const en = {
  home: 'Home', assistant: 'Assistant', tasks: 'Tasks & Reminders', emails: 'Emails', settings: 'Settings',
  advanced: 'Advanced', modelChat: 'Model chat', voiceHud: 'Voice HUD', agents: 'Agents', dataSources: 'Data sources',
  dashboard: 'Usage', logs: 'Logs',
  goodMorning: 'Good morning', goodAfternoon: 'Good afternoon', goodEvening: 'Good evening', goodNight: 'Good night',
  homeLead: 'Here is where your day stands. Tap the orb or press Space to talk.',
  online: 'Local and private', inboxZero: 'No unread mail', idle: 'Ready', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking', executing: 'Working on it',
  openTasks: 'Open tasks', dueToday: 'Due today', unread: 'Unread mail', doneToday: 'Done today',
  upcoming: 'Upcoming reminders', noReminders: 'Nothing scheduled. Ask me to remind you of anything.',
  recent: 'Recent activity', noActivity: 'Actions I take on your behalf appear here.',
  inbox: 'Inbox', viewAll: 'View all', askAnything: 'Ask ARIA anything…', send: 'Send',
  newChat: 'New conversation', history: 'History', noHistory: 'Your conversations will appear here.',
  stop: 'Stop', interrupt: 'Interrupt', tapToTalk: 'Tap to talk', release: 'Tap to finish',
  suggestions: 'Try asking',
  addTask: 'Add task', taskPlaceholder: 'What needs to get done?', notes: 'Notes', due: 'Due', priority: 'Priority',
  remindMe: 'Remind me', all: 'All', today: 'Today', upcomingF: 'Upcoming', completed: 'Completed',
  low: 'Low', normal: 'Normal', high: 'High', noTasks: 'All clear. Nothing on your list.', delete: 'Delete',
  reminders: 'Reminders', cancel: 'Cancel', byVoice: 'Add by voice',
  searchMail: 'Search mail (Gmail search syntax works)', unreadOnly: 'Unread only', refresh: 'Refresh',
  summarize: 'Summarize', draftReply: 'Draft reply', compose: 'Compose', to: 'To', subject: 'Subject',
  saveDraft: 'Save to Gmail drafts', draftSaved: 'Draft saved in Gmail. Nothing was sent.', selectMail: 'Select a message to read it.',
  mailNotSetup: 'Connect Gmail to let ARIA read and draft mail.', mailSetupHow: 'Add GMAIL_ADDRESS and a Gmail app password (GMAIL_APP_PASSWORD) to ~/.openjarvis/cloud-keys.env, then restart ARIA.',
  summary: 'Summary', replyInstructions: 'How should I reply? (optional)',
  voice: 'Voice', language: 'Language', interfaceLang: 'Interface language', speechLang: 'Speech language',
  auto: 'Automatic', speed: 'Speaking speed', englishVoice: 'English voice', hebrewVoice: 'Hebrew voice',
  autoSpeak: 'Speak replies aloud', preview: 'Preview voice', yourName: 'Your name',
  models: 'AI models & keys', integrations: 'Integrations', personal: 'Personal', backendOffline: 'ARIA backend is not reachable',
};
export type I18nKey = keyof typeof en;

const he: Record<I18nKey, string> = {
  home: 'בית', assistant: 'עוזרת', tasks: 'משימות ותזכורות', emails: 'אימיילים', settings: 'הגדרות',
  advanced: 'מתקדם', modelChat: 'צ׳אט מודלים', voiceHud: 'מסך קולי', agents: 'סוכנים', dataSources: 'מקורות מידע',
  dashboard: 'שימוש', logs: 'יומנים',
  goodMorning: 'בוקר טוב', goodAfternoon: 'צהריים טובים', goodEvening: 'ערב טוב', goodNight: 'לילה טוב',
  homeLead: 'זה מצב היום שלך. לחץ על הכדור או על רווח כדי לדבר.',
  online: 'מקומי ופרטי', inboxZero: 'אין מיילים שלא נקראו', idle: 'מוכנה', listening: 'מקשיבה', thinking: 'חושבת', speaking: 'מדברת', executing: 'מבצעת',
  openTasks: 'משימות פתוחות', dueToday: 'להיום', unread: 'דואר שלא נקרא', doneToday: 'הושלמו היום',
  upcoming: 'תזכורות קרובות', noReminders: 'אין כלום בלו״ז. בקש ממני להזכיר לך כל דבר.',
  recent: 'פעילות אחרונה', noActivity: 'פעולות שאני מבצעת בשבילך יופיעו כאן.',
  inbox: 'תיבת דואר', viewAll: 'הצג הכל', askAnything: 'שאל את ARIA כל דבר…', send: 'שלח',
  newChat: 'שיחה חדשה', history: 'היסטוריה', noHistory: 'השיחות שלך יופיעו כאן.',
  stop: 'עצור', interrupt: 'הפסק', tapToTalk: 'לחץ לדבר', release: 'לחץ לסיום',
  suggestions: 'נסה לשאול',
  addTask: 'הוסף משימה', taskPlaceholder: 'מה צריך לעשות?', notes: 'הערות', due: 'מועד', priority: 'עדיפות',
  remindMe: 'הזכירי לי', all: 'הכל', today: 'היום', upcomingF: 'בקרוב', completed: 'הושלמו',
  low: 'נמוכה', normal: 'רגילה', high: 'גבוהה', noTasks: 'הכל נקי. אין משימות ברשימה.', delete: 'מחק',
  reminders: 'תזכורות', cancel: 'בטל', byVoice: 'הוסף בקול',
  searchMail: 'חיפוש בדואר (תחביר החיפוש של Gmail עובד)', unreadOnly: 'רק שלא נקראו', refresh: 'רענן',
  summarize: 'סכם', draftReply: 'נסח תשובה', compose: 'כתוב', to: 'אל', subject: 'נושא',
  saveDraft: 'שמור כטיוטה ב-Gmail', draftSaved: 'הטיוטה נשמרה ב-Gmail. שום דבר לא נשלח.', selectMail: 'בחר הודעה כדי לקרוא אותה.',
  mailNotSetup: 'חבר את Gmail כדי ש-ARIA תוכל לקרוא ולנסח מיילים.', mailSetupHow: 'הוסף GMAIL_ADDRESS וסיסמת אפליקציה של Gmail ‏(GMAIL_APP_PASSWORD) לקובץ ‎~/.openjarvis/cloud-keys.env והפעל מחדש את ARIA.',
  summary: 'סיכום', replyInstructions: 'איך לענות? (לא חובה)',
  voice: 'קול', language: 'שפה', interfaceLang: 'שפת ממשק', speechLang: 'שפת דיבור',
  auto: 'אוטומטי', speed: 'מהירות דיבור', englishVoice: 'קול באנגלית', hebrewVoice: 'קול בעברית',
  autoSpeak: 'הקראת תשובות', preview: 'השמע דוגמה', yourName: 'השם שלך',
  models: 'מודלים ומפתחות', integrations: 'חיבורים', personal: 'אישי', backendOffline: 'אין חיבור לשרת של ARIA',
};

const dicts: Record<UiLang, Record<I18nKey, string>> = { en, he };

export function useT() {
  const lang = useVoicePrefs((s) => s.uiLanguage);
  return (k: I18nKey) => dicts[lang][k] ?? en[k];
}

/** Keep <html dir/lang> in step with the interface language. */
export function useDirection() {
  const lang = useVoicePrefs((s) => s.uiLanguage);
  useEffect(() => {
    document.documentElement.dir = lang === 'he' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);
  return lang;
}
