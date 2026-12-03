import { createPortal } from 'react-dom';
import { useAppSelector } from '../../store/hooks';
import { AppHeader } from './AppHeader';

export function WorkspaceHeader({ target, onOpenNavigation }: {
  target?: HTMLElement | null;
  onOpenNavigation?: () => void;
}) {
  const language = useAppSelector(state => state.brand.language);
  const theme = useAppSelector(state => state.brand.theme);
  const header = <AppHeader onOpenNavigation={onOpenNavigation} />;
  return target ? createPortal(
    <div className={`brand-engine-module launch-brand-toolbar ${theme}`} dir={language === 'ar' ? 'rtl' : 'ltr'}>
      {header}
    </div>,
    target,
  ) : header;
}
