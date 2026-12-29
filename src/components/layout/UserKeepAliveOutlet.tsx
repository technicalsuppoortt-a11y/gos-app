import React, { useCallback, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { UNSAFE_LocationContext, useLocation, useOutlet } from 'react-router-dom';
import { localizeNode, useUILanguage } from '../../i18n/display';
import { isDashboardHomeRoute } from '../../backend/workspaceResources';
import {
  KeepAliveSlotMetaContext,
  disposeActiveSlotStore,
  notifyActiveSlotListeners,
  setActiveSlotKey,
  useKeepAliveTabActive,
} from './keepAliveActivity';

export { useKeepAliveTabActive };

type LocationCtxValue = React.ContextType<typeof UNSAFE_LocationContext>;

interface SavedScrollEntry {
  el: HTMLElement;
  top: number;
  left: number;
}

interface TabScrollSnapshot {
  mainTop: number;
  inner: SavedScrollEntry[];
}

interface CachedTabSlot {
  key: string;
  host: HTMLDivElement;
  element: React.ReactNode;
  locationCtx: LocationCtxValue;
  routeSignature: string;
  lastActiveSeq: number;
}

interface WorkspaceTabPool {
  slots: Map<string, CachedTabSlot>;
  scrolls: Map<string, TabScrollSnapshot>;
  seq: number;
}

const MAX_KEPT_ALIVE_TABS = 8;
const workspacePools = new Map<string, WorkspaceTabPool>();

function getWorkspacePool(scopeKey: string): WorkspaceTabPool {
  let pool = workspacePools.get(scopeKey);
  if (!pool) {
    pool = {
      slots: new Map(),
      scrolls: new Map(),
      seq: 0,
    };
    workspacePools.set(scopeKey, pool);
  }
  return pool;
}

function disposeWorkspacePool(scopeKey: string) {
  const pool = workspacePools.get(scopeKey);
  if (!pool) return;
  for (const slot of pool.slots.values()) {
    slot.host.remove();
  }
  pool.slots.clear();
  pool.scrolls.clear();
  workspacePools.delete(scopeKey);
  disposeActiveSlotStore(scopeKey);
}

function resolveUserDashboardTabKey(pathname: string): string | null {
  if (isDashboardHomeRoute(pathname)) return 'home';
  const clean = pathname.replace(/\/$/, '') || '/dashboard';

  if (clean === '/dashboard/copilot') return 'copilot';
  if (/^\/(?:dashboard\/)?(?:funnels|websites|forms)$/.test(clean)) return 'assets-hub';
  if (clean === '/dashboard/inbox') return 'inbox';
  if (/^\/(?:dashboard\/)?crm(?:\/(?:pipeline|activities|tasks|overview|templates))?$/.test(clean)) {
    return 'crm';
  }
  if (/^\/(?:dashboard\/)?contacts$/.test(clean)) return 'contacts';
  if (clean === '/dashboard/automation') return 'automation';
  if (clean === '/dashboard/follow-up' || clean === '/dashboard/ai-followup') return 'follow-up';
  if (clean === '/dashboard/booking') return 'booking';
  if (clean === '/dashboard/products' || clean === '/dashboard/products-payments') {
    return 'products';
  }
  if (clean === '/dashboard/media-storage') return 'media-storage';
  if (clean === '/dashboard/finance') return 'finance';
  if (clean === '/dashboard/marketing') return 'marketing';
  if (clean === '/dashboard/ads') return 'ads';
  if (clean === '/dashboard/content') return 'content';
  if (clean === '/dashboard/analytics') return 'analytics';
  if (clean === '/dashboard/knowledge') return 'knowledge';
  if (clean === '/dashboard/integrations' || clean.startsWith('/dashboard/settings/')) {
    return 'settings';
  }
  if (clean === '/dashboard/support') return 'support';
  if (clean === '/dashboard/activity') return 'activity';

  return null;
}

function createSlotHost(slotKey: string): HTMLDivElement {
  const host = document.createElement('div');
  host.className = 'gos-keepalive-slot';
  host.dataset.keepaliveSlot = slotKey;
  host.style.display = 'contents';
  return host;
}

const SCROLL_CONTAINER_SELECTOR = [
  '.inbox-scroll',
  '.crm-contacts-table',
  '.crm-stage-cards',
  '.crm-scroll-content',
  '.an-dashboard-scroll',
  '.bk-table-container',
  '.pp-table-wrap',
  '.ms-grid-scroll',
  '.st-scroll',
  '[data-scroll-container]',
  '[data-keepalive-scroll]',
].join(',');

function captureScrollSnapshot(host: HTMLDivElement): TabScrollSnapshot {
  const mainEl = host.closest('.layout-main') as HTMLElement | null;
  const mainTop = mainEl ? mainEl.scrollTop : 0;
  const inner: SavedScrollEntry[] = [];
  const candidates = host.querySelectorAll<HTMLElement>(SCROLL_CONTAINER_SELECTOR);
  for (let i = 0; i < candidates.length; i++) {
    const el = candidates[i];
    if (el.scrollTop > 0 || el.scrollLeft > 0) {
      inner.push({ el, top: el.scrollTop, left: el.scrollLeft });
    }
  }
  return { mainTop, inner };
}

function restoreScrollSnapshot(host: HTMLDivElement, snap: TabScrollSnapshot | undefined) {
  const mainEl = host.closest('.layout-main') as HTMLElement | null;
  if (mainEl) {
    const targetTop = snap ? snap.mainTop : 0;
    if (typeof mainEl.scrollTo === 'function') {
      mainEl.scrollTo({ top: targetTop, behavior: 'instant' as ScrollBehavior });
    } else {
      mainEl.scrollTop = targetTop;
    }
  }
  if (!snap) return;
  for (const item of snap.inner) {
    if (item.el.isConnected) {
      item.el.scrollTop = item.top;
      item.el.scrollLeft = item.left;
    }
  }
}

const FrozenSlotContent = React.memo(function FrozenSlotContent({
  scopeKey,
  slotKey,
  locationCtx,
  children,
}: {
  scopeKey: string;
  slotKey: string;
  language: string;
  routeSignature: string;
  locationCtx: LocationCtxValue;
  children: React.ReactNode;
}) {
  const meta = React.useMemo(() => ({ scopeKey, slotKey }), [scopeKey, slotKey]);
  return (
    <KeepAliveSlotMetaContext.Provider value={meta}>
      <UNSAFE_LocationContext.Provider value={locationCtx}>
        {localizeNode(children)}
      </UNSAFE_LocationContext.Provider>
    </KeepAliveSlotMetaContext.Provider>
  );
});

const FrozenSlotBoundary = React.memo(
  function FrozenSlotBoundary({
    scopeKey,
    slotKey,
    language,
    routeSignature,
    locationCtx,
    children,
  }: {
    active: boolean;
    scopeKey: string;
    slotKey: string;
    language: string;
    routeSignature: string;
    locationCtx: LocationCtxValue;
    children: React.ReactNode;
  }) {
    return (
      <FrozenSlotContent
        scopeKey={scopeKey}
        slotKey={slotKey}
        language={language}
        routeSignature={routeSignature}
        locationCtx={locationCtx}
      >
        {children}
      </FrozenSlotContent>
    );
  },
  (prev, next) => {
    if (!next.active) return true;
    return (
      prev.scopeKey === next.scopeKey &&
      prev.slotKey === next.slotKey &&
      prev.language === next.language &&
      prev.routeSignature === next.routeSignature &&
      prev.locationCtx === next.locationCtx &&
      prev.children === next.children
    );
  }
);

function PortalStageMount({
  scopeKey,
  activeKey,
  activeHost,
}: {
  scopeKey: string;
  activeKey: string | null;
  activeHost: HTMLDivElement | null;
}) {
  const mountNodeRef = useRef<HTMLDivElement | null>(null);
  const prevActiveRef = useRef<{ key: string | null; host: HTMLDivElement | null }>({
    key: null,
    host: null,
  });

  const setMountRef = useCallback(
    (node: HTMLDivElement | null) => {
      mountNodeRef.current = node;
      if (node && activeHost && activeHost.parentNode !== node) {
        node.replaceChildren(activeHost);
      }
    },
    [activeHost]
  );

  useLayoutEffect(() => {
    const stage = mountNodeRef.current;
    if (!stage) return;
    const pool = getWorkspacePool(scopeKey);

    const prev = prevActiveRef.current;
    if (prev.key && prev.host && prev.host !== activeHost && prev.host.isConnected) {
      pool.scrolls.set(prev.key, captureScrollSnapshot(prev.host));
    }

    if (activeHost) {
      if (activeHost.parentNode !== stage) {
        stage.replaceChildren(activeHost);
      }
      if (activeKey) {
        restoreScrollSnapshot(activeHost, pool.scrolls.get(activeKey));
      }
    } else if (stage.childNodes.length > 0) {
      stage.replaceChildren();
    }

    prevActiveRef.current = { key: activeKey, host: activeHost };
  }, [activeHost, activeKey, scopeKey]);

  return (
    <div
      ref={setMountRef}
      style={{ display: activeHost ? 'contents' : 'none' }}
    />
  );
}

/**
 * Keeps visited User Dashboard primary tabs warm in memory per workspace session.
 * Inactive tabs have their DOM subtrees cleanly detached from `document` (preventing
 * any `:has()` CSS selector leakage or hidden focus traps) while preserving their
 * React component instances, loaded state, active sub-tabs, filters, and scroll positions.
 */
export function UserKeepAliveOutlet({
  scopeKey,
  isFullPage,
  homeElement,
}: {
  scopeKey: string;
  isFullPage: boolean;
  homeElement: React.ReactNode;
}) {
  const language = useUILanguage();
  const location = useLocation();
  const liveLocationCtx = useContext(UNSAFE_LocationContext);
  const outletElement = useOutlet();

  useEffect(() => {
    return () => {
      disposeWorkspacePool(scopeKey);
    };
  }, [scopeKey]);

  const pool = getWorkspacePool(scopeKey);
  const slotKey = resolveUserDashboardTabKey(location.pathname);
  setActiveSlotKey(scopeKey, slotKey);
  const routeSignature = `${location.pathname}${location.search}`;
  const currentElement = slotKey === 'home' ? homeElement : outletElement;

  // Notify detached tabs after the active tab's paint frame in a transition so background cleanup/catch-up never stalls a switch.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      React.startTransition(() => {
        notifyActiveSlotListeners(scopeKey);
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [scopeKey, slotKey]);

  if (slotKey !== null && typeof document !== 'undefined') {
    const existing = pool.slots.get(slotKey);
    const nextSeq = ++pool.seq;

    if (existing) {
      if (existing.routeSignature !== routeSignature) {
        existing.element = currentElement;
        existing.locationCtx = liveLocationCtx;
        existing.routeSignature = routeSignature;
      }
      existing.lastActiveSeq = nextSeq;
    } else {
      pool.slots.set(slotKey, {
        key: slotKey,
        host: createSlotHost(slotKey),
        element: currentElement,
        locationCtx: liveLocationCtx,
        routeSignature,
        lastActiveSeq: nextSeq,
      });

      if (pool.slots.size > MAX_KEPT_ALIVE_TABS) {
        let oldestKey: string | null = null;
        let oldestSeq = Infinity;
        for (const [k, slot] of pool.slots.entries()) {
          if (k !== slotKey && slot.lastActiveSeq < oldestSeq) {
            oldestSeq = slot.lastActiveSeq;
            oldestKey = k;
          }
        }
        if (oldestKey) {
          pool.slots.get(oldestKey)?.host.remove();
          pool.slots.delete(oldestKey);
          pool.scrolls.delete(oldestKey);
        }
      }
    }
  }

  const slotEntries = [...pool.slots.values()];
  const activeHost = slotKey ? pool.slots.get(slotKey)?.host ?? null : null;

  return (
    <>
      <div
        className={`layout-route-content${
          isFullPage ? ' layout-route-content-inbox' : ''
        }`}
      >
        <PortalStageMount
          scopeKey={scopeKey}
          activeKey={slotKey}
          activeHost={activeHost}
        />
        {slotKey === null ? localizeNode(currentElement) : null}
      </div>

      {slotEntries.map(slot =>
        createPortal(
          <FrozenSlotBoundary
            active={slot.key === slotKey}
            scopeKey={scopeKey}
            slotKey={slot.key}
            language={language}
            routeSignature={slot.routeSignature}
            locationCtx={slot.locationCtx}
          >
            {slot.element}
          </FrozenSlotBoundary>,
          slot.host,
          slot.key
        )
      )}
    </>
  );
}
