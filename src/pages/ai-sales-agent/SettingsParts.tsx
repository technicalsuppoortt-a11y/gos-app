import type { ReactNode } from 'react';

export function Row({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return <div className="sdk-setting"><div><b>{title}</b>{text && <small>{text}</small>}</div>{children}</div>;
}
export function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="sdk-switch" onClick={() => onChange(!on)}><i /></button>;
}
