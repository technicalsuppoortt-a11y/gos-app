import { lazy, Suspense, useEffect, useLayoutEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import LaunchBrandPage from '../pages/LaunchBrandPage';
import AppNotifications from '../components/AppNotifications';
import { useStore } from '../store/useStore';
import OpenFromAcademy from './OpenFromAcademy';
import { JOE_ACADEMY_ORIGIN } from './config';
import { retryImport } from '../lib/chunkRecovery';
const AdminSettingsHost = lazy(() => retryImport(() => import('./AdminSettingsHost')));

function ExternalRedirect({ to }: { to: string }) {
  useEffect(() => { window.location.replace(to); }, [to]);
  return null;
}

function ThemeClass() {
  const theme = useStore(state => state.theme);
  // Layout effect: flip the root class in the same frame as React's commit, with
  // transitions suspended so hundreds of surfaces don't animate their colors at once.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (root.classList.contains('dark') === dark && root.classList.contains('light') === !dark) return;
    root.classList.add('lb-theme-switching');
    root.classList.toggle('dark', dark);
    root.classList.toggle('light', !dark);
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => root.classList.remove('lb-theme-switching'));
    });
    const fallback = window.setTimeout(() => root.classList.remove('lb-theme-switching'), 400);
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
      window.clearTimeout(fallback);
      root.classList.remove('lb-theme-switching');
    };
  }, [theme]);
  return null;
}

/**
 * Only /launch-brand belongs to this app. Every other path that the original
 * page links to ("/" = Back to Dashboard, "/auth", "/admin") is Joe Academy's.
 */
export default function LaunchBrandHost() {
  const theme = useStore(state => state.theme);
  const language = useStore(state => state.language);
  return <BrowserRouter>
    <ThemeClass />
    <AppNotifications theme={theme} language={language} />
    <Routes>
      <Route path="/launch-brand/admin-settings" element={<Suspense fallback={null}><AdminSettingsHost /></Suspense>} />
      <Route path="/launch-brand/*" element={<LaunchBrandPage />} />
      <Route path="/launch-brand" element={<LaunchBrandPage />} />
      <Route path="/" element={<ExternalRedirect to={`${JOE_ACADEMY_ORIGIN}/dashboard`} />} />
      <Route path="*" element={<OpenFromAcademy />} />
    </Routes>
  </BrowserRouter>;
}
