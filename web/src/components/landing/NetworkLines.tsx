import { motion, useReducedMotion } from 'motion/react'

const routes = [
  'M 615 275 C 560 295 480 290 425 310 S 245 335 140 450',
  'M 615 275 C 560 312 430 304 365 330 S 315 390 305 455',
  'M 615 275 C 585 325 525 335 500 380 L 480 455',
  'M 615 275 C 610 335 645 345 695 370 L 705 460',
  'M 615 275 C 705 294 810 305 865 360 L 900 465',
]

export function NetworkLines() {
  const reducedMotion = useReducedMotion()

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 1000 700"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 z-10 size-full overflow-visible"
    >
      <defs>
        <filter id="route-glow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <motion.path
        d="M 615 275 C 615 255 625 235 650 215"
        fill="none"
        stroke="#ff826d"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeDasharray="5 5"
        initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 0.74 }}
        transition={{ duration: 0.75, delay: 0.35, ease: 'easeOut' }}
      />

      {routes.map((route, index) => (
        <g key={route}>
          <motion.path
            d={route}
            fill="none"
            stroke="#ff826d"
            strokeWidth="1.25"
            strokeLinecap="round"
            strokeDasharray="5 5"
            initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 0.65 }}
            transition={{
              duration: 1.05,
              delay: 0.45 + index * 0.1,
              ease: [0.22, 1, 0.36, 1],
            }}
          />

          {!reducedMotion ? (
            <motion.path
              d={route}
              fill="none"
              stroke="#ff6f57"
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray="2 28"
              filter="url(#route-glow)"
              initial={{ strokeDashoffset: 0, opacity: 0 }}
              animate={{ strokeDashoffset: -90, opacity: [0, 0.7, 0.7, 0] }}
              transition={{
                strokeDashoffset: {
                  duration: 2.6,
                  delay: 1 + index * 0.16,
                  repeat: Infinity,
                  ease: 'linear',
                },
                opacity: {
                  duration: 2.6,
                  delay: 1 + index * 0.16,
                  repeat: Infinity,
                  times: [0, 0.12, 0.82, 1],
                },
              }}
            />
          ) : null}
        </g>
      ))}
    </svg>
  )
}
