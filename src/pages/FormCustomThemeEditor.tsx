import { useMemo, useState } from 'react';
import { Palette, RotateCcw, Sparkles } from 'lucide-react';
import { translateText, useUILanguage } from '../i18n/display';
import { hexLuminance, normalizeHexColor, readableOn } from './form-theme';

export type FormCustomColors = { background: string; cardBackground: string; text: string; accent: string };

type Key = keyof FormCustomColors;
const FIELDS: Array<{ key: Key; label: string }> = [
  { key: 'background', label: 'Page background' },
  { key: 'cardBackground', label: 'Form card' },
  { key: 'text', label: 'Text' },
  { key: 'accent', label: 'Button & accent' },
];

function contrast(a: string, b: string) {
  const la = hexLuminance(a), lb = hexLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (raw: string) => void }) {
  const valid = Boolean(normalizeHexColor(value));
  const id = `form-custom-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <label className="form-custom-color-row" htmlFor={id}>
      <span>{translateText(label)}</span>
      <span className="form-custom-color-inputs">
        <input
          type="color"
          aria-label={`${translateText(label)} – ${translateText('Color picker')}`}
          value={normalizeHexColor(value) || '#000000'}
          onChange={event => onChange(event.target.value)}
        />
        <input
          id={id}
          type="text"
          inputMode="text"
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          placeholder="#7c3aed"
          aria-invalid={!valid}
          aria-describedby={valid ? undefined : `${id}-error`}
          value={value}
          onChange={event => onChange(event.target.value.trim())}
          onBlur={() => { const next = normalizeHexColor(value); if (next) onChange(next); }}
        />
      </span>
      {!valid && <small id={`${id}-error`} role="alert">{translateText('Enter a valid hex color, e.g. #1a2b3c')}</small>}
    </label>
  );
}

/** Custom colour + hex input editor with live preview, shown under the preset themes. */
export function FormCustomThemeEditor({ initial, brandColors, onApply }: {
  initial: FormCustomColors;
  brandColors?: Partial<FormCustomColors>;
  onApply: (colors: FormCustomColors) => void;
}) {
  useUILanguage();
  const [draft, setDraft] = useState<FormCustomColors>(initial);
  const normalized = useMemo(() => ({
    background: normalizeHexColor(draft.background),
    cardBackground: normalizeHexColor(draft.cardBackground),
    text: normalizeHexColor(draft.text),
    accent: normalizeHexColor(draft.accent),
  }), [draft]);
  const allValid = Object.values(normalized).every(Boolean);
  const lowContrast = allValid && contrast(normalized.text, normalized.cardBackground) < 4.5;
  const set = (key: Key) => (raw: string) => setDraft(current => ({ ...current, [key]: raw.startsWith('#') || raw === '' ? raw : '#' + raw }));
  const previewText = normalized.text || '#0f172a';
  const previewAccent = normalized.accent || '#7c3aed';

  return (
    <section className="form-custom-theme" aria-labelledby="form-custom-theme-title">
      <div className="form-custom-theme-head">
        <div>
          <b id="form-custom-theme-title"><Palette size={14} style={{ display: 'inline', verticalAlign: '-2px', marginInlineEnd: 6 }} />{translateText('Custom colors')}</b>
          <small>{translateText('Use exact brand colors. Pick a color or type a hex value.')}</small>
        </div>
        {brandColors?.accent && (
          <button type="button" className="aw-secondary" style={{ padding: '6px 10px', fontSize: 12, whiteSpace: 'nowrap' }} onClick={() => setDraft(current => ({ ...current, ...Object.fromEntries(Object.entries(brandColors).filter(([, v]) => v)) }))}>
            <Sparkles size={13} /> {translateText('Use brand colors')}
          </button>
        )}
      </div>
      <div className="form-custom-theme-grid">
        <div className="form-custom-theme-fields">
          {FIELDS.map(field => <ColorRow key={field.key} label={field.label} value={draft[field.key]} onChange={set(field.key)} />)}
        </div>
        <div className="form-custom-theme-preview" style={{ background: normalized.background || '#ffffff' }} aria-label={translateText('Live preview')}>
          <div className="form-custom-theme-preview-card" style={{ background: normalized.cardBackground || '#ffffff', color: previewText }}>
            <b>{translateText('Form Card')}</b>
            <i />
            <i />
            <span style={{ background: previewAccent, color: readableOn(previewAccent) }}>{translateText('Submit')}</span>
          </div>
        </div>
      </div>
      {lowContrast && <p className="form-custom-theme-contrast" role="status">{translateText('Text and card colors have low contrast. Consider a darker or lighter text color.')}</p>}
      <div className="form-custom-theme-actions">
        <button type="button" className="aw-secondary" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setDraft(initial)}>
          <RotateCcw size={13} /> {translateText('Reset')}
        </button>
        <button type="button" className="aw-primary" style={{ padding: '6px 12px', fontSize: 12 }} disabled={!allValid} onClick={() => allValid && onApply(normalized)}>
          {translateText('Apply custom colors')}
        </button>
      </div>
    </section>
  );
}
