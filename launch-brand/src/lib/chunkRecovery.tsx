import { Component, type ErrorInfo, type ReactNode } from 'react';

let recoveryTimer: ReturnType<typeof setTimeout> | undefined;
function clearRecoveryTimer() {
  if (recoveryTimer !== undefined) {
    clearTimeout(recoveryTimer);
    recoveryTimer = undefined;
  }
}

export function isChunkError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return /ChunkLoadError|Loading chunk|dynamically imported module|Importing a module script failed|Unable to preload CSS|Expected a JavaScript|504|Outdated Optimize Dep/i.test(message);
}

export async function retryImport<T>(
  loader: () => Promise<T>,
  delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await loader();
      clearRecoveryTimer();
      return result;
    } catch (error) {
      if (attempt >= 2 || !isChunkError(error)) {
        if (isChunkError(error)) reloadForChunkError(error);
        throw error;
      }
      await delay(250 * (attempt + 1));
    }
  }
}

const RELOAD_KEY = 'launch-brand.chunk-reload.at';

export function reloadForChunkError(error: unknown): boolean {
  if (!isChunkError(error) || typeof window === 'undefined') return false;
  try {
    const storage = window.sessionStorage;
    const last = Number(storage.getItem(RELOAD_KEY));
    if (last && Date.now() - last < 8000) return false;
    storage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false;
  }
  try {
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

export function installLaunchBrandChunkRecovery(): () => void {
  if (typeof window === 'undefined') return () => {};
  const listener = (event: Event) => {
    const failure = event as Event & { payload?: unknown };
    if (!isChunkError(failure.payload)) return;
    event.preventDefault();
    clearRecoveryTimer();
    recoveryTimer = setTimeout(() => {
      recoveryTimer = undefined;
      reloadForChunkError(failure.payload);
    }, 1000);
  };
  window.addEventListener('vite:preloadError', listener);
  return () => {
    window.removeEventListener('vite:preloadError', listener);
    clearRecoveryTimer();
  };
}

type BoundaryProps = {
  children: ReactNode;
  language?: string | undefined;
};

type BoundaryState = {
  error: Error | null;
};

export class LaunchBrandErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    if (reloadForChunkError(error)) return;
    console.error('[Launch Brand] Render error caught by boundary:', error, info.componentStack);
  }

  override render() {
    if (!this.state.error) return this.props.children;
    const docLang = typeof document !== 'undefined' ? document.documentElement.lang : '';
    const lang = (this.props.language || docLang || 'en').toLowerCase();
    const isAr = lang.startsWith('ar');
    const isNl = lang.startsWith('nl');
    const isDe = lang.startsWith('de');
    const title = isAr
      ? 'تعذّر عرض هذه الصفحة مؤقتًا'
      : isNl
        ? 'Deze weergave kon tijdelijk niet worden geladen'
        : isDe
          ? 'Diese Ansicht konnte vorübergehend nicht geladen werden'
          : 'Could not display this workspace view';
    const body = isAr
      ? 'اختياراتك محفوظة بأمان. أعد تحميل الصفحة للمتابعة بأحدث إصدار.'
      : isNl
        ? 'Je wijzigingen zijn veilig opgeslagen. Herlaad de pagina om verder te gaan.'
        : isDe
          ? 'Deine Änderungen sind sicher gespeichert. Lade die Seite neu, um fortzufahren.'
          : 'Your saved progress is safe. Reload the workspace to continue with the latest version.';
    const actionLabel = isAr
      ? 'إعادة تحميل مساحة العمل'
      : isNl
        ? 'Werkruimte herladen'
        : isDe
          ? 'Arbeitsbereich neu laden'
          : 'Reload workspace';

    return (
      <div className="launch-brand-load-error" role="alert" dir={isAr ? 'rtl' : 'ltr'}>
        <h1>{title}</h1>
        <p>{body}</p>
        <button
          type="button"
          onClick={() => {
            this.setState({ error: null });
            window.location.reload();
          }}
        >
          {actionLabel}
        </button>
      </div>
    );
  }
}
