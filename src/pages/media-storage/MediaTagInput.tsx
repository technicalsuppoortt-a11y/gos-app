import React, { useEffect, useRef, useState } from 'react';
import { Check, Pencil, Plus, Tag, X } from 'lucide-react';
import { useMediaText } from './mediaStorageI18n';

export interface MediaTagInputProps {
  tags: string[];
  onChange: (nextTags: string[]) => void;
  disabled?: boolean;
  maxTags?: number;
}

export const MediaTagInput: React.FC<MediaTagInputProps> = ({
  tags,
  onChange,
  disabled = false,
  maxTags = 15,
}) => {
  const { locale, tr } = useMediaText();
  const [draft, setDraft] = useState('');
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const editInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingIdx !== null) {
      editInputRef.current?.focus();
      editInputRef.current?.select();
    }
  }, [editingIdx]);

  const suggestedTags =
    locale === 'ar'
      ? ['واجهة', 'منتج', 'عرض', 'بانر', 'دليل', 'فيديو']
      : locale === 'nl'
        ? ['hero', 'product', 'promo', 'banner', 'gids', 'video']
        : locale === 'de'
          ? ['hero', 'produkt', 'aktion', 'banner', 'leitfaden', 'video']
          : ['hero', 'product', 'promo', 'banner', 'guide', 'video'];

  const commitRawTags = (raw: string) => {
    const pieces = raw
      .split(/[,،\n]+/)
      .map(piece => piece.replace(/^#+/, '').trim())
      .filter(Boolean);
    if (!pieces.length) return;

    const existingLower = new Set(tags.map(t => t.toLowerCase()));
    const next = [...tags];
    for (const piece of pieces) {
      if (next.length >= maxTags) break;
      const clean = piece.slice(0, 36);
      const lower = clean.toLowerCase();
      if (!existingLower.has(lower)) {
        existingLower.add(lower);
        next.push(clean);
      }
    }
    if (next.length !== tags.length) {
      onChange(next);
    }
    setDraft('');
  };

  const startEditingTag = (idx: number) => {
    if (disabled || idx < 0 || idx >= tags.length) return;
    setEditingIdx(idx);
    setEditingValue(tags[idx]);
  };

  const commitEditedTag = (idx: number) => {
    if (editingIdx !== idx) return;
    const cleaned = editingValue.replace(/^#+/, '').replace(/[,،]+/g, ' ').trim().slice(0, 36);
    setEditingIdx(null);
    setEditingValue('');

    if (!cleaned) {
      // Empty edit removes the tag cleanly
      onChange(tags.filter((_, i) => i !== idx));
      return;
    }

    const duplicateIdx = tags.findIndex(
      (existing, i) => i !== idx && existing.toLowerCase() === cleaned.toLowerCase(),
    );
    if (duplicateIdx !== -1) {
      // Deduplicate if renamed to an existing tag
      onChange(tags.filter((_, i) => i !== idx));
      return;
    }

    if (tags[idx] !== cleaned) {
      const next = [...tags];
      next[idx] = cleaned;
      onChange(next);
    }
  };

  const cancelEditingTag = () => {
    setEditingIdx(null);
    setEditingValue('');
  };

  const removeTagAt = (idx: number) => {
    if (disabled) return;
    if (editingIdx === idx) {
      setEditingIdx(null);
      setEditingValue('');
    } else if (editingIdx !== null && editingIdx > idx) {
      setEditingIdx(editingIdx - 1);
    }
    onChange(tags.filter((_, i) => i !== idx));
  };

  const availableSuggestions = suggestedTags.filter(
    s => !tags.some(existing => existing.toLowerCase() === s.toLowerCase()),
  );

  return (
    <div className="ms-tag-editor">
      <div
        className={`ms-tag-input-box${disabled ? ' is-disabled' : ''}`}
        onClick={() => {
          if (!disabled && editingIdx === null) inputRef.current?.focus();
        }}
      >
        {tags.map((tag, idx) =>
          editingIdx === idx ? (
            <span
              key={`editing-${idx}`}
              className="ms-tag-pill is-editing"
              onClick={e => e.stopPropagation()}
            >
              <span className="ms-tag-pill-hash">#</span>
              <input
                ref={editInputRef}
                type="text"
                className="ms-tag-edit-input"
                value={editingValue}
                disabled={disabled}
                maxLength={36}
                size={Math.max(4, Math.min(20, editingValue.length + 2))}
                onChange={e => setEditingValue(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' || e.key === ',' || e.key === '،') {
                    e.preventDefault();
                    e.stopPropagation();
                    commitEditedTag(idx);
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    cancelEditingTag();
                  }
                }}
                onBlur={() => commitEditedTag(idx)}
                aria-label={tr('Edit tag', 'تعديل الوسم', 'Tag bewerken', 'Tag bearbeiten')}
              />
              <button
                type="button"
                className="ms-tag-pill-action is-confirm"
                onMouseDown={e => e.preventDefault()}
                onClick={e => {
                  e.stopPropagation();
                  commitEditedTag(idx);
                }}
                title={tr('Save tag', 'حفظ الوسم', 'Tag opslaan', 'Tag speichern')}
                aria-label={tr('Save tag', 'حفظ الوسم')}
              >
                <Check size={11} strokeWidth={2.6} />
              </button>
              <button
                type="button"
                className="ms-tag-pill-remove"
                onMouseDown={e => e.preventDefault()}
                onClick={e => {
                  e.stopPropagation();
                  cancelEditingTag();
                }}
                title={tr('Cancel edit', 'إلغاء التعديل', 'Annuleren', 'Abbrechen')}
                aria-label={tr('Cancel edit', 'إلغاء التعديل')}
              >
                <X size={11} strokeWidth={2.5} />
              </button>
            </span>
          ) : (
            <span key={`${tag}-${idx}`} className="ms-tag-pill">
              <span className="ms-tag-pill-hash">#</span>
              <button
                type="button"
                className="ms-tag-pill-label-btn"
                disabled={disabled}
                onClick={e => {
                  e.stopPropagation();
                  startEditingTag(idx);
                }}
                title={tr(
                  'Click to edit tag',
                  'انقر لتعديل الوسم',
                  'Klik om tag te bewerken',
                  'Zum Bearbeiten klicken',
                )}
              >
                <span className="ms-tag-pill-text">{tag}</span>
              </button>
              <button
                type="button"
                className="ms-tag-pill-action"
                disabled={disabled}
                onClick={e => {
                  e.stopPropagation();
                  startEditingTag(idx);
                }}
                aria-label={`${tr('Edit tag', 'تعديل الوسم', 'Tag bewerken', 'Tag bearbeiten')} ${tag}`}
                title={tr('Edit tag', 'تعديل الوسم', 'Tag bewerken', 'Tag bearbeiten')}
              >
                <Pencil size={10} strokeWidth={2.3} />
              </button>
              <button
                type="button"
                className="ms-tag-pill-remove"
                disabled={disabled}
                onClick={e => {
                  e.stopPropagation();
                  removeTagAt(idx);
                }}
                aria-label={`${tr('Remove tag', 'حذف الوسم', 'Tag verwijderen', 'Tag entfernen')} ${tag}`}
                title={tr('Remove tag', 'حذف الوسم', 'Tag verwijderen', 'Tag entfernen')}
              >
                <X size={11} strokeWidth={2.5} />
              </button>
            </span>
          ),
        )}

        <div className="ms-tag-inline-entry">
          <input
            ref={inputRef}
            type="text"
            className="ms-tag-bare-input"
            disabled={disabled || tags.length >= maxTags}
            value={draft}
            onChange={e => {
              const val = e.target.value;
              if (/[,،]/.test(val)) {
                commitRawTags(val);
              } else {
                setDraft(val);
              }
            }}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ',' || e.key === '،') {
                if (draft.trim()) {
                  e.preventDefault();
                  commitRawTags(draft);
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                }
              } else if (e.key === 'Backspace' && !draft && tags.length > 0 && editingIdx === null) {
                e.preventDefault();
                removeTagAt(tags.length - 1);
              }
            }}
            onPaste={e => {
              const pasted = e.clipboardData?.getData('text') || '';
              if (/[,،\n]/.test(pasted)) {
                e.preventDefault();
                commitRawTags(pasted);
              }
            }}
            onBlur={() => {
              if (draft.trim()) commitRawTags(draft);
            }}
            placeholder={
              tags.length === 0
                ? tr(
                    'Type a tag & press Enter…',
                    'اكتب وسماً واضغط Enter…',
                    'Typ een tag & druk op Enter…',
                    'Tag eingeben & Enter drücken…',
                  )
                : tr('Add tag…', 'أضف وسماً…', 'Tag toevoegen…', 'Tag hinzufügen…')
            }
          />
          {draft.trim() && (
            <button
              type="button"
              className="ms-tag-add-inline-btn"
              disabled={disabled}
              onMouseDown={e => e.preventDefault()}
              onClick={e => {
                e.stopPropagation();
                commitRawTags(draft);
              }}
              title={tr('Add tag', 'إضافة الوسم', 'Tag toevoegen', 'Tag hinzufügen')}
              aria-label={tr('Add tag', 'إضافة الوسم')}
            >
              <Plus size={12} strokeWidth={2.5} />
            </button>
          )}
        </div>
      </div>

      {availableSuggestions.length > 0 && tags.length < maxTags && (
        <div className="ms-tag-suggestions">
          <span className="ms-tag-suggestions-label">
            <Tag size={10.5} />
            <span>{tr('Quick tags:', 'مقترحة:', 'Snel:', 'Vorschläge:')}</span>
          </span>
          {availableSuggestions.slice(0, 5).map(suggestion => (
            <button
              key={suggestion}
              type="button"
              disabled={disabled}
              className="ms-tag-suggest-btn"
              onClick={() => commitRawTags(suggestion)}
            >
              <Plus size={10} />
              <span>{suggestion}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
