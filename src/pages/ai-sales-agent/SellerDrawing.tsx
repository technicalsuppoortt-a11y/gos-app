import { FACE, HEADSET, PERSON, PERSON_COLORS as COLORS, type Shape } from './person';

const fill = (part: Shape['part']) => (part === 'jacket' ? 'var(--slw-jacket)' : COLORS[part]);

/** The drawn salesperson in their office. It blinks, nods and talks with plain CSS, so it costs nothing to load. */
export function SellerDrawing() {
  const shapes = (of?: Shape['of']) => PERSON.filter(shape => shape.of === of).map(shape => <path key={shape.path} d={shape.path} fill={fill(shape.part)} />);
  return (
    <svg className="slw-seller" viewBox="0 0 400 500" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <rect width="400" height="500" fill="var(--slw-wall)" />
      <path d="M400 0V500H250C300 380 250 220 320 0Z" fill="#fff" opacity=".05" />
      <g opacity=".9"><rect x="26" y="46" width="104" height="132" rx="10" fill="#fff" opacity=".12" /><path d="M78 46V178M26 112H130" stroke="#fff" strokeOpacity=".16" strokeWidth="4" /></g>
      <g className="slw-plant"><path d="M352 330C330 290 330 250 344 214C362 246 366 292 356 330Z" fill="#3FB58B" /><path d="M352 336C376 306 392 284 398 252C366 262 348 296 348 334Z" fill="#2E8F6E" /><path d="M350 338C330 318 312 308 296 306C304 330 326 344 350 344Z" fill="#57C79E" /></g>
      <path d="M324 336H380L372 400H332Z" fill="#fff" opacity=".85" />
      <g className="slw-body">
        <g className="slw-head">{shapes('head').slice(0, 1)}</g>
        {shapes()}
        <g className="slw-head">
          {shapes('head').slice(1)}
          {FACE.cheeks.map(({ x, y }) => <circle key={x} cx={x} cy={y} r="11" fill={COLORS.blush} opacity=".24" />)}
          <g className="slw-eyes">{FACE.eyes.map(({ x, y }) => <ellipse key={x} cx={x} cy={y} rx="5.4" ry="7" fill={COLORS.set} />)}</g>
          {FACE.brows.map(path => <path key={path} d={path} stroke={COLORS.hair} strokeWidth="4.5" strokeLinecap="round" fill="none" />)}
          <path d={FACE.nose} stroke={COLORS.shade} strokeWidth="4" strokeLinecap="round" fill="none" />
          <g className="slw-mouth"><path d="M178 250C188 256 212 256 222 250C220 272 180 272 178 250Z" fill={COLORS.lips} /><path d="M184 253C192 256 208 256 216 253L213 258C206 260 194 260 187 258Z" fill="#fff" /></g>
          <path d={HEADSET.band} stroke={COLORS.set} strokeWidth="10" strokeLinecap="round" fill="none" />
          <rect x={HEADSET.cup.x} y={HEADSET.cup.y} width={HEADSET.cup.width} height={HEADSET.cup.height} rx={HEADSET.cup.radius} fill={COLORS.set} />
          <path d={HEADSET.arm} stroke={COLORS.set} strokeWidth="5" strokeLinecap="round" fill="none" />
          <circle cx={HEADSET.tip.x} cy={HEADSET.tip.y} r={HEADSET.tip.radius} fill={COLORS.set} />
        </g>
      </g>
    </svg>
  );
}
