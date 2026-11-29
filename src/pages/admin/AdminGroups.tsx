import { NavLink } from 'react-router-dom';
import { translateText, useUILanguage } from '../../i18n/display';
import { preloadAdminRoute } from '../../router/adminPreload';

export const dashboardModules = ['funnels-websites', 'crm', 'booking', 'products', 'templates'];
const management = [['funnels', 'Funnels & Websites', 'الأقماع والمواقع'], ['crm', 'CRM & Leads Management', 'إدارة العملاء'], ['booking', 'Booking & Calendar', 'الحجوزات والتقويم'], ['products', 'Products & Payments', 'المنتجات والمدفوعات'], ['templates', 'Templates', 'القوالب'], ['automation-templates', 'Automation templates', 'قوالب الأتمتة']];
const settings = [['settings', 'General', 'عام'], ['integrations', 'Integrations & Webhooks', 'التكاملات وWebhooks'], ['ai-usage', 'AI Models & Usage', 'الذكاء الاصطناعي والاستخدام'], ['transactions', 'Transactions', 'المعاملات']];
export function AdminGroupNav({ group }: { group: 'management' | 'settings' }) {
  const ar = useUILanguage().startsWith('ar');
  return (
    <section className="adm-group">
      <h2>{group === 'management' ? (ar ? 'إدارة لوحة التحكم' : translateText('Dashboard Management')) : (ar ? 'الإعدادات' : translateText('Settings'))}</h2>
      <nav className="adm-group-nav" aria-label={translateText(group === 'management' ? 'Dashboard Management' : 'Settings')}>
        {(group === 'management' ? management : settings).map(([id, en, arabic]) => {
          const target = `/admin/${id}`;
          return (
            <NavLink
              key={id}
              to={target}
              onMouseEnter={() => { void preloadAdminRoute(target); }}
              onFocus={() => { void preloadAdminRoute(target); }}
              className={({ isActive }) => isActive ? 'active' : ''}
            >
              {ar ? arabic : translateText(en)}
            </NavLink>
          );
        })}
      </nav>
    </section>
  );
}
