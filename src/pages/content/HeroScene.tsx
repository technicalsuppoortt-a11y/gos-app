import React from 'react'

/** A desk with a laptop that shows a grid of posts, between two plants. */
export function HeroScene() {
  const id = React.useId()
  const plant = (x: number, scale: number) => (
    <g transform={`translate(${x} 128) scale(${scale})`}>
      {[-62, -42, -22, 0, 22, 42, 62].map((angle, i) => <path key={angle} transform={`rotate(${angle} 0 -30)`} d="M0-28c-9-16-8-38 0-56 8 18 9 40 0 56Z" fill={i % 2 ? '#8E6FDD' : '#5F43B0'} />)}
      <path d="M-22-34h44l-6 40h-32Z" fill="#F6F1FF" /><path d="M8-34h14l-6 40H4Z" fill="#DCCFF8" />
    </g>
  )
  return (
    <svg className="cn-hero-art" viewBox="0 0 480 132" preserveAspectRatio="xMinYMax slice" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="480" y2="0" gradientUnits="userSpaceOnUse"><stop stopColor="#B79BF0" /><stop offset=".6" stopColor="#D9CAFA" /><stop offset="1" stopColor="#EFE9FE" stopOpacity="0" /></linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="480" y2="0" gradientUnits="userSpaceOnUse"><stop stopColor="#9272D8" /><stop offset=".7" stopColor="#C6B1F5" /><stop offset="1" stopColor="#E6DCFD" stopOpacity="0" /></linearGradient>
      </defs>
      <rect width="480" height="132" fill={`url(#${id}a)`} />
      <rect y="118" width="480" height="14" fill={`url(#${id}b)`} />
      {plant(88, 0.9)}
      {plant(330, 0.72)}
      <path d="M146 12q0-5 5-5h130q5 0 6 5l13 98q1 5-4 5H163q-5 0-5-5Z" fill="#2B1F57" />
      <path d="M152 15q0-3 3-3h122q3 0 4 3l12 88q0 3-3 3H167q-3 0-3-3Z" fill="#FBF9FF" />
      <g transform="matrix(1 0 .13 1 0 0)">
        <rect x="158" y="18" width="42" height="5" rx="2.5" fill="#B9A0F3" /><rect x="240" y="18" width="28" height="5" rx="2.5" fill="#7C3AED" />
        {[0, 1].flatMap(row => [0, 1, 2, 3].map(col => <g key={`${row}${col}`}><rect x={157 + col * 29} y={30 + row * 35} width="25" height="29" rx="3" fill="#EDE6FD" /><rect x={157 + col * 29} y={30 + row * 35} width="25" height="18" rx="3" fill={['#A98DEB', '#7C5AD6', '#C8B8F5', '#8E6FDD'][(row + col) % 4]} /><rect x={160 + col * 29} y={52 + row * 35} width="15" height="2.5" rx="1.2" fill="#B9A0F3" /></g>))}
      </g>
      <path d="M150 115h172l6 8q0 3-4 3H146q-4 0-4-3Z" fill="#4A3594" /><path d="M214 115h42l-3 4h-36Z" fill="#6A51BE" />
      <path d="M368 104h32v12a10 10 0 0 1-10 10h-12a10 10 0 0 1-10-10Z" fill="#F6F1FF" /><path d="M400 107h4a6 6 0 0 1 0 12h-5" stroke="#F6F1FF" strokeWidth="3.5" /><ellipse cx="385" cy="127" rx="26" ry="2.5" fill="#E4DBFB" />
    </svg>
  )
}
