import React from 'react'
import type { Account, AgentState, Post, PostDraft } from './types'

/** What every tab shares: one list of accounts and one list of posts. */
export type ContentState = {
  timeZone: string
  accounts: Account[]
  posts: Post[]
  agent: AgentState
  accountOf: (id: string) => Account | undefined
  reloadAccounts: () => void
  reloadPosts: () => void | Promise<void>
  upsertPost?: (post: Post) => void
  setAgent: (next: AgentState) => void
  openPost: (id: string) => void
  compose: (draft?: Partial<PostDraft>) => void
  askAgent: (prompt?: string) => void
  goTo: (tab: string) => void
}
export const ContentContext = React.createContext<ContentState | null>(null)
export function useContent() {
  const state = React.useContext(ContentContext)
  if (!state) throw new Error('useContent needs ContentHub around it')
  return state
}
