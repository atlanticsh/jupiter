import { Code2, Mic, PhoneOff, Video } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import type { ReactNode } from 'react'

import { Avatar, AvatarFallback } from '#/components/ui/avatar'
import { Badge } from '#/components/ui/badge'
import { Card, CardContent } from '#/components/ui/card'
import { cn } from '#/lib/utils'

export type PeerVisual = 'alex' | 'mobile' | 'audio' | 'screen' | 'maya'
type DeviceAngle = 'left' | 'center' | 'right'

type PeerDeviceProps = {
  visual: PeerVisual
  status?: 'joined' | 'sharing'
  delay?: number
  className?: string
  angle?: DeviceAngle
}

const deviceAngles: Record<DeviceAngle, string> = {
  left: '[transform:perspective(880px)_rotateX(-1.5deg)_rotateY(8deg)_rotateZ(-0.5deg)]',
  center: '[transform:perspective(880px)_rotateX(-1.5deg)_rotateY(0deg)]',
  right: '[transform:perspective(880px)_rotateX(-1.5deg)_rotateY(-8deg)_rotateZ(0.5deg)]',
}

export function PeerDevice({
  visual,
  status = 'joined',
  delay = 0,
  className,
  angle = 'center',
}: PeerDeviceProps) {
  const reducedMotion = useReducedMotion()
  const isMobile = visual === 'mobile'
  const isScreenShare = visual === 'screen'

  return (
    <motion.article
      initial={reducedMotion ? false : { opacity: 0, y: 26, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{
        duration: 0.62,
        delay,
        ease: [0.22, 1, 0.36, 1],
      }}
      className={cn('z-20 flex flex-col items-center', className)}
      aria-label={`${peerName(visual)}, ${status === 'joined' ? 'entrou na sala' : 'compartilhando a tela'}`}
    >
      <motion.div
        whileHover={reducedMotion ? undefined : { y: -6 }}
        transition={{ type: 'spring', stiffness: 320, damping: 23 }}
        className="relative w-full pb-[23%] [transform-style:preserve-3d]"
      >
        <div
          aria-hidden
          className={cn(
            'absolute right-[3%] bottom-[-4%] left-[3%] h-[17%] rounded-[50%] bg-black/20 blur-[7px] [transform:rotateX(72deg)_translateZ(-30px)]',
            isMobile && 'right-[-6%] left-[-6%] h-[11%]',
          )}
        />

        <div
          className={cn(
            'relative w-full [transform-style:preserve-3d]',
            deviceAngles[angle],
            isMobile && 'mx-auto w-[72%]',
          )}
        >
          <div
            aria-hidden
            className="absolute inset-[2%] translate-x-[5%] translate-y-[5%] rounded-[12%] border border-black/10 bg-[#c8c7c1] shadow-[0_22px_26px_-18px_rgba(35,32,28,0.5)] [transform:translateZ(-18px)]"
          />

          <div
            aria-hidden
            className="absolute top-[8%] right-[-4.5%] bottom-[9%] w-[7%] bg-gradient-to-r from-[#d8d7d1] to-[#aaa9a3] [clip-path:polygon(0_0,100%_5%,100%_95%,0_100%)] [transform:translateZ(-8px)]"
          />

          <div
            aria-hidden
            className="absolute right-[5%] bottom-[-4.5%] left-[7%] h-[8%] bg-gradient-to-b from-[#d1d0ca] to-[#aaa9a3] [clip-path:polygon(0_0,100%_0,95%_100%,5%_100%)] [transform:translateZ(-7px)]"
          />

          <Card
            className={cn(
              'relative gap-0 overflow-visible rounded-[12%] border border-white bg-gradient-to-br from-white via-[#f6f5f1] to-[#d8d7d2] p-[5%] shadow-[inset_-4px_-4px_9px_rgba(110,107,99,0.12),inset_3px_3px_6px_rgba(255,255,255,0.9),0_18px_28px_-18px_rgba(35,32,28,0.46)] ring-1 ring-black/[0.13] [transform:translateZ(9px)]',
              isMobile && 'rounded-[16%] p-[6%]',
            )}
          >
            <div
              aria-hidden
              className="pointer-events-none absolute inset-[3%] z-20 rounded-[10%] bg-gradient-to-br from-white/40 via-transparent to-transparent"
            />
            <CardContent className="relative overflow-hidden rounded-[9%] bg-[#181917] p-0 ring-1 ring-black/45">
              <div
                className={cn(
                  'relative aspect-[1.22/1] overflow-hidden',
                  isMobile && 'aspect-[0.58/1]',
                  isScreenShare && 'aspect-[1.48/1]',
                )}
              >
                <PeerScreen visual={visual} />
              </div>
            </CardContent>
          </Card>

          <div
            aria-hidden
            className={cn(
              'absolute bottom-[-18%] left-1/2 z-[-1] h-[20%] w-[22%] -translate-x-1/2 rounded-b-[18%] border-x border-black/10 bg-gradient-to-r from-[#c5c4be] via-[#f4f3ef] to-[#b8b7b1] shadow-[inset_0_5px_5px_rgba(0,0,0,0.06)] [transform:translateZ(-5px)]',
              isMobile && 'bottom-[-10%] h-[11%] w-[28%]',
            )}
          />
        </div>

        <DeviceDock compact={isMobile} />
      </motion.div>

      <Badge
        variant="outline"
        className="mt-[1%] h-auto gap-1.5 rounded-full border-black/[0.07] bg-white/72 px-2 py-1 text-[clamp(0.42rem,0.72vw,0.62rem)] font-normal text-[#76736c] shadow-[0_5px_14px_-10px_rgba(0,0,0,0.4)] backdrop-blur"
      >
        <span
          className={cn(
            'size-1.5 rounded-full bg-[#76c759] shadow-[0_0_0_2px_rgba(118,199,89,0.12)]',
            status === 'sharing' &&
              'bg-[#ff795f] shadow-[0_0_0_2px_rgba(255,121,95,0.12)]',
          )}
        />
        {status === 'joined' ? 'Entrou' : 'Compartilhando'}
      </Badge>
    </motion.article>
  )
}

function DeviceDock({ compact }: { compact: boolean }) {
  return (
    <div
      aria-hidden
      className={cn(
        'absolute right-[4%] bottom-0 left-[4%] h-[17%] [perspective:420px] [transform-style:preserve-3d]',
        compact && 'right-[10%] left-[10%] h-[12%]',
      )}
    >
      <div className="absolute inset-0 rounded-[18%] border border-white bg-gradient-to-b from-[#fbfaf7] via-[#e8e7e2] to-[#c8c7c1] shadow-[0_14px_18px_-12px_rgba(34,31,27,0.5)] ring-1 ring-black/10 [transform:rotateX(58deg)_translateZ(7px)]">
        <div className="absolute inset-x-[18%] top-[12%] h-[32%] rounded-full bg-white/90 shadow-inner" />
      </div>
      <div className="absolute right-[5%] bottom-[-7%] left-[5%] h-[35%] rounded-b-[36%] border-x border-b border-black/10 bg-gradient-to-b from-[#dad9d3] to-[#b9b8b2] [transform:translateZ(-4px)]" />
    </div>
  )
}

function PeerScreen({ visual }: { visual: PeerVisual }) {
  switch (visual) {
    case 'alex':
      return <Portrait initials="AL" tone="cool" />
    case 'maya':
      return <Portrait initials="MA" tone="warm" />
    case 'mobile':
      return <MobileCall />
    case 'audio':
      return <AudioWave />
    case 'screen':
      return <ScreenShare />
  }
}

function Portrait({
  initials,
  tone,
}: {
  initials: string
  tone: 'cool' | 'warm'
}) {
  return (
    <div
      className={cn(
        'absolute inset-0 grid place-items-center bg-[radial-gradient(circle_at_50%_45%,#303431_0%,#171917_44%,#10110f_100%)]',
        tone === 'warm' &&
          'bg-[radial-gradient(circle_at_50%_43%,#40302e_0%,#211b1a_43%,#11100f_100%)]',
      )}
    >
      <div className="absolute inset-0 opacity-20 [background-image:linear-gradient(rgba(255,255,255,.08)_1px,transparent_1px)] [background-size:100%_3px]" />
      <Avatar className="size-[44%] border border-white/20 shadow-[0_10px_28px_rgba(0,0,0,0.45)]">
        <AvatarFallback
          className={cn(
            'bg-gradient-to-br from-[#b7c7c5] via-[#768683] to-[#303a39] text-[clamp(0.5rem,1.25vw,1rem)] font-semibold text-white',
            tone === 'warm' &&
              'from-[#d1aaa0] via-[#9a6c65] to-[#493334]',
          )}
        >
          {initials}
        </AvatarFallback>
      </Avatar>
    </div>
  )
}

function MobileCall() {
  return (
    <div className="absolute inset-0 overflow-hidden bg-gradient-to-b from-[#9eb9c0] via-[#6e8c8b] to-[#1b2928]">
      <svg
        viewBox="0 0 100 180"
        preserveAspectRatio="none"
        className="absolute inset-0 size-full"
        aria-hidden="true"
      >
        <path d="M0 92 L30 60 L53 88 L73 51 L100 90 V180 H0Z" fill="#304e4d" />
        <path d="M0 115 L28 87 L48 111 L68 83 L100 117 V180 H0Z" fill="#1e3735" />
        <path d="M0 139 C22 128 37 146 59 135 C78 126 85 139 100 129 V180 H0Z" fill="#142523" />
      </svg>
      <div className="absolute inset-x-0 top-0 h-[8%] bg-gradient-to-b from-black/35 to-transparent" />
      <div className="absolute top-[4%] left-1/2 h-[2.6%] w-[30%] -translate-x-1/2 rounded-full bg-black/75" />
      <div className="absolute inset-x-[12%] top-[46%] text-center text-white/95">
        <p className="text-[clamp(0.34rem,0.6vw,0.5rem)] font-medium">Jupiter room</p>
        <p className="mt-0.5 text-[clamp(0.26rem,0.45vw,0.38rem)] text-white/60">conectado</p>
      </div>
      <div className="absolute inset-x-[10%] bottom-[7%] flex items-center justify-center gap-[8%]">
        <CallButton><Mic /></CallButton>
        <CallButton><Video /></CallButton>
        <CallButton destructive><PhoneOff /></CallButton>
      </div>
    </div>
  )
}

function CallButton({
  destructive,
  children,
}: {
  destructive?: boolean
  children: ReactNode
}) {
  return (
    <span
      className={cn(
        'grid size-[clamp(0.65rem,1.5vw,1.1rem)] place-items-center rounded-full bg-black/45 text-white backdrop-blur [&_svg]:size-[45%]',
        destructive && 'bg-[#ed6254]',
      )}
    >
      {children}
    </span>
  )
}

function AudioWave() {
  const reducedMotion = useReducedMotion()
  const bars = [7, 13, 8, 20, 15, 26, 10, 17, 24, 12, 19, 9, 15, 7, 11, 5]

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(circle_at_center,#252724_0%,#171815_60%,#11120f_100%)]">
      <div className="absolute inset-x-[8%] top-1/2 h-px bg-white/20" />
      <div className="relative flex h-1/2 items-center gap-[2.2%]">
        {bars.map((height, index) => (
          <motion.span
            key={`${height}-${index}`}
            className="w-px rounded-full bg-white/85"
            style={{ height: `${height * 2.2}%` }}
            animate={reducedMotion ? undefined : { scaleY: [0.72, 1, 0.76] }}
            transition={{
              duration: 1.1 + (index % 4) * 0.18,
              delay: index * 0.04,
              repeat: Infinity,
              repeatType: 'mirror',
            }}
          />
        ))}
      </div>
    </div>
  )
}

function ScreenShare() {
  return (
    <div className="absolute inset-0 flex bg-[#111412] text-white">
      <aside className="flex w-[19%] flex-col gap-[8%] border-r border-white/5 bg-[#151916] p-[5%_3%]">
        <Code2 className="size-[24%] text-[#ff826d]" />
        {[55, 78, 46, 66, 40].map((width, index) => (
          <span
            key={`${width}-${index}`}
            className="h-px rounded-full bg-white/15"
            style={{ width: `${width}%` }}
          />
        ))}
      </aside>
      <div className="w-[53%] p-[6%_5%]">
        {[72, 43, 86, 58, 78, 36, 64].map((width, index) => (
          <div key={`${width}-${index}`} className="mb-[5%] flex gap-[4%]">
            <span className="w-[8%] font-mono text-[clamp(0.18rem,0.36vw,0.3rem)] text-white/18">
              {index + 1}
            </span>
            <span
              className={cn(
                'mt-[3%] h-px rounded-full bg-[#9db3aa]/40',
                index === 2 && 'bg-[#ff826d]/55',
              )}
              style={{ width: `${width}%` }}
            />
          </div>
        ))}
      </div>
      <div className="m-[5%_4%_5%_0] flex-1 overflow-hidden rounded-[4%] bg-[#f1f3ef] p-[5%] shadow-lg">
        <div className="h-[11%] rounded-full bg-[#d8ddd8]" />
        <div className="mt-[9%] h-[38%] rounded-[5%] bg-gradient-to-br from-[#cbded9] to-[#738e87]" />
        <div className="mt-[8%] h-px w-[80%] bg-[#bdc3bd]" />
        <div className="mt-[7%] h-px w-[55%] bg-[#d0d4cf]" />
      </div>
    </div>
  )
}

function peerName(visual: PeerVisual) {
  switch (visual) {
    case 'alex':
      return 'Alex'
    case 'maya':
      return 'Maya'
    case 'mobile':
      return 'Peer móvel'
    case 'audio':
      return 'Peer de áudio'
    case 'screen':
      return 'Peer compartilhando a tela'
  }
}
