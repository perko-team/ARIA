import { Routes, Route, Navigate } from 'react-router';
import { AriaShell } from './components/aria/AriaShell';
import { HomePage } from './pages/aria/HomePage';
import { AssistantPage } from './pages/aria/AssistantPage';
import { TasksPage } from './pages/aria/TasksPage';
import { EmailsPage } from './pages/aria/EmailsPage';
import { AriaSettingsPage } from './pages/aria/AriaSettingsPage';
import { Toaster } from './components/ui/sonner';

export default function App() {
  return (
    <>
      <Routes>
        <Route element={<AriaShell />}>
          <Route index element={<HomePage />} />
          <Route path="assistant" element={<AssistantPage />} />
          <Route path="tasks" element={<TasksPage />} />
          <Route path="emails" element={<EmailsPage />} />
          <Route path="settings" element={<AriaSettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      <Toaster position="bottom-right" />
    </>
  );
}
