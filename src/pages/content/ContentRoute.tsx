import React from 'react'

const ContentHub = React.lazy(() => import('./ContentHub').then(m => ({ default: m.ContentHub })))

/** Customers see their real accounts and posts; the demo account keeps its sample data (see api.ts). */
export function ContentRoute() {
  return <ContentHub />
}
