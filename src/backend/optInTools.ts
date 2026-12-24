import { isDemoAccount } from './demoContext';
import { isDemoSessionActive } from '../demo/mode';
import { usePlatformTools } from './platformTools';
import { optInTools } from './toolPolicy';

/** Opt-in tools that are switched off for the signed-in account. Menus and pickers leave them out. */
export function useHiddenTools(): string[] {
  const demo = isDemoAccount || isDemoSessionActive();
  const { tools } = usePlatformTools(!demo);
  return optInTools.filter(id => demo || !tools[id] || tools[id].enabled === false || tools[id].status === 'Disabled');
}
