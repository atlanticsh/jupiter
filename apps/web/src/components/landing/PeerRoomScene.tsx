import { Network } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'

import { Button } from '#/components/ui/button'
import { NetworkLines } from '#/components/landing/NetworkLines'
import { PeerDevice } from '#/components/landing/PeerDevice'
import { RoomShareCard } from '#/components/landing/RoomShareCard'

const roomUrl = 'jupiter.app/room/nebula'

export function PeerRoomScene() {
  return (
    <main className="relative min-h-svh overflow-hidden bg-[#f7f6f3] text-[#1d1c19] [color-scheme:light]">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_70%_16%,rgba(255,255,255,0.98),transparent_28%),radial-gradient(circle_at_32%_62%,rgba(255,255,255,0.8),transparent_42%)]"
      />

      <DesktopScene />
      <MobileScene />
    </main>
  )
}

function DesktopScene() {
  return (
    <section
      aria-label="Sala Jupiter com cinco peers conectados"
      className="relative mx-auto hidden max-w-[1180px] md:block [perspective:1200px] [transform-style:preserve-3d]"
      style={{
        width: 'min(100vw, calc((100svh - 8px) * 1.24))',
        aspectRatio: '1.24 / 1',
      }}
    >
      <GridFloor />
      <div className="absolute inset-0 z-10 [transform:rotateX(3deg)_translateZ(-18px)] [transform-origin:50%_72%]">
        <NetworkLines />
      </div>

      <div className="absolute top-[8.5%] left-[47%] z-30 w-[39%]">
        <RoomShareCard shareUrl={roomUrl} />
      </div>

      <SignalHub className="absolute top-[36%] left-[59%] z-40 w-[7%] -translate-x-1/2" />

      <PeerDevice
        visual="alex"
        angle="left"
        delay={0.72}
        className="absolute bottom-[15%] left-[7%] w-[14.5%]"
      />
      <PeerDevice
        visual="mobile"
        angle="left"
        delay={0.82}
        className="absolute bottom-[9%] left-[25%] w-[10%]"
      />
      <PeerDevice
        visual="audio"
        angle="center"
        delay={0.92}
        className="absolute bottom-[5%] left-[40.5%] w-[15.5%]"
      />
      <PeerDevice
        visual="screen"
        status="sharing"
        angle="right"
        delay={1.02}
        className="absolute bottom-[0.5%] left-[59%] w-[21.5%]"
      />
      <PeerDevice
        visual="maya"
        angle="right"
        delay={1.12}
        className="absolute right-[4%] bottom-[-1.5%] w-[14.5%]"
      />
    </section>
  )
}

function MobileScene() {
  return (
    <section
      aria-label="Sala Jupiter com cinco peers conectados"
      className="relative z-10 mx-auto flex min-h-svh max-w-md flex-col items-center px-5 pt-10 pb-14 md:hidden"
    >
      <div className="w-full">
        <RoomShareCard shareUrl={roomUrl} />
      </div>

      <div className="relative flex h-28 w-full justify-center">
        <span className="absolute top-0 bottom-0 left-1/2 border-l border-dashed border-[#ff826d]/60" />
        <SignalHub className="relative z-10 mt-9 w-14" />
      </div>

      <div className="grid w-full grid-cols-2 items-end justify-items-center gap-x-5 gap-y-10">
        <PeerDevice visual="alex" angle="left" delay={0.45} className="w-full max-w-32" />
        <PeerDevice visual="mobile" angle="right" delay={0.52} className="w-20" />
        <PeerDevice visual="audio" delay={0.59} className="w-full max-w-32" />
        <PeerDevice visual="maya" angle="right" delay={0.66} className="w-full max-w-32" />
        <PeerDevice
          visual="screen"
          status="sharing"
          angle="left"
          delay={0.73}
          className="col-span-2 w-full max-w-52"
        />
      </div>

    </section>
  )
}

function GridFloor() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-[-18%] top-[30%] bottom-[-12%] z-0 opacity-65 [mask-image:radial-gradient(ellipse_at_center,black_18%,transparent_73%)]"
      style={{ perspective: '820px', transformStyle: 'preserve-3d' }}
    >
      <div
        className="absolute inset-[-15%] origin-top"
        style={{
          transform: 'rotateX(66deg) rotateZ(-3deg) translateZ(-55px)',
          backgroundImage:
            'linear-gradient(rgba(72, 69, 62, 0.09) 1px, transparent 1px), linear-gradient(90deg, rgba(72, 69, 62, 0.09) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />
    </div>
  )
}

function SignalHub({ className }: { className?: string }) {
  const reducedMotion = useReducedMotion()

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, scale: 0.75 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ delay: 0.45, type: 'spring', stiffness: 280, damping: 18 }}
      className={className}
    >
      <motion.div
        animate={reducedMotion ? undefined : { y: [0, -3, 0] }}
        transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
        className="relative [perspective:520px] [transform-style:preserve-3d]"
      >
        <div
          aria-hidden
          className="absolute inset-0 translate-x-[7%] translate-y-[16%] rounded-[24%] border border-black/15 bg-[#0d0d0c] [transform:translateZ(-14px)]"
        />
        <Button
          type="button"
          size="icon"
          aria-label="Hub de sinalização entre peers"
          className="relative aspect-[1.7/1] h-auto w-full cursor-default rounded-[24%] border border-white/10 bg-gradient-to-br from-[#2d2d2a] to-[#11110f] text-white shadow-[inset_1px_1px_0_rgba(255,255,255,0.12),0_16px_22px_-12px_rgba(20,18,16,0.56)] [transform:rotateX(-5deg)_rotateY(-8deg)_translateZ(8px)] hover:bg-[#1c1c1a]"
        >
          <Network className="size-[38%]" strokeWidth={1.7} />
        </Button>
      </motion.div>
    </motion.div>
  )
}
