import { isDemoSessionActive } from '../../demo/mode'
import { httpApi } from './http'
import { mockApi } from './mock'
import type { ContentApi } from './types'

/** The real API for customers; sample data for the demo account and local development without a server. */
const useSamples = () => isDemoSessionActive() || (import.meta.env.DEV && import.meta.env.VITE_CONTENT_SAMPLES === 'true')

export const contentApi = new Proxy({} as ContentApi, {
  get: (_, name: keyof ContentApi) => (useSamples() ? mockApi : httpApi)[name],
})
