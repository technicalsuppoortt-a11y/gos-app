import React from 'react'
import { PagePlaceholder } from '../../components/common/PagePlaceholder'
import { isDemoSessionActive } from '../../demo/mode'

const ContentHub = React.lazy(() => import('./ContentHub').then(m => ({ default: m.ContentHub })))

/** The section still runs on sample data, so real customers keep the "coming soon" page until the server is connected. */
export function ContentRoute() {
  return import.meta.env.DEV || isDemoSessionActive() ? <ContentHub /> : <PagePlaceholder title="Content management and scheduling" />
}
