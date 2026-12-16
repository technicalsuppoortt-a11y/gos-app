import React from 'react'
import { Upload } from 'lucide-react'
import { translateText as t } from '../../i18n/display'
import { formatMediaBytes } from '../../backend/mediaStorage'
import { Modal } from '../ads/shared'
import { contentApi } from './api'
import { Cover, LoadError, Loading, fill, useAction, useLoad } from './ui'
import type { Library, Media } from './types'

/** Uploads a file after checking the size the server allows. */
export async function uploadChecked(file: File, limit: Library['max_file_bytes']) {
  if (!/^(image|video)\//.test(file.type)) throw new Error('Choose a photo or a video.')
  if (file.size > limit) throw new Error('This file is larger than the allowed size.')
  return contentApi.upload(file)
}

export function LibraryDialog({ kind = 'all', onPick, onClose }: { kind?: 'all' | Media['kind']; onPick: (m: Media) => void; onClose: () => void }) {
  const { data, setData, error, reload } = useLoad(contentApi.library)
  const { busy, run } = useAction()
  const items = (data?.items ?? []).filter(m => kind === 'all' || m.kind === kind)
  const upload = (file?: File) => {
    if (file && data) void run(async () => { const m = await uploadChecked(file, data.max_file_bytes); setData({ ...data, items: [m, ...data.items] }) }, 'The file was uploaded.')
  }
  return (
    <Modal title="Media library" onClose={onClose} wide>
      {error ? <LoadError error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <>
          <div className="ad-row ad-row-between ad-wrap">
            <p className="ad-muted ad-small">{t('Choose a file to use it in a post.')} {fill('Largest file: {0}', formatMediaBytes(data.max_file_bytes))}</p>
            <label className={`ad-btn cn-file ${busy ? 'is-busy' : ''}`}><Upload size={16} />{t(busy ? 'Uploading…' : 'Upload a file')}<input type="file" accept="image/*,video/*" disabled={busy} onChange={e => { upload(e.target.files?.[0]); e.target.value = '' }} /></label>
          </div>
          {items.length === 0 && <p className="ad-muted ad-center">{t('No files here yet.')}</p>}
          <div className="cn-files">
            {items.map(m => <button key={m.id} type="button" onClick={() => onPick(m)}><Cover media={m} /><b dir="ltr">{m.name}</b><small className="ad-muted">{formatMediaBytes(m.size)}</small></button>)}
          </div>
        </>
      )}
    </Modal>
  )
}
