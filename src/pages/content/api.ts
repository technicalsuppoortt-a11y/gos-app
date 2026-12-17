import { mockApi } from './mock'
import type { ContentApi } from './types'

/** The server side is not built yet. When it is, only this line changes; the screens use the `ContentApi` contract. */
export const contentApi: ContentApi = mockApi
