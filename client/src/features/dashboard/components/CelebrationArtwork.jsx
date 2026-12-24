import { memo } from 'react'

// Premium celebration artwork. All shapes are inline SVG so they stay crisp at
// every size, inherit no external requests and can be styled by the scoped
// celebration theme.

const GOLD_LIGHT = '#F1E2B0'
const GOLD = '#C9A34D'
const GOLD_DARK = '#96752E'
const FOREST = '#073D2D'
const FOREST_MID = '#195541'
const IVORY = '#FFF9ED'
const CREAM = '#F5F0E1'

let uidSeed = 0
function nextId(prefix) {
  uidSeed += 1
  return `${prefix}-${uidSeed}`
}

export const CakeArt = memo(function CakeArt({ className = '' }) {
  const shadow = nextId('cake-shadow')
  const frosting = nextId('cake-frost')
  const gold = nextId('cake-gold')
  return (
    <svg
      className={`birthday-art birthday-art--cake ${className}`.trim()}
      viewBox="0 0 132 138"
      role="img"
      aria-label="Celebration cake"
    >
      <defs>
        <radialGradient id={shadow} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0b2b21" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#0b2b21" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={frosting} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFDF6" />
          <stop offset="55%" stopColor="#F7EFD9" />
          <stop offset="100%" stopColor="#EADFC0" />
        </linearGradient>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={GOLD_LIGHT} />
          <stop offset="48%" stopColor={GOLD} />
          <stop offset="100%" stopColor={GOLD_DARK} />
        </linearGradient>
      </defs>

      <ellipse cx="66" cy="126" rx="54" ry="9" fill={`url(#${shadow})`} />

      {/* Bottom tier */}
      <rect x="18" y="88" width="96" height="34" rx="9" fill={`url(#${frosting})`} />
      <rect x="18" y="108" width="96" height="14" rx="7" fill={FOREST_MID} opacity="0.92" />
      <rect x="18" y="108" width="96" height="14" rx="7" fill="none" stroke={`url(#${gold})`} strokeWidth="2" />
      <path
        d="M18 93c6 9 11 2 17 8s11-1 17 5 11-2 17 4 11-3 17 3 11-4 17 2 8-1 11-5"
        fill="none"
        stroke="#FFFDF6"
        strokeWidth="7"
        strokeLinecap="round"
      />

      {/* Middle tier */}
      <rect x="30" y="62" width="72" height="34" rx="8" fill={`url(#${frosting})`} />
      <rect x="30" y="80" width="72" height="8" fill={`url(#${gold})`} opacity="0.85" />
      <path
        d="M30 66c5 8 9 1 14 6s9-2 14 4 9-2 14 4 9-3 14 3 9-4 16-3"
        fill="none"
        stroke="#FFFDF6"
        strokeWidth="6"
        strokeLinecap="round"
      />

      {/* Top tier */}
      <rect x="43" y="42" width="46" height="26" rx="7" fill={`url(#${frosting})`} />
      <path
        d="M43 45c4 6 7 1 11 5s7-1 11 4 7-2 11 3 7-3 13-2"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="5"
        strokeLinecap="round"
      />

      {/* Gold leaves on the front */}
      <g fill={`url(#${gold})`}>
        <path d="M52 98c4-4 9-4 12 0-4 4-9 4-12 0Z" />
        <path d="M80 98c-4-4-9-4-12 0 4 4 9 4 12 0Z" />
        <circle cx="66" cy="99" r="3.2" />
      </g>

      {/* Candles */}
      {[52, 66, 80].map((cx) => (
        <g key={cx}>
          <rect x={cx - 2.4} y="27" width="4.8" height="16" rx="2" fill={cx === 66 ? GOLD : FOREST_MID} />
          <rect x={cx - 2.4} y="27" width="4.8" height="4" rx="2" fill="#FFFDF6" opacity="0.7" />
          <path
            d={`M${cx} 18c3.6 4.2 4.6 6.2 4.6 8.3A4.6 4.6 0 0 1 ${cx} 31a4.6 4.6 0 0 1-4.6-4.7c0-2.1 1-4.1 4.6-8.3Z`}
            fill="#E8B84B"
          />
          <path
            d={`M${cx} 22.5c1.6 2 2 2.8 2 3.8a2 2 0 0 1-4 0c0-1 .4-1.8 2-3.8Z`}
            fill="#FFF4CF"
          />
        </g>
      ))}
    </svg>
  )
})

export const PremiumCakeArt = memo(function PremiumCakeArt({ className = '' }) {
  const shadow = nextId('cake-shadow')
  const frosting = nextId('cake-frost')
  const frostingDark = nextId('cake-frost-d')
  const gold = nextId('cake-gold')
  const plate = nextId('cake-plate')
  return (
    <svg
      className={`birthday-art birthday-art--cake ${className}`.trim()}
      viewBox="0 0 140 146"
      role="img"
      aria-label="Celebration cake"
    >
      <defs>
        <radialGradient id={shadow} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0b2b21" stopOpacity="0.30" />
          <stop offset="100%" stopColor="#0b2b21" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={frosting} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFDF8" />
          <stop offset="45%" stopColor="#F8F0DC" />
          <stop offset="100%" stopColor="#EADFC2" />
        </linearGradient>
        <linearGradient id={frostingDark} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F3E8CC" />
          <stop offset="100%" stopColor="#DDCCA0" />
        </linearGradient>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={GOLD_LIGHT} />
          <stop offset="45%" stopColor={GOLD} />
          <stop offset="100%" stopColor={GOLD_DARK} />
        </linearGradient>
        <linearGradient id={plate} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F4E7BA" />
          <stop offset="50%" stopColor={GOLD} />
          <stop offset="100%" stopColor={GOLD_DARK} />
        </linearGradient>
      </defs>

      <ellipse cx="70" cy="134" rx="58" ry="8" fill={`url(#${shadow})`} />

      {/* Plate / stand */}
      <ellipse cx="70" cy="124" rx="58" ry="8" fill={`url(#${plate})`} />
      <ellipse cx="70" cy="122" rx="52" ry="5.5" fill="#FFF6DA" opacity="0.55" />
      <rect x="58" y="126" width="24" height="6" rx="2" fill={GOLD_DARK} opacity="0.75" />
      <ellipse cx="70" cy="133" rx="28" ry="4.5" fill={`url(#${plate})`} />

      {/* Bottom tier */}
      <rect x="16" y="86" width="108" height="36" rx="10" fill={`url(#${frosting})`} />
      <rect x="16" y="86" width="108" height="36" rx="10" fill="none" stroke="#E6D7B0" strokeWidth="1" />
      <rect x="16" y="104" width="108" height="18" rx="8" fill={FOREST_MID} opacity="0.95" />
      <rect x="16" y="104" width="108" height="18" rx="8" fill="none" stroke={`url(#${gold})`} strokeWidth="1.8" />
      {/* scalloped icing drip */}
      <path
        d="M16 92c7 10 12 2 18 8s12-2 18 5 12-2 18 4 12-3 18 3 12-4 18 2 12-3 20-6"
        fill="none"
        stroke="#FFFDF8"
        strokeWidth="7"
        strokeLinecap="round"
      />
      {/* gold trim dots */}
      {[28, 46, 64, 82, 100, 118].map((x) => (
        <circle key={x} cx={x} cy="113" r="2.2" fill={GOLD_LIGHT} opacity="0.9" />
      ))}

      {/* Middle tier */}
      <rect x="30" y="58" width="80" height="36" rx="9" fill={`url(#${frosting})`} />
      <rect x="30" y="58" width="80" height="36" rx="9" fill="none" stroke="#E6D7B0" strokeWidth="1" />
      <rect x="30" y="76" width="80" height="9" fill={`url(#${gold})`} opacity="0.82" />
      <rect x="30" y="76" width="80" height="1.2" fill="#FFF7DE" opacity="0.6" />
      <path
        d="M30 62c6 8 10 1 16 6s10-2 16 4 10-2 16 4 10-3 16 3 10-4 16-3"
        fill="none"
        stroke="#FFFDF8"
        strokeWidth="6"
        strokeLinecap="round"
      />
      {/* side leaf ornament */}
      <g fill={`url(#${gold})`}>
        <path d="M54 96c4-4 9-4 12 0-4 4-9 4-12 0Z" />
        <path d="M86 96c-4-4-9-4-12 0 4 4 9 4 12 0Z" />
        <circle cx="70" cy="97" r="3.2" />
      </g>

      {/* Top tier */}
      <rect x="44" y="38" width="52" height="28" rx="8" fill={`url(#${frostingDark})`} />
      <rect x="44" y="38" width="52" height="28" rx="8" fill="none" stroke="#DCCB9B" strokeWidth="1" />
      <path
        d="M44 42c4 6 8 1 13 5s8-1 13 4 8-2 13 3 8-3 13-2"
        fill="none"
        stroke="#FFFDF8"
        strokeWidth="5.5"
        strokeLinecap="round"
      />
      {/* small berries / pearls on top */}
      <circle cx="54" cy="50" r="2.2" fill={FOREST} />
      <circle cx="70" cy="48" r="2.2" fill={GOLD_DARK} />
      <circle cx="86" cy="50" r="2.2" fill={FOREST} />
      <circle cx="54" cy="50" r="0.8" fill="#FFF7DE" opacity="0.7" />
      <circle cx="70" cy="48" r="0.8" fill="#FFF7DE" opacity="0.7" />
      <circle cx="86" cy="50" r="0.8" fill="#FFF7DE" opacity="0.7" />

      {/* Candles */}
      {[56, 70, 84].map((cx, i) => (
        <g key={cx}>
          <rect x={cx - 2.6} y="22" width="5.2" height="17" rx="2.2" fill={i === 1 ? GOLD : FOREST_MID} />
          <rect x={cx - 2.6} y="22" width="5.2" height="4.5" rx="2" fill="#FFFDF6" opacity="0.75" />
          <path d={`M${cx - 1.2} 26h2.4M${cx - 1.2} 31h2.4`} stroke="#FFF7DE" strokeWidth="0.8" opacity="0.7" />
          <path
            d={`M${cx} 12c3.8 4.4 4.8 6.5 4.8 8.8A4.8 4.8 0 0 1 ${cx} 26a4.8 4.8 0 0 1-4.8-5.2c0-2.3 1-4.4 4.8-8.8Z`}
            fill="#E8B84B"
          />
          <path
            d={`M${cx} 16.5c1.7 2.1 2.1 3 2.1 4.1a2.1 2.1 0 0 1-4.2 0c0-1.1.4-2 2.1-4.1Z`}
            fill="#FFF4CF"
          />
        </g>
      ))}
    </svg>
  )
})

export const MedalArt = memo(function MedalArt({ years, className = '' }) {
  const gold = nextId('medal-gold')
  const inner = nextId('medal-inner')
  return (
    <svg
      className={`birthday-art birthday-art--medal ${className}`.trim()}
      viewBox="0 0 116 136"
      role="img"
      aria-label={years ? `${years} year work anniversary medal` : 'Work anniversary medal'}
    >
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F4E7BA" />
          <stop offset="35%" stopColor={GOLD} />
          <stop offset="70%" stopColor="#E2C267" />
          <stop offset="100%" stopColor={GOLD_DARK} />
        </linearGradient>
        <radialGradient id={inner} cx="42%" cy="36%" r="68%">
          <stop offset="0%" stopColor="#FFF7DE" />
          <stop offset="52%" stopColor={GOLD} />
          <stop offset="100%" stopColor={GOLD_DARK} />
        </radialGradient>
      </defs>

      <ellipse cx="58" cy="129" rx="34" ry="5" fill="#0b2b21" opacity="0.16" />

      {/* Ribbon tails */}
      <path d="M40 6l16 34 12-10-16-28Z" fill={FOREST} />
      <path d="M76 6L60 40 48 30l16-28Z" fill={FOREST_MID} />
      <path d="M40 6l16 34 6-5-14-33Z" fill={GOLD} opacity="0.85" />
      <path d="M76 6L60 40l-6-5L70 2Z" fill={GOLD_LIGHT} opacity="0.5" />

      {/* Medal body */}
      <circle cx="58" cy="80" r="34" fill={`url(#${gold})`} stroke="#FFF7DE" strokeWidth="2.5" />
      <circle cx="58" cy="80" r="27" fill={`url(#${inner})`} stroke={IVORY} strokeWidth="1.4" strokeDasharray="2.4 3" />
      <circle cx="58" cy="80" r="21" fill="none" stroke={GOLD_DARK} strokeWidth="1" opacity="0.55" />

      {/* Embossed star */}
      <path
        d="M58 59l5.3 11 12.2 1.4-9 8.4 2.7 12-11.2-6.4L46.8 92l2.7-12-9-8.4L52.7 70Z"
        fill="#FFF7DE"
        stroke={GOLD_DARK}
        strokeWidth="1"
      />

      {/* Embossed year label */}
      <text
        x="58"
        y="105"
        textAnchor="middle"
        fontFamily="Inter, Arial, sans-serif"
        fontSize="12"
        fontWeight="800"
        letterSpacing="1"
        fill={FOREST}
      >
        {years ? `${years} ${years === 1 ? 'YR' : 'YRS'}` : '★'}
      </text>

      {/* Sparkle highlights */}
      <path d="M79 52l1.8 4.2L85 58l-4.2 1.8L79 64l-1.8-4.2L73 58l4.2-1.8Z" fill="#FFF7DE" opacity="0.9" />
      <circle cx="37" cy="61" r="2" fill="#FFF7DE" opacity="0.85" />
    </svg>
  )
})

// Golden laurel wreath frame around the employee photograph.
export const LaurelFrame = memo(function LaurelFrame() {
  const leaf = nextId('laurel-leaf')
  const gold = nextId('laurel-gold')
  const goldDeep = nextId('laurel-deep')
  const berry = nextId('laurel-berry')
  const shadow = nextId('laurel-shadow')

  const cx = 80
  const cy = 80
  const point = (radius, degrees) => {
    const rad = (degrees * Math.PI) / 180
    return { x: cx + Math.cos(rad) * radius, y: cy + Math.sin(rad) * radius }
  }

  const leaves = []
  const berries = []
  const stems = []
  const branches = [
    { key: 'left', from: 102, to: 244, sweep: 1, tangent: 90 },
    { key: 'right', from: 78, to: -64, sweep: 0, tangent: -90 },
  ]
  let leafSeq = 0
  let berrySeq = 0

  for (const branch of branches) {
    const stemRadius = 61
    const start = point(stemRadius, branch.from)
    const end = point(stemRadius, branch.to)
    stems.push(
      <path
        key={`stem-${branch.key}`}
        d={`M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${stemRadius} ${stemRadius} 0 0 ${branch.sweep} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`}
        fill="none"
        stroke={`url(#${goldDeep})`}
        strokeWidth="2.4"
        strokeLinecap="round"
      />,
    )

    const steps = 11
    for (let i = 0; i < steps; i += 1) {
      const t = i / (steps - 1)
      const angle = branch.from + (branch.to - branch.from) * t
      const anchor = point(stemRadius, angle)
      const tangentAngle = angle + branch.tangent
      const scale = i === 0 || i === steps - 1 ? 0.8 : 0.94 + Math.sin(t * Math.PI) * 0.14

      for (const spread of [-33, 31]) {
        leafSeq += 1
        leaves.push(
          <g
            key={`leaf-${leafSeq}`}
            transform={`translate(${anchor.x.toFixed(2)} ${anchor.y.toFixed(2)}) rotate(${(tangentAngle + spread).toFixed(2)}) scale(${scale.toFixed(2)})`}
          >
            <path
              d="M0 0 C 3.6 -4 9.6 -4.4 14.6 0 C 9.6 4.4 3.6 4 0 0 Z"
              fill={`url(#${leaf})`}
              stroke="#96701f"
              strokeWidth="0.32"
            />
            <path
              d="M1.8 0 C 5.2 -1.3 9.4 -1 12.8 0"
              fill="none"
              stroke="#fff4cc"
              strokeWidth="0.55"
              strokeLinecap="round"
              opacity="0.9"
            />
          </g>,
        )
      }

      if (i === 2 || i === 5 || i === 8) {
        const berryPos = point(stemRadius + 1.4, angle + (branch.key === 'left' ? -4 : 4))
        berrySeq += 1
        berries.push(
          <g key={`berry-${berrySeq}`}>
            <circle
              cx={berryPos.x.toFixed(2)}
              cy={berryPos.y.toFixed(2)}
              r="2.5"
              fill={`url(#${berry})`}
              stroke="#8c661e"
              strokeWidth="0.35"
            />
            <circle
              cx={(berryPos.x - 0.7).toFixed(2)}
              cy={(berryPos.y - 0.8).toFixed(2)}
              r="0.75"
              fill="#fff8df"
              opacity="0.85"
            />
          </g>,
        )
      }
    }
  }

  return (
    <svg className="birthday-laurel" viewBox="0 0 160 160" aria-hidden="true">
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFF4C9" />
          <stop offset="24%" stopColor="#E8C974" />
          <stop offset="56%" stopColor="#C6993D" />
          <stop offset="82%" stopColor="#A27320" />
          <stop offset="100%" stopColor="#7E5716" />
        </linearGradient>
        <linearGradient id={goldDeep} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#9C7527" />
          <stop offset="50%" stopColor="#D6AE56" />
          <stop offset="100%" stopColor="#7F5A16" />
        </linearGradient>
        <linearGradient id={leaf} x1="0" y1="0" x2="1" y2="0.35">
          <stop offset="0%" stopColor="#FCEBB3" />
          <stop offset="44%" stopColor="#DDB45A" />
          <stop offset="100%" stopColor="#9E7224" />
        </linearGradient>
        <radialGradient id={berry} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFF7DA" />
          <stop offset="46%" stopColor="#E0B75B" />
          <stop offset="100%" stopColor="#9B6F22" />
        </radialGradient>
        <filter id={shadow} x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="1.5" stdDeviation="1.7" floodColor="#6f4c12" floodOpacity="0.35" />
        </filter>
      </defs>

      <g filter={`url(#${shadow})`}>
        <circle cx="80" cy="80" r="63" fill="none" stroke="#FFF5D4" strokeWidth="1" opacity="0.55" />
        <circle cx="80" cy="80" r="60" fill="none" stroke={`url(#${gold})`} strokeWidth="2.2" />
        <circle cx="80" cy="80" r="56.4" fill="none" stroke={`url(#${goldDeep})`} strokeWidth="4.6" />
        <circle cx="80" cy="80" r="53.2" fill="none" stroke="#FFF2C0" strokeWidth="0.9" opacity="0.9" />
        <circle
          cx="80"
          cy="80"
          r="58.3"
          fill="none"
          stroke="#FFF1C3"
          strokeWidth="1.1"
          strokeDasharray="1.4 3.2"
          opacity="0.9"
        />

        {stems}
        {berries}
        {leaves}

        {/* Golden ribbon bow where the two branches meet */}
        <g transform="translate(80 136)">
          <path
            d="M0 0 C -5 -8.5 -17 -8.5 -17 0 C -17 7.5 -6 7.5 0 2 Z"
            fill={`url(#${gold})`}
            stroke="#8d661d"
            strokeWidth="0.55"
          />
          <path
            d="M0 0 C 5 -8.5 17 -8.5 17 0 C 17 7.5 6 7.5 0 2 Z"
            fill={`url(#${gold})`}
            stroke="#8d661d"
            strokeWidth="0.55"
          />
          <path
            d="M-2 2 C -4 8 -8 12 -12 14 L -7.5 13.2 L -5.2 16 C -3.4 11.5 -1.6 7 0 2 Z"
            fill={`url(#${goldDeep})`}
            stroke="#8d661d"
            strokeWidth="0.45"
          />
          <path
            d="M2 2 C 4 8 8 12 12 14 L 7.5 13.2 L 5.2 16 C 3.4 11.5 1.6 7 0 2 Z"
            fill={`url(#${goldDeep})`}
            stroke="#8d661d"
            strokeWidth="0.45"
          />
          <ellipse cx="0" cy="1" rx="3.6" ry="4.4" fill={`url(#${leaf})`} stroke="#8d661d" strokeWidth="0.5" />
          <path d="M-6 -3.2 C -10 -4.8 -12.5 -3.4 -13.2 -1.2" fill="none" stroke="#FFF2C0" strokeWidth="0.8" strokeLinecap="round" opacity="0.8" />
          <path d="M6 -3.2 C 10 -4.8 12.5 -3.4 13.2 -1.2" fill="none" stroke="#FFF2C0" strokeWidth="0.8" strokeLinecap="round" opacity="0.8" />
        </g>
      </g>
    </svg>
  )
})

export const PartyHatArt = memo(function PartyHatArt() {
  return (
    <svg className="birthday-party-hat-art" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M24 4L41 38H7Z" fill={FOREST} />
      <path d="M24 4L31 18H17Z" fill={GOLD} />
      <path d="M24 4l2.4 4.8L31 11l-4.6 2.2L24 18l-2.4-4.8L17 11l4.6-2.2Z" fill={GOLD_LIGHT} />
      <circle cx="24" cy="3.4" r="2.6" fill="#FFF7DE" />
      <path d="M11 30h26l1.6 3.4H9.4Z" fill={GOLD_LIGHT} opacity="0.8" />
      <path d="M14 37h20l2 3H12Z" fill={GOLD} />
    </svg>
  )
})

export const BalloonCluster = memo(function BalloonCluster({ className = '' }) {
  const green = nextId('balloon-green')
  const gold = nextId('balloon-gold')
  const ivory = nextId('balloon-ivory')
  return (
    <svg
      className={`birthday-art birthday-art--balloons ${className}`.trim()}
      viewBox="0 0 140 196"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={green} cx="36%" cy="28%" r="76%">
          <stop offset="0%" stopColor="#3f8f70" />
          <stop offset="48%" stopColor="#195541" />
          <stop offset="100%" stopColor="#073d2d" />
        </radialGradient>
        <radialGradient id={gold} cx="36%" cy="28%" r="76%">
          <stop offset="0%" stopColor="#f6e8bf" />
          <stop offset="46%" stopColor="#c9a34d" />
          <stop offset="100%" stopColor="#96752e" />
        </radialGradient>
        <radialGradient id={ivory} cx="36%" cy="28%" r="76%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#fff4dc" />
          <stop offset="100%" stopColor="#e2cf9f" />
        </radialGradient>
      </defs>

      {/* Strings */}
      <path d="M43 96c2 30 20 44 27 68" fill="none" stroke="#c9a34d" strokeWidth="1.4" opacity="0.8" />
      <path d="M82 78c2 38 0 58 -12 86" fill="none" stroke="#c9a34d" strokeWidth="1.4" opacity="0.8" />
      <path d="M108 112c-4 26 -22 40 -38 52" fill="none" stroke="#c9a34d" strokeWidth="1.4" opacity="0.8" />

      {/* Ivory balloon (back right) */}
      <ellipse cx="108" cy="84" rx="23" ry="30" fill={`url(#${ivory})`} stroke="#e2cf9f" strokeWidth="1" />
      <path d="M108 114l-5 7h10Z" fill="#e2cf9f" />
      <ellipse cx="100" cy="72" rx="5" ry="8" fill="#ffffff" opacity="0.8" transform="rotate(-24 100 72)" />

      {/* Gold balloon (top) */}
      <ellipse cx="82" cy="42" rx="27" ry="36" fill={`url(#${gold})`} stroke="#b08a3a" strokeWidth="1" />
      <path d="M82 78l-6 8h12Z" fill="#96752e" />
      <ellipse cx="72" cy="26" rx="6" ry="10" fill="#fff7de" opacity="0.75" transform="rotate(-24 72 26)" />

      {/* Green balloon (front left) */}
      <ellipse cx="43" cy="62" rx="26" ry="34" fill={`url(#${green})`} stroke="#0b3a2c" strokeWidth="1" />
      <path d="M43 96l-6 8h12Z" fill="#073d2d" />
      <ellipse cx="34" cy="47" rx="5.5" ry="9" fill="#bfe4d4" opacity="0.55" transform="rotate(-24 34 47)" />
    </svg>
  )
})

export const FireworksArt = memo(function FireworksArt({ className = '' }) {
  const glow = nextId('firework-glow')
  const bursts = [
    { key: 'a', x: 66, y: 78, scale: 1, rays: 16, reach: 27 },
    { key: 'b', x: 178, y: 42, scale: 0.78, rays: 14, reach: 23 },
    { key: 'c', x: 146, y: 142, scale: 0.62, rays: 12, reach: 20 },
    { key: 'd', x: 42, y: 158, scale: 0.5, rays: 12, reach: 17 },
  ]
  return (
    <svg
      className={`birthday-fireworks ${className}`.trim()}
      viewBox="0 0 240 200"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={glow} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff8dd" stopOpacity="0.95" />
          <stop offset="35%" stopColor="#f1e2b0" stopOpacity="0.5" />
          <stop offset="100%" stopColor="#c9a34d" stopOpacity="0" />
        </radialGradient>
      </defs>
      {bursts.map((burst) => {
        const rays = Array.from({ length: burst.rays }, (_, i) => (i * 360) / burst.rays)
        return (
          <g
            key={burst.key}
            className={`birthday-fireworks__burst birthday-fireworks__burst--${burst.key}`}
            transform={`translate(${burst.x} ${burst.y}) scale(${burst.scale})`}
          >
            <circle r="14" fill={`url(#${glow})`} className="birthday-fireworks__halo" />
            {rays.map((angle, i) => {
              const rad = (angle * Math.PI) / 180
              const length = burst.reach * (i % 2 === 0 ? 1 : 0.72)
              const x2 = Math.cos(rad) * length
              const y2 = Math.sin(rad) * length
              return (
                <g key={i}>
                  <line
                    x1={Math.cos(rad) * 6}
                    y1={Math.sin(rad) * 6}
                    x2={x2}
                    y2={y2}
                    stroke={i % 3 === 0 ? '#fff4cf' : i % 3 === 1 ? '#e8c878' : GOLD}
                    strokeWidth={i % 2 === 0 ? 1.9 : 1.3}
                    strokeLinecap="round"
                  />
                  <circle cx={x2 * 0.58} cy={y2 * 0.58} r="0.5" fill="#fff8dd" opacity="0.85" />
                  <circle
                    cx={x2}
                    cy={y2}
                    r={i % 2 === 0 ? 1 : 0.7}
                    fill={i % 2 === 0 ? '#fff4cf' : GOLD_LIGHT}
                  />
                </g>
              )
            })}
            <circle r="2.3" fill="#fff8dd" />
          </g>
        )
      })}
    </svg>
  )
})

export const CornerRibbonArt = memo(function CornerRibbonArt({ className = '' }) {
  const top = nextId('corner-ribbon-top')
  const side = nextId('corner-ribbon-side')
  const fold = nextId('corner-ribbon-fold')
  const tail = nextId('corner-ribbon-tail')
  return (
    <svg
      className={`birthday-corner-ribbon-art ${className}`.trim()}
      viewBox="0 0 180 250"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={top} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fff4cd" />
          <stop offset="18%" stopColor="#ecd188" />
          <stop offset="40%" stopColor="#c39a3f" />
          <stop offset="56%" stopColor="#f6e6ad" />
          <stop offset="78%" stopColor="#b68b33" />
          <stop offset="100%" stopColor="#87611e" />
        </linearGradient>
        <linearGradient id={side} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#7f5a1b" />
          <stop offset="22%" stopColor="#c69c42" />
          <stop offset="50%" stopColor="#f8e9b8" />
          <stop offset="76%" stopColor="#c1973e" />
          <stop offset="100%" stopColor="#775416" />
        </linearGradient>
        <linearGradient id={fold} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#6d4e15" />
          <stop offset="55%" stopColor="#a87e2d" />
          <stop offset="100%" stopColor="#e3c67c" />
        </linearGradient>
        <linearGradient id={tail} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f0d996" />
          <stop offset="48%" stopColor="#c49b41" />
          <stop offset="100%" stopColor="#87611e" />
        </linearGradient>
      </defs>

      {/* back loop that wraps behind the card corner */}
      <path
        d="M118 -8 C84 -2 54 12 34 32 C16 50 6 74 8 100 L38 104 C38 82 46 62 62 48 C82 30 112 20 146 14 Z"
        fill={`url(#${fold})`}
        opacity="0.95"
      />

      {/* main ribbon sweeping across the corner and hanging down the left side */}
      <path
        d="M10 96 C6 118 8 144 14 170 L6 220 L26 206 L40 224 L46 180 C42 158 40 128 42 98 Z"
        fill={`url(#${side})`}
      />

      {/* twisted tail under the loop */}
      <path
        d="M14 170 C22 178 32 184 40 188 L38 224 L26 206 L6 220 Z"
        fill={`url(#${tail})`}
        opacity="0.9"
      />

      {/* front diagonal band across the upper-left corner */}
      <path
        d="M136 -10 C98 0 64 12 42 32 C24 48 12 70 10 96 L42 100 C44 80 54 62 68 48 C88 30 118 22 154 16 Z"
        fill={`url(#${top})`}
      />

      {/* fold shadow where the ribbon turns around the corner */}
      <path
        d="M10 96 L42 100 C44 112 44 124 40 136 C32 122 22 108 10 96 Z"
        fill="#6d4e15"
        opacity="0.42"
      />
      <path
        d="M68 48 L86 34 L78 58 L60 62 Z"
        fill="#7b5a1c"
        opacity="0.32"
      />

      {/* highlights */}
      <path
        d="M126 -4 C94 5 64 17 45 35 C28 51 17 70 14 92"
        fill="none"
        stroke="#fff7d8"
        strokeWidth="3"
        opacity="0.55"
        strokeLinecap="round"
      />
      <path
        d="M19 110 C15 132 16 154 20 174"
        fill="none"
        stroke="#fff7d8"
        strokeWidth="2.2"
        opacity="0.45"
        strokeLinecap="round"
      />
      <path
        d="M29 206 L26 218"
        fill="none"
        stroke="#fff7d8"
        strokeWidth="1.6"
        opacity="0.5"
        strokeLinecap="round"
      />
    </svg>
  )
})

export const BuntingArt = memo(function BuntingArt({ className = '' }) {
  const palette = [FOREST_MID, GOLD, IVORY, GOLD_LIGHT, FOREST, CREAM]
  const flags = Array.from({ length: 15 }, (_, index) => {
    const t = index / 14
    const x = 14 + t * 592
    const y = 8 + 64 * t * (1 - t)
    return { x, y, color: palette[index % palette.length] }
  })
  return (
    <svg
      className={`birthday-bunting ${className}`.trim()}
      viewBox="0 0 620 80"
      aria-hidden="true"
    >
      <path
        d="M4 8 Q310 40 616 8"
        fill="none"
        stroke="#9c7c34"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {flags.map((flag, index) => (
        <g
          key={index}
          className="birthday-bunting__flag"
          style={{ '--flag-delay': `${(index % 5) * 0.36}s` }}
        >
          <path
            d={`M${flag.x - 11} ${flag.y + 1} L${flag.x + 11} ${flag.y + 1} L${flag.x} ${flag.y + 28} Z`}
            fill={flag.color}
            stroke="rgba(120, 90, 28, 0.45)"
            strokeWidth="0.7"
          />
          <path
            d={`M${flag.x + 1} ${flag.y + 2} L${flag.x + 11} ${flag.y + 1} L${flag.x} ${flag.y + 28} Z`}
            fill="#000"
            opacity="0.12"
          />
          <path
            d={`M${flag.x - 8} ${flag.y + 3} L${flag.x - 2} ${flag.y + 3} L${flag.x - 4} ${flag.y + 12} Z`}
            fill="#fff"
            opacity="0.2"
          />
        </g>
      ))}
    </svg>
  )
})

export const AnniversaryMedalArt = memo(function AnniversaryMedalArt({ years = 0 }) {
  const gold = nextId('medal-gold')
  const inner = nextId('medal-inner')
  const ribbon = nextId('medal-ribbon')
  return (
    <svg
      className="birthday-anniversary-medal"
      viewBox="0 0 100 122"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gold} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fff4cd" />
          <stop offset="32%" stopColor="#e2c272" />
          <stop offset="62%" stopColor="#b98f35" />
          <stop offset="82%" stopColor="#f1dc98" />
          <stop offset="100%" stopColor="#87611e" />
        </linearGradient>
        <radialGradient id={inner} cx="38%" cy="32%" r="72%">
          <stop offset="0%" stopColor="#fff7d9" />
          <stop offset="55%" stopColor="#dcb964" />
          <stop offset="100%" stopColor="#9c7424" />
        </radialGradient>
        <linearGradient id={ribbon} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1e6a53" />
          <stop offset="55%" stopColor="#0d4634" />
          <stop offset="100%" stopColor="#073d2d" />
        </linearGradient>
      </defs>
      <path d="M32 58 L18 114 L36 104 L48 118 L54 66 Z" fill={`url(#${ribbon})`} />
      <path d="M54 66 L66 118 L78 104 L94 114 L76 58 Z" fill={`url(#${ribbon})`} />
      <path d="M34 58 L26 98 M70 58 L80 100" stroke="#c9a34d" strokeWidth="2" opacity="0.65" />
      <circle cx="50" cy="46" r="32" fill={`url(#${gold})`} stroke="#7e5b1b" strokeWidth="1.4" />
      <circle cx="50" cy="46" r="26" fill={`url(#${inner})`} stroke="#fff4cc" strokeWidth="1.2" opacity="0.95" />
      <circle cx="50" cy="46" r="22" fill="none" stroke="#8a6520" strokeWidth="0.8" opacity="0.6" />
      <text
        x="50"
        y="52"
        textAnchor="middle"
        fill="#0d4634"
        fontSize={years > 9 ? 21 : 25}
        fontWeight="800"
        fontFamily="system-ui, sans-serif"
      >
        {years || 1}
      </text>
      <text
        x="50"
        y="63"
        textAnchor="middle"
        fill="#0d4634"
        fontSize="7.5"
        fontWeight="800"
        letterSpacing="1.2"
        fontFamily="system-ui, sans-serif"
      >
        YEARS
      </text>
      <path
        d="M50 22l2.2 5.2 5.2 2.2-5.2 2.2L50 37l-2.2-5.4L42.6 29.4l5.2-2.2Z"
        fill="#fff6d8"
        opacity="0.9"
      />
    </svg>
  )
})

export const GiftBoxArt = memo(function GiftBoxArt({ className = '' }) {
  const box = nextId('gift-box')
  const lid = nextId('gift-lid')
  const ribbon = nextId('gift-ribbon')
  return (
    <svg
      className={`birthday-art birthday-art--gift ${className}`.trim()}
      viewBox="0 0 96 96"
      role="img"
      aria-label="Birthday gift box"
    >
      <defs>
        <linearGradient id={box} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFDF6" />
          <stop offset="60%" stopColor="#F4EAD0" />
          <stop offset="100%" stopColor="#E4D4AC" />
        </linearGradient>
        <linearGradient id={lid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#2C6B54" />
          <stop offset="55%" stopColor="#195541" />
          <stop offset="100%" stopColor="#073D2D" />
        </linearGradient>
        <linearGradient id={ribbon} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F4E7BA" />
          <stop offset="45%" stopColor="#C9A34D" />
          <stop offset="100%" stopColor="#96752E" />
        </linearGradient>
      </defs>

      <ellipse cx="48" cy="86" rx="34" ry="6" fill="#0b2b21" opacity="0.18" />

      {/* Box body */}
      <rect x="18" y="40" width="60" height="42" rx="6" fill={`url(#${box})`} stroke="#D9C69B" strokeWidth="1.2" />
      {/* Green vertical ribbon on the body */}
      <rect x="42" y="40" width="12" height="42" fill={`url(#${ribbon})`} opacity="0.95" />
      <rect x="18" y="66" width="60" height="5" fill={`url(#${ribbon})`} opacity="0.55" />

      {/* Lid */}
      <rect x="12" y="28" width="72" height="15" rx="5" fill={`url(#${lid})`} stroke="#0b3a2c" strokeWidth="1" />
      <rect x="42" y="28" width="12" height="15" fill={`url(#${ribbon})`} />
      <rect x="12" y="31" width="72" height="2" fill="#FFF7DE" opacity="0.35" />

      {/* Bow */}
      <path d="M48 28c-8-11-20-12-22-4-1.6 6 7 9 22 4Z" fill={`url(#${ribbon})`} stroke="#96752E" strokeWidth="0.9" />
      <path d="M48 28c8-11 20-12 22-4 1.6 6-7 9-22 4Z" fill={`url(#${ribbon})`} stroke="#96752E" strokeWidth="0.9" />
      <circle cx="48" cy="28" r="5" fill="#F4E7BA" stroke="#96752E" strokeWidth="1" />

      {/* Sparkles */}
      <path d="M12 12l1.8 4.2L18 18l-4.2 1.8L12 24l-1.8-4.2L6 18l4.2-1.8Z" fill={GOLD} opacity="0.85" />
      <circle cx="78" cy="12" r="2.2" fill={GOLD_LIGHT} />
      <circle cx="86" cy="52" r="1.7" fill={GOLD} />
    </svg>
  )
})

export const SparkleIcon = memo(function SparkleIcon({ className = '' }) {
  return (
    <svg className={`birthday-sparkle-icon ${className}`.trim()} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 1.6l2.5 7 7 2.5-7 2.5-2.5 7-2.5-7-7-2.5 7-2.5Z"
        fill="currentColor"
      />
    </svg>
  )
})

export const GiftIcon = memo(function GiftIcon({ className = '' }) {
  return (
    <svg className={`birthday-sparkle-icon ${className}`.trim()} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M3 9h18v3H3V9Zm1 4h16v8H4v-8Zm6-4c-1.6 0-3-1-3-2.3C7 5.5 8.1 5 9.2 5c1.6 0 2.8 1.6 2.8 3.2V9H10Zm4 0h-1V8.2C13 6.6 14.2 5 15.8 5c1.1 0 2.2.5 2.2 1.7C18 8 16.6 9 15 9Zm-4 0v12h2V9h-2Z"
        fill="currentColor"
      />
    </svg>
  )
})

export const CakeSmallIcon = memo(function CakeSmallIcon({ className = '' }) {
  return (
    <svg className={`birthday-sparkle-icon ${className}`.trim()} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M4 20v-7.2c0-1 .7-1.8 1.6-1.9l.4-.1V9h12v1.8l.4.1c.9.1 1.6.9 1.6 1.9V20H4Zm2.9-11V7.4c0-.5.4-.9.9-.9h.9c.5 0 .9.4.9.9V9h2.8V7.4c0-.5.4-.9.9-.9h.9c.5 0 .9.4.9.9V9H4.9V9Z"
        fill="currentColor"
      />
      <path d="M8 2.5c.8 1 1.2 1.6 1.2 2.1a1.2 1.2 0 0 1-2.4 0c0-.5.4-1.1 1.2-2.1Zm4-.5c.8 1 1.2 1.6 1.2 2.1a1.2 1.2 0 0 1-2.4 0c0-.5.4-1.1 1.2-2.1Zm4 .5c.8 1 1.2 1.6 1.2 2.1a1.2 1.2 0 0 1-2.4 0c0-.5.4-1.1 1.2-2.1Z" fill="currentColor" />
    </svg>
  )
})

export const ExternalSocialMark = memo(function ExternalSocialMark({ network }) {
  const paths = {
    LinkedIn:
      'M5.2 8.6H2.1V22h3.1V8.6ZM3.7 2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6ZM22 14.3c0-4-2.1-5.9-4.9-5.9a4.2 4.2 0 0 0-3.8 2.1V8.6h-3V22h3.1v-6.6c0-1.8.3-3.6 2.6-3.6s2.3 2.1 2.3 3.7V22h3.1l.6-7.7Z',
    Facebook:
      'M14.1 22v-9h3l.5-3.5h-3.5V7.2c0-1 .3-1.7 1.8-1.7h1.1V2.4c-.3 0-1.5-.1-2.9-.1-2.9 0-4.9 1.8-4.9 5v2.2H6.8V13H10v9h4.1Z',
    X: 'M18.9 2H22l-6.8 7.8L23.2 22h-6.3L12 14.6 5.6 22H2.4l7.3-8.4L1.8 2h6.5l4.5 6.8L18.9 2Zm-1.1 17.8h1.7L7.3 4.1H5.5l12.3 15.7Z',
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={paths[network]} />
    </svg>
  )
})
