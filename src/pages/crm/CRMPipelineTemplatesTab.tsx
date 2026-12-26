import { useEffect, useState } from 'react';
import { Plus, Workflow } from 'lucide-react';
import { useTemplatePurchase } from '../admin/TemplateCheckout';
import { TemplatePriceBadge } from '../admin/TemplatePriceControls';
import { usePipelineTemplateCatalog } from '../../backend/nativeTemplateCatalog';
import { colors, templateStages } from './model';
import { TemplateDialog } from './TemplateDialog';
import { loadCustomTemplates } from './templateStorage';
import { installGosPreset } from '../../backend/gosCRM';
import { savePipeline } from '../../store/slices/crmSlice';
import { localizeNode, translateText, useUILanguage } from '../../i18n/display';

export interface CRMPipelineTemplatesTabProps {
  pipelinesCount: number;
  base: string;
  navigate: (to: string) => void;
  notify: (message: string) => void;
  runAction: <T>(fn: () => Promise<T>) => Promise<T | undefined>;
  dispatchAction: (action: ReturnType<typeof savePipeline>) => Promise<{ id?: string } | false | undefined | unknown>;
  dialogOpen: boolean;
  onOpenCreate: () => void;
  onCloseDialog: () => void;
}

export function CRMPipelineTemplatesTab({
  pipelinesCount,
  base,
  navigate,
  notify,
  runAction,
  dispatchAction,
  dialogOpen,
  onOpenCreate,
  onCloseDialog,
}: CRMPipelineTemplatesTabProps) {
  useUILanguage();
  const templatePurchase = useTemplatePurchase();
  const [customTemplates, setCustomTemplates] = useState(loadCustomTemplates);
  const [presetPage, setPresetPage] = useState(1);
  const systemPresets = usePipelineTemplateCatalog();
  const presetList: (typeof customTemplates[number] & {
    templatePurchase?: import('../../backend/templatePricing').PurchasableTemplate;
  })[] = [...systemPresets, ...customTemplates];
  const [compactPresets, setCompactPresets] = useState(
    () => window.innerWidth < 1100 || window.innerHeight < 700,
  );

  useEffect(() => {
    const resize = () =>
      setCompactPresets(window.innerWidth < 1100 || window.innerHeight < 700);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  const presetSize = compactPresets ? 2 : 6;
  const presetPages = Math.max(1, Math.ceil(presetList.length / presetSize));
  const currentPresetPage = Math.min(presetPage, presetPages);

  return (
    <>
      {templatePurchase.checkout}
      <div className="crm-presets-viewport">
        <div className="crm-section-heading">
          <div>
            <h2>{translateText('A pipeline for every kind of business')}</h2>
            <p>{translateText('Choose a preset or create a template with your own stages.')}</p>
          </div>
          <button className="crm2-btn-primary" onClick={onOpenCreate}>
            <Plus size={14} />
            {translateText('New template')}
          </button>
        </div>
        <div className="crm-presets">
          {localizeNode(
            presetList
              .slice((currentPresetPage - 1) * presetSize, currentPresetPage * presetSize)
              .map((template, index) => (
                <article key={template.name}>
                  <span
                    className="crm-preset-icon"
                    style={{
                      color: colors[index % colors.length],
                      background: colors[index % colors.length] + '15',
                    }}
                  >
                    <Workflow size={18} />
                  </span>
                  <h3>{template.name}</h3>
                  <p>{localizeNode(template.description)}</p>
                  <TemplatePriceBadge value={template.templatePurchase} />
                  <div className="crm-preset-stages">
                    {localizeNode(template.stages.map((s, i) => <span key={i}>{localizeNode(s)}</span>))}
                  </div>
                  <button
                    className="crm2-btn-primary"
                    onClick={async () => {
                      const installPreset = async () => {
                        const id = crypto.randomUUID();
                        const presetIndex = -1; // Catalog configurations always use their current saved stages.
                        const saved =
                          presetIndex >= 0
                            ? await runAction(() =>
                                installGosPreset(
                                  [
                                    'new-lead',
                                    'service-business',
                                    'consultation-booking',
                                    'sales-high-ticket',
                                    'follow-up',
                                  ][presetIndex],
                                ),
                              )
                            : await dispatchAction(
                                savePipeline({
                                  id,
                                  name: template.name,
                                  stages: templateStages(template.stages),
                                }),
                              );
                        if (!saved || typeof saved !== 'object' || !('id' in saved) || typeof saved.id !== 'string') return false;
                        navigate(base + '/pipeline?pipeline=' + saved.id);
                        notify(template.name + ' installed. Add contacts or customize its stages.');
                      };
                      if (template.templatePurchase) {
                        await templatePurchase.choose(template.templatePurchase, installPreset);
                      } else {
                        await installPreset();
                      }
                    }}
                  >
                    <Plus size={13} />
                    {translateText('Use this pipeline')}
                  </button>
                </article>
              )),
          )}
        </div>
        <footer className="crm-pagination">
          <span>
            {localizeNode(presetList.length)}
            {translateText(' templates · ')}
            {localizeNode(pipelinesCount)}
            {translateText(' saved pipelines')}
          </span>
          <div>
            <button
              className="crm2-btn-secondary"
              disabled={currentPresetPage === 1}
              onClick={() => setPresetPage(currentPresetPage - 1)}
            >
              {translateText('Previous')}
            </button>
            <span>
              {translateText('Page ')}
              {localizeNode(currentPresetPage)}
              {translateText(' of ')}
              {localizeNode(presetPages)}
            </span>
            <button
              className="crm2-btn-secondary"
              disabled={currentPresetPage === presetPages}
              onClick={() => setPresetPage(currentPresetPage + 1)}
            >
              {translateText('Next')}
            </button>
          </div>
        </footer>
      </div>
      {localizeNode(
        dialogOpen && (
          <TemplateDialog
            existingNames={presetList.map(t => t.name)}
            close={onCloseDialog}
            created={template => {
              setCustomTemplates(prev => [...prev, template]);
              setPresetPage(Math.ceil((presetList.length + 1) / presetSize));
              onCloseDialog();
              notify('Custom template saved.');
            }}
          />
        ),
      )}
    </>
  );
}
