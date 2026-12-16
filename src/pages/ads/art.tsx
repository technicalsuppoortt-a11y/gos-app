import React from 'react'

/** Brand marks and illustrations for the ads screens. Inline SVG, so they stay sharp and need no requests. */

export function MetaLogo({ size = 24 }: { size?: number }) {
  const id = React.useId()
  return (
    <svg width={size} height={size * 0.66} viewBox="0 0 60 40" fill="none" aria-hidden="true">
      <defs><linearGradient id={id} x1="4" y1="30" x2="56" y2="10" gradientUnits="userSpaceOnUse"><stop stopColor="#0064E0" /><stop offset=".5" stopColor="#0073EE" /><stop offset="1" stopColor="#0082FB" /></linearGradient></defs>
      <path d="M5 27C5 15 10 5 17 5c10 0 16 30 27 30 7 0 11-4 11-11C55 13 50 5 43 5 32 5 26 35 14 35 8 35 5 32 5 27Z" stroke={`url(#${id})`} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function GoogleAdsLogo({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <path d="M24 12 11 35" stroke="#FBBC04" strokeWidth="13" strokeLinecap="round" />
      <path d="M24 12 37 35" stroke="#4285F4" strokeWidth="13" strokeLinecap="round" />
      <circle cx="11" cy="35" r="6.5" fill="#34A853" />
    </svg>
  )
}

export function TikTokLogo({ size = 24 }: { size?: number }) {
  const d = 'M30 6c.6 5.2 3.6 8.4 8.6 8.8v6c-3.2.1-6-.9-8.6-2.7V30c0 7.4-5.2 12-11.8 12C11.7 42 7 37.2 7 31.2c0-6.6 5.3-11.2 12.4-10.6v6.3c-3.4-.6-6 1.3-6 4.2 0 2.7 2.1 4.7 4.8 4.7 3.1 0 5.3-2 5.3-5.9V6H30Z'
  return (
    <svg width={size} height={size} viewBox="0 0 46 48" aria-hidden="true">
      <path d={d} fill="#25F4EE" transform="translate(-1.5 -1.5)" />
      <path d={d} fill="#FE2C55" transform="translate(1.7 1.5)" />
      <path d={d} className="ad-tiktok-ink" />
    </svg>
  )
}

export function RobotArt({ size = 48 }: { size?: number }) {
  const id = React.useId()
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}a`} x1="30" y1="25" x2="90" y2="85" gradientUnits="userSpaceOnUse"><stop stopColor="#FFFFFF" /><stop offset="1" stopColor="#C9BEF5" /></linearGradient>
        <linearGradient id={`${id}b`} x1="35" y1="40" x2="85" y2="75" gradientUnits="userSpaceOnUse"><stop stopColor="#2B2260" /><stop offset="1" stopColor="#120C36" /></linearGradient>
      </defs>
      <ellipse cx="60" cy="112" rx="32" ry="5" fill="#7C3AED" opacity=".14" />
      <path d="M60 24V12" stroke="#A78BFA" strokeWidth="5" strokeLinecap="round" />
      <circle cx="60" cy="10" r="6" fill="#7C3AED" />
      <rect x="10" y="46" width="14" height="26" rx="7" fill="#A78BFA" />
      <rect x="96" y="46" width="14" height="26" rx="7" fill="#A78BFA" />
      <path d="M36 88h48c3 12-6 22-24 22S33 100 36 88Z" fill={`url(#${id}a)`} stroke="#D9D0FA" strokeWidth="1.5" />
      <circle cx="60" cy="98" r="4" fill="#A78BFA" />
      <rect x="18" y="23" width="84" height="68" rx="30" fill={`url(#${id}a)`} stroke="#D9D0FA" strokeWidth="1.5" />
      <rect x="28" y="36" width="64" height="42" rx="19" fill={`url(#${id}b)`} />
      <ellipse cx="46" cy="55" rx="5.5" ry="7" fill="#A78BFA" />
      <ellipse cx="74" cy="55" rx="5.5" ry="7" fill="#A78BFA" />
      <circle cx="47.5" cy="52.5" r="2" fill="#fff" />
      <circle cx="75.5" cy="52.5" r="2" fill="#fff" />
      <path d="M54 67q6 4 12 0" stroke="#A78BFA" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

export function TargetArt({ size = 140 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 140 140" fill="none" aria-hidden="true">
      <ellipse cx="66" cy="130" rx="42" ry="6" fill="#7C3AED" opacity=".14" />
      <circle cx="66" cy="76" r="50" fill="#6D28D9" />
      <circle cx="62" cy="74" r="49" fill="#8B5CF6" />
      <circle cx="62" cy="74" r="38" fill="#F5F1FF" />
      <circle cx="62" cy="74" r="27" fill="#8B5CF6" />
      <circle cx="62" cy="74" r="16" fill="#F5F1FF" />
      <circle cx="62" cy="74" r="7" fill="#6D28D9" />
      <path d="M62 74 112 26" stroke="#4C1D95" strokeWidth="5" strokeLinecap="round" />
      <path d="m106 32 2-18 12-10 2 13 13 3-11 12-18 0Z" fill="#A78BFA" stroke="#7C3AED" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  )
}

/** The desk scene behind the Marketing page title. */
export function HeroArt() {
  const id = React.useId()
  return (
    <svg className="ad-hero-art" viewBox="0 0 560 150" preserveAspectRatio="xMinYMid slice" fill="none" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="560" y2="0" gradientUnits="userSpaceOnUse"><stop stopColor="#B9A2F2" /><stop offset=".55" stopColor="#DDD0FB" /><stop offset="1" stopColor="#EFE9FE" stopOpacity="0" /></linearGradient></defs>
      <rect width="560" height="150" fill={`url(#${id})`} />
      <g opacity=".35" fill="#fff"><rect x="20" y="10" width="70" height="46" rx="5" /><rect x="102" y="10" width="40" height="46" rx="5" /></g>
      <path d="M60 126c-18-18-24-42-14-62 12 14 16 36 14 62Z" fill="#7C5AD6" />
      <path d="M62 126c-2-28 8-50 26-60 6 22-4 46-26 60Z" fill="#9576E3" />
      <path d="M60 126c-24-4-38-18-42-36 20 2 36 14 42 36Z" fill="#A98DEB" />
      <path d="M42 112h38l-5 27H47Z" fill="#F4EFFF" />
      <rect x="186" y="18" width="166" height="106" rx="8" fill="#3B2A78" />
      <rect x="193" y="25" width="152" height="91" rx="4" fill="#FBF9FF" />
      <path d="M166 126h206l-10 11H176Z" fill="#5B45A6" />
      <rect x="202" y="33" width="46" height="5" rx="2.5" fill="#C8B8F5" />
      <rect x="202" y="42" width="30" height="4" rx="2" fill="#E4DBFB" />
      {[26, 40, 33, 52, 46, 62].map((h, i) => <rect key={i} x={206 + i * 22} y={108 - h} width="12" height={h} rx="2.5" fill={i % 2 ? '#7C3AED' : '#B9A0F3'} />)}
      <path d="M112 98h38v28a12 12 0 0 1-12 12h-14a12 12 0 0 1-12-12Z" fill="#F4EFFF" />
      <path d="M112 106h-5a9 9 0 0 0 0 18h5" stroke="#F4EFFF" strokeWidth="5" />
    </svg>
  )
}

export function FacebookMark({ size = 20 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#1877F2" /><path d="M16.2 15.4l.5-3.4h-3.2V9.8c0-.9.5-1.9 1.9-1.9h1.5V5s-1.3-.2-2.6-.2c-2.7 0-4.4 1.6-4.4 4.6V12H6.9v3.4h3V24h3.6v-8.6z" fill="#fff" /></svg>
}

export function InstagramMark({ size = 20 }: { size?: number }) {
  const id = React.useId()
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs><linearGradient id={id} x1="2" y1="24" x2="22" y2="0" gradientUnits="userSpaceOnUse"><stop stopColor="#FEC564" /><stop offset=".35" stopColor="#F9484A" /><stop offset=".65" stopColor="#C32AA3" /><stop offset="1" stopColor="#7B3FE4" /></linearGradient></defs>
      <rect width="24" height="24" rx="6.5" fill={`url(#${id})`} /><rect x="5" y="5" width="14" height="14" rx="4.2" stroke="#fff" strokeWidth="1.8" /><circle cx="12" cy="12" r="3.3" stroke="#fff" strokeWidth="1.8" /><circle cx="16.2" cy="7.8" r="1" fill="#fff" />
    </svg>
  )
}
