import { motion } from 'framer-motion';
import { useWorkspaceMotion } from './WorkspaceMotion';
import { AssetAsyncButton } from './AssetAsyncButton';
import { useUILanguage, translateText, localizeNode } from '../i18n/display';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, File, LayoutGrid, Sparkles } from 'lucide-react';
import { Modal } from './settings/kit';
import { createPageAsset } from './page-templates';
import { CreateFunnelModal } from './CreateFunnelModal';
import { TemplateSelectionModal } from './TemplateSelectionModal';
import type { PageTemplate } from './page-templates';
import type { Asset, BuilderMode, Domain } from './asset-model';
import './pagefly-editor.css';

export function PageInitializationDialog({
  kind,
  domains,
  close,
  create,
}: {
  kind: BuilderMode | 'form';
  domains?: Domain[];
  close: () => void;
  create: (asset: Asset, openWorkspace?: boolean) => void | Promise<unknown>;
}) {
  useUILanguage();
  const { reveal, card } = useWorkspaceMotion();
  const navigate = useNavigate();
  const location = useLocation();
  const [choice, setChoice] = useState<'blank' | 'template'>('blank');
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [name, setName] = useState('');
  const base = location.pathname.startsWith('/dashboard') ? '/dashboard' : '';

  if (kind === 'funnel') {
    return <CreateFunnelModal domains={domains} close={close} onCreate={create} />;
  }

  const install = (template?: PageTemplate) => create(createPageAsset(kind, name, template));
  const modalCategory = kind === 'form' ? 'Forms' : 'Websites';

  return (
    <>
      <Modal title={translateText(kind === 'form' ? 'Create a new form' : 'Create a new website')} close={close}>
        <motion.div {...reveal} className="pf-initialization aw-start">
          <p>{translateText('Start fresh or choose a professionally designed template.')}</p>
          <label className="pf-page-name">
            {localizeNode(kind === 'form' ? 'Form name' : 'Website name')}
            <input
              maxLength={100}
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder={translateText(kind === 'form' ? 'Untitled form' : 'Untitled website')}
            />
          </label>
          <div className="pf-start-options" role="tablist" aria-label={translateText('Page starting point')}>
            <motion.button {...card}
              type="button"
              role="tab"
              aria-label={translateText(kind === 'form' ? 'Blank form' : 'Blank page')}
              aria-selected={choice === 'blank'}
              className={choice === 'blank' ? 'selected' : ''}
              onClick={() => setChoice('blank')}
            >
              <File size={24} />
              <b>{translateText(kind === 'form' ? 'Blank form' : 'Blank page')}</b>
              <span>{translateText('Build from a clean canvas.')}</span>
            </motion.button>
            <motion.button {...card}
              type="button"
              role="tab"
              aria-label={translateText('Template')}
              aria-selected={choice === 'template'}
              className={choice === 'template' ? 'selected' : ''}
              onClick={() => {
                setChoice('template');
                setTemplateModalOpen(true);
              }}
            >
              <LayoutGrid size={24} />
              <b>{translateText('Template')}</b>
              <span>{translateText('Start with a ready-to-edit design.')}</span>
            </motion.button>
            <motion.button {...card}
              type="button"
              role="tab"
              aria-selected={false}
              className="pf-ai-choice"
              onClick={() => {
                close();
                if (kind === 'form') {
                  window.dispatchEvent(new Event('gos:forms-create-ai'));
                } else {
                  navigate(`${base}/websites/ai`, { state: { initialName: name.trim() } });
                }
              }}
            >
              <Sparkles size={24} />
              <b>{translateText('Create with AI')}</b>
              <span>{translateText('Build a personalized layout from your business brief.')}</span>
            </motion.button>
          </div>
          <footer>
            <button type="button" className="aw-secondary" onClick={close}>
              {translateText('Cancel')}
            </button>
            {choice === 'blank' ? (
              <AssetAsyncButton className="aw-primary" busyText="Creating..." onClick={() => install()}>
                {translateText(kind === 'form' ? 'Create Blank Form' : 'Create blank page')}
                <ArrowRight size={14} />
              </AssetAsyncButton>
            ) : (
              <button
                type="button"
                className="aw-primary"
                onClick={() => setTemplateModalOpen(true)}
              >
                <LayoutGrid size={14} />
                {translateText('Browse Templates ')}
                <ArrowRight size={14} />
              </button>
            )}
          </footer>
        </motion.div>
      </Modal>

      {templateModalOpen && (
        <TemplateSelectionModal
          open
          category={modalCategory}
          onClose={() => setTemplateModalOpen(false)}
          onInstall={async tpl => {
            await install(tpl);
            setTemplateModalOpen(false);
          }}
        />
      )}
    </>
  );
}
