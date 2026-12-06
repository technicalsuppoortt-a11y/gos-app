import { NavLink, useLocation, useSearchParams } from 'react-router-dom';
import { translateText, useUILanguage } from '../../i18n/display';
import { preloadAdminRoute } from '../../router/adminPreload';
import './admin-settings.css';

export const dashboardModules = ['funnels-websites', 'crm', 'booking', 'products', 'templates'];
const management = [['funnels', 'Funnels & Websites', 'الأقماع والمواقع'], ['crm', 'CRM & Leads Management', 'إدارة العملاء'], ['booking', 'Booking & Calendar', 'الحجوزات والتقويم'], ['products', 'Products & Payments', 'المنتجات والمدفوعات'], ['templates', 'Templates', 'القوالب'], ['automation-templates', 'Automation templates', 'قوالب الأتمتة']];
const legacySettings = [['settings', 'General', 'عام'], ['integrations', 'Integrations & Webhooks', 'التكاملات وWebhooks'], ['ai-usage', 'AI Models & Usage', 'الذكاء الاصطناعي والاستخدام'], ['transactions', 'Transactions', 'المعاملات']];
export function AdminGroupNav({ group }: { group: 'management' | 'settings' }) {
  const location = useLocation();
  const [params] = useSearchParams();
  const ar = useUILanguage().startsWith('ar');
  return (
    <section className={`adm-group${group === 'settings' && location.pathname === '/admin/settings' ? ' adm-settings-group' : ''}`}>
      <h2>{group === 'management' ? (ar ? 'مركز الإدارة' : translateText('Admin Center')) : (ar ? 'الإعدادات' : translateText('Settings'))}</h2>
      <nav className="adm-group-nav" aria-label={translateText(group === 'management' ? 'Admin Center' : 'Settings')}>
        {(group === 'management' ? management : location.pathname === '/admin/settings' ? [['settings?view=workspace', 'Workspace', 'مساحة العمل'], ['settings?view=security', 'Security', 'الأمان'], ['settings?view=integrations', 'Email & Integrations', 'البريد والتكاملات'], ['settings?view=domains', 'Domains', 'النطاقات'], ['settings?view=transactions', 'Transactions', 'المعاملات'], ['settings?view=events', 'Event Logs', 'سجل الأحداث']] : legacySettings).map(([id, en, arabic]) => {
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
              {ar ? arabic : translateText(en)}
            </NavLink>
          );
        })}
      </nav>
    </section>
  );
}
