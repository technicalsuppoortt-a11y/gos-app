import { useSelector } from 'react-redux';
import { Navigate } from 'react-router-dom';
import type { RootState } from '../../store';
import { BusinessAssets } from './BusinessAssets';
import { useBAText } from './businessAssetsI18n';
import './admin-workspace.css';
import '../settings/settings-controls.css';

export function BusinessAssetsPage() {
  const tenantId = useSelector((state: RootState) => state.auth.tenant?.id);
  const userId = useSelector((state: RootState) => state.auth.user?.id);
  const role = useSelector((state: RootState) => state.auth.role);
  const impersonation = useSelector((state: RootState) => state.auth.impersonation);
  const { tr } = useBAText();

  // Strictly scoped to Admin & Agency users — invisible/irrelevant to raw Super Admin views
  if (role === 'SUPER_ADMIN' && !impersonation) {
    return <Navigate to="/super-admin" replace />;
  }

  const effectiveTenantId =
    tenantId || (role === 'ADMIN' ? userId || '' : '');

  return (
    <div className="adm-workspace workspace-customization-panel">
      {effectiveTenantId ? (
        <BusinessAssets key={effectiveTenantId} tenantId={effectiveTenantId} />
      ) : (
        <p role="status">
          {tr(
            'Select a workspace to manage its assets.',
            'اختر مساحة عمل لإدارة الملفات.',
            'Selecteer een werkruimte om middelen te beheren.',
            'Wählen Sie einen Arbeitsbereich zur Verwaltung der Assets.',
          )}
        </p>
      )}
    </div>
  );
}
