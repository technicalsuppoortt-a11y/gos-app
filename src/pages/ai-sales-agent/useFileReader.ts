import { useEffect, useRef, useState } from 'react';
import { askDesk, type DeskSettings, type FolderItem } from './desk';
import { refusal } from './liveApi';

const READS = ['pdf', 'image', 'file', 'video'];
/** A film that is still not read after this long never will be. */
const FILM_MS = 15 * 60_000;
/** The files whose text the assistant can use, once somebody allowed them for it. */
export const filesOf = (desk: DeskSettings) => desk.items.filter(item => READS.includes(item.kind));
/** What is saved about a file. A file that was replaced since then starts again. */
export const knownOf = (desk: DeskSettings, item: FolderItem) => (desk.knowledge?.items ?? []).find(row => row.id === item.id && row.url === item.url && !(row.waiting && Date.now() - Date.parse(row.at) > FILM_MS));

/**
 * Reads the new files of the sales folder one after the other and puts their text aside until somebody has checked it. The assistant uses nothing of
 * it before that. Gives the id of the file that is being read now.
 */
export function useFileReader(desk: DeskSettings | null | undefined, active: boolean) {
  const [reading, setReading] = useState('');
  const [stopped, setStopped] = useState(false);
  const tried = useRef(new Set<string>());
  const next = active && !stopped && !reading && desk ? filesOf(desk).find(item => item.ai !== false && !knownOf(desk, item) && !tried.current.has(item.url)) : undefined;
  const id = next?.id ?? '', url = next?.url ?? '';
  useEffect(() => {
    if (!id) return;
    tried.current.add(url);
    setReading(id);
    askDesk('itemText', { act: 'read', item: id, keep: true })
      // A file that cannot be read says so itself. Without an answer from the AI, or at the end of the day's readings, the others wait too.
      .catch(failure => { if (!/^(file|film)-/.test(refusal(failure).reason)) setStopped(true); })
      .finally(() => setReading(''));
  }, [id, url]);
  return reading;
}
