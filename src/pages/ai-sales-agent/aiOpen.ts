import { createContext, useContext } from 'react';

/** Whether the platform and the account's admin opened the AI for this account. Without it the page has no assistant and offers nothing that the AI would write. The server refuses it as well. */
export const AiOpen = createContext(false);
export const useAiOpen = () => useContext(AiOpen);
