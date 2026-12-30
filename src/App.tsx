import { useEffect, useSyncExternalStore } from 'react';
import { FirebaseSession } from './backend/session';
import { useSessionReady } from './backend/sessionState';
import { normalizeReferralCode, trackReferralVisit } from './backend/affiliates';
import { isPreviewLoaderPath } from './branding/preloaderBrand';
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
  // The address of a signed agreement is its key, so no advertising company may see it. The call page belongs to an
  // account: it asks its visitors first, and then uses the account's own ids (AdsConsent).
  return ready && !/^\/(agreement|live|call)\//.test(location.pathname) ? <TrackingRuntime/> : null;
}

function isPublicLandingPath(pathname: string): boolean {
  return (
    pathname === '/' ||
    /^\/(?:upklick-official(?:\/|$)|affiliate\/apply|partners\/apply|ref\/|r\/|register(?:\/|$)|signup(?:\/|$))/i.test(pathname)
  );
}

function ReferralAttributionTracker() {
  const search = useSyncExternalStore(router.subscribe, () => router.state.location.search);
  useEffect(() => {
    const queryRef = normalizeReferralCode(new URLSearchParams(search).get('ref'));
    const pathname = router.state.location.pathname;
    if (queryRef && !/^\/(?:ref|r)\//i.test(pathname)) {
      void trackReferralVisit(queryRef, pathname);
    }
  }, [search]);
  return null;
}

function App() {
  const publicPage = useSyncExternalStore(router.subscribe, () =>
    isPublicLandingPath(router.state.location.pathname),
  );
  const isolatedPreview = useSyncExternalStore(router.subscribe, () =>
    isPreviewLoaderPath(router.state.location.pathname),
  );
  return (
    <Provider store={store}>
      <ThemeProvider publicPage={publicPage} isolatedPreview={isolatedPreview}>
        <ReferralAttributionTracker />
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
