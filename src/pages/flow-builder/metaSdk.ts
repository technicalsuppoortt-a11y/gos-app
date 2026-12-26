export type MetaConfig = { app_id: string | null; graph_version: string; login_config_id: string | null; whatsapp_config_id: string | null; ready: boolean; channels: Record<'messenger' | 'instagram' | 'whatsapp', boolean>; instagram_page?: boolean; webhook_url: string; verify_token: string | null }

/**
 * Runs Meta's connect window, which lives on our API's domain so white-label domains need no
 * setup in Meta. Pass the window opened during the click, or browsers block it. Resolves with a
 * one-time claim. Tokens never reach the browser.
 */
export function metaConnectWindow(popup: Window, url: string): Promise<string> {
  let expectedOrigin = ''
  try {
    expectedOrigin = new URL(url).origin
  } catch {
    expectedOrigin = ''
  }
  popup.location.href = url
  return new Promise((resolve, reject) => {
    let settled = false
    let closeGraceTimer: ReturnType<typeof setTimeout> | null = null
    const cleanup = () => {
      window.removeEventListener('message', onMessage)
      clearInterval(timer)
      if (closeGraceTimer) clearTimeout(closeGraceTimer)
    }
    const finish = (error: string | null, claim?: string) => {
      if (settled) return
      settled = true
      cleanup()
      if (error || !claim) reject(new Error(error ?? 'Facebook did not finish connecting. Please try again.'))
      else resolve(claim)
    }
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'meta-connect') return
      const trustedSource = e.source === popup || (expectedOrigin !== '' && e.origin === expectedOrigin && typeof e.data?.ok === 'boolean')
      if (!trustedSource) return
      finish(e.data.ok === true ? null : 'Facebook did not finish connecting. Please try again.', e.data.claim)
    }
    const timer = setInterval(() => {
      if (popup.closed && !closeGraceTimer) {
        closeGraceTimer = setTimeout(() => {
          finish('The Facebook window was closed before finishing.')
        }, 350)
      }
    }, 500)
    window.addEventListener('message', onMessage)
  })
}
