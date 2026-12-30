import type { ItemKind } from './desk';
import type { SetKey } from './templates';

/** The tabs, the kinds of business, what is in the Sales folder, and a few cards. Pictures from Microsoft's Fluent Emoji, see sales-icons/LICENSE.txt. */
export type IconName = 'calls' | 'pipeline' | 'results' | 'coaching' | 'folder' | 'agent' | 'settings' | 'test' | SetKey | ItemKind | 'answers' | 'alerts' | 'calendar' | 'text' | 'globe' | 'script' | SettingsIcon;
/** The parts of the settings. */
export type SettingsIcon = 'waiting' | 'team' | 'look' | 'visitors' | 'chat' | 'recording' | 'plan';
/** Each stays a small file of its own, so a page only loads the ones it shows. */
const PICTURES = import.meta.glob<string>('../../assets/sales-icons/*.webp', { eager: true, import: 'default', query: '?url&no-inline' });

const picture = (name: string) => PICTURES[`../../assets/sales-icons/${name}.webp`];

/** A 3D picture next to words that say the same, so screen readers skip it. */
export function Icon3D({ name, size }: { name: IconName; size: number }) {
  return <img className="sac-3d" src={picture(name) ?? picture('file')} width={size} height={size} alt="" draggable={false} decoding="async" />;
}
