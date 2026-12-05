import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BuilderDocument } from './BuilderWorkspace';

// Saving/publishing changes status without creating another editable revision.
const signature = (value: BuilderDocument) => JSON.stringify({ ...value,
  funnel: { ...value.funnel, status: 'Draft' },
  pages: value.pages.map(page => ({ ...page, status: 'Draft' })) });

export function useBuilderHistory(value: BuilderDocument, restore: (value: BuilderDocument) => void, suspended = false) {
  const key = useMemo(() => signature(value), [value]);
  const [history, setHistory] = useState(() => ({ current: structuredClone(value), key, past: [] as BuilderDocument[], future: [] as BuilderDocument[] }));
  if (key !== history.key) {
    setHistory({ current: structuredClone(value), key, past: [...history.past.slice(-99), history.current], future: [] });
  }
  const move = useCallback((redo: boolean) => {
    const source = redo ? history.future : history.past;
    const next = source.at(-1);
    if (!next) return;
    setHistory({ current: structuredClone(next), key: signature(next),
      past: redo ? [...history.past, history.current] : history.past.slice(0, -1),
      future: redo ? history.future.slice(0, -1) : [...history.future, history.current] });
    restore(structuredClone(next));
  }, [history, restore]);
  useEffect(() => {
    if (suspended) return;
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return;
      // Text fields retain native editing history; canvas shortcuts use document history.
      if (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable="true"],[role="textbox"],[role="dialog"]')) return;
      const key = event.key.toLowerCase();
      if (key !== 'z' && !(key === 'y' && event.ctrlKey && !event.metaKey)) return;
      event.preventDefault();
      move(key === 'y' || event.shiftKey);
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [suspended, move]);
  return { undo: () => move(false), redo: () => move(true), canUndo: !!history.past.length, canRedo: !!history.future.length };
}
