import { useEffect, useSyncExternalStore } from 'react';
import { FirebaseSession } from './backend/session';
import { useSessionReady } from './backend/sessionState';
import { normalizeReferralCode, trackReferralVisit } from './backend/affiliates';
import { CustomDomainInterceptor } from './components/common/CustomDomainInterceptor';
import { translateText, useUILanguage } from './i18n/display';
import { RouterProvider } from 'react-router-dom';
import { Provider, useSelector } from 'react-redux';
import { store, type RootState } from './store';
import { ThemeProvider } from './context/ThemeProvider';
import { router } from './router';
import { Toaster } from 'sonner';
import './i18n/i18n';
import { TrackingRuntime, setTrackingRouteSubscription } from './backend/marketingTracking';
setTrackingRouteSubscription(fn => router.subscribe(fn));

function ReadyTracking() {
  const ready = useSessionReady();
  return ready ? <TrackingRuntime/> : null;
}

function ReferralAttributionListener({ pathname, search }: { pathname: string; search: string }) {
  useEffect(() => {
    const queryRef = normalizeReferralCode(new URLSearchParams(search).get('ref'));
    if (queryRef && !/^\/(?:ref|r)\//i.test(pathname)) {
      void trackReferralVisit(queryRef, pathname);
    }
  }, [pathname, search]);
  return null;
}

function App() {
  const pathname = useSyncExternalStore(router.subscribe, () => router.state.location.pathname);
  const search = useSyncExternalStore(router.subscribe, () => router.state.location.search);
  const publicPage =
    pathname === '/' ||
    /^\/(?:affiliate\/apply|partners\/apply|ref\/|r\/|signup(?:\/|$))/i.test(pathname);
  return (
    <Provider store={store}>
      <ThemeProvider publicPage={publicPage} routePathname={pathname}>
        <ReferralAttributionListener pathname={pathname} search={search} />
        <CustomDomainInterceptor>
          <FirebaseSession><ReadyTracking/><RouterProvider router={router} /></FirebaseSession>
        </CustomDomainInterceptor>
        <AppToaster/>
      </ThemeProvider>
    </Provider>
  );
}

function AppToaster() {
  const language = useUILanguage();
  const theme = useSelector((state: RootState) => state.ui.theme);
  return (
    <Toaster
      position={language === 'ar' ? 'bottom-left' : 'bottom-right'}
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      richColors
      closeButton
      containerAriaLabel={translateText('Notifications')}
      theme={theme}
      toastOptions={{
        duration: 3500,
        closeButtonAriaLabel: translateText('Close toast'),
        style: { padding: '16px 20px', fontSize: '14px', borderRadius: '12px' },
      }}
    />
  );
}

export default App;
