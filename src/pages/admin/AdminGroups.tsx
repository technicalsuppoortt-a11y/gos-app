import { NavLink, useLocation, useSearchParams } from 'react-router-dom';
import { translateText, useUILanguage } from '../../i18n/display';
import { preloadAdminRoute } from '../../router/adminPreload';
import { useCurrentAdminAccess } from '../onboarding/adminPermissionsAndLinks';
import { hubCopy } from './hub-copy';
import './admin-settings.css';

export const dashboardModules = ['funnels-websites', 'crm', 'booking', 'products', 'templates'];
const management = [['funnels', 'Websites & Funnels', 'المواقع والفانل'], ['crm', 'CRM & Leads Management', 'إدارة العملاء'], ['booking', 'Booking & Calendar', 'الحجوزات والتقويم'], ['products', 'Products & Payments', 'المنتجات والمدفوعات']];
const legacySettings = [['settings', 'General', 'عام'], ['integrations', 'Integrations & Webhooks', 'التكاملات وWebhooks'], ['ai-usage', 'AI Models & Usage', 'الذكاء الاصطناعي والاستخدام'], ['transactions', 'Transactions', 'المعاملات']];

export function AdminGroupNav({ group }: { group: 'management' | 'settings' }) {
  const location = useLocation();
  const [params] = useSearchParams();
  const language = useUILanguage(), ar = language.startsWith('ar');
  const templateSection = /\/admin\/(templates|automation-templates)/.test(location.pathname);
  const { canAccessAdmin } = useCurrentAdminAccess();

  const rawItems =
    group === 'management'
      ? templateSection ? [] : management
      : location.pathname === '/admin/settings'
        ? [
            ['settings?view=workspace', 'Workspace', 'مساحة العمل'],
            ['settings?view=security', 'Security', 'الأمان'],
            ['settings?view=integrations', 'Email & Integrations', 'البريد والتكاملات'],
            ['settings?view=domains', 'Domains', 'النطاقات'],
            ['settings?view=transactions', 'Transactions', 'المعاملات'],
            ['settings?view=events', 'Event Logs', 'سجل الأحداث'],
          ]
        : legacySettings;

  const visibleItems =
    group === 'settings' && location.pathname === '/admin/settings'
      ? rawItems.filter(([id]) => {
          const view = id.split('=')[1] || 'workspace';
          return canAccessAdmin(`admin-settings:${view}`);
        })
      : rawItems;

  return (
    <section className={`adm-group${group === 'settings' && location.pathname === '/admin/settings' ? ' adm-settings-group' : ''}`}>
      <h2>{group === 'management' ? (ar ? 'مركز الإدارة' : translateText('Admin Center')) : (ar ? 'الإعدادات' : translateText('Settings'))}</h2>
      {group === 'management' && (
        <nav
          className="adm-group-nav hub-primary-nav adm-hub-segmented"
          aria-label={translateText('Admin Center')}
        >
          <NavLink
            to="/admin/funnels"
            aria-current={!templateSection ? 'page' : false}
            className={!templateSection ? 'active' : ''}
          >
            {hubCopy(language, 'activities')}
          </NavLink>
          <NavLink
            to="/admin/templates"
            aria-current={templateSection ? 'page' : false}
            className={templateSection ? 'active' : ''}
          >
            {hubCopy(language, 'templates')}
          </NavLink>
        </nav>
      )}
      {visibleItems.length > 0 && <nav className={`adm-group-nav${group === 'management' ? ' adm-hub-subnav' : ''}`} aria-label={translateText(group === 'management' ? 'Admin Center' : 'Settings')}>
        {visibleItems.map(([id, en, arabic]) => {
          const target = `/admin/${id}`;
          return (
            <NavLink
              key={id}
              to={target}
              aria-current={id.includes('?view=') ? ((params.get('view') || 'workspace') === id.split('=')[1] ? 'page' : false) : undefined}
              onMouseEnter={() => { void preloadAdminRoute(target); }}
              onFocus={() => { void preloadAdminRoute(target); }}
              className={({ isActive }) => (id.includes('?view=') ? (params.get('view') || 'workspace') === id.split('=')[1] : isActive) ? 'active' : ''}
            >
              {id === 'funnels' ? hubCopy(language, 'websites') : ar ? arabic : translateText(en)}
            </NavLink>
          );
        })}
      </nav>}
    </section>
  );
}
