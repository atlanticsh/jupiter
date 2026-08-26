import { Check, Copy } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'

import { Button } from '#/components/ui/button'
import { Card, CardContent } from '#/components/ui/card'
import { Input } from '#/components/ui/input'

type RoomShareCardProps = {
  shareUrl: string
}

export function RoomShareCard({ shareUrl }: RoomShareCardProps) {
  const reducedMotion = useReducedMotion()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return

    const timeout = window.setTimeout(() => setCopied(false), 1800)
    return () => window.clearTimeout(timeout)
  }, [copied])

  async function copyRoomLink() {
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: -22, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      className="relative w-full [perspective:1000px]"
    >
      <div className="relative [transform:rotateX(-2.5deg)_rotateY(-7deg)] [transform-style:preserve-3d]">
        <div
          aria-hidden
          className="absolute inset-x-1 top-2 h-full translate-x-2 translate-y-3 rounded-[1.55rem] border border-black/[0.09] bg-[#d7d5cf]/75 shadow-[0_28px_34px_-22px_rgba(37,33,28,0.32)] [transform:translateZ(-28px)]"
        />

        <div
          aria-hidden
          className="absolute top-[9%] right-[-2.2%] bottom-[7%] w-[3.5%] rounded-r-xl border-r border-black/10 bg-gradient-to-r from-[#eeeDE8] to-[#c5c3bd] [transform:translateZ(-12px)]"
        />

        <div
          aria-hidden
          className="absolute right-[4%] bottom-[-5%] left-[5%] h-[8%] rounded-b-2xl border-b border-black/10 bg-gradient-to-b from-[#e0ded8] to-[#c4c2bc] [transform:translateZ(-11px)]"
        />

        <Card className="relative gap-0 overflow-visible rounded-[1.55rem] border border-white/90 bg-white/72 py-0 text-[#1d1c19] shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_24px_60px_-34px_rgba(45,41,34,0.34)] ring-1 ring-black/[0.07] backdrop-blur-2xl [transform:translateZ(18px)]">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-[1.55rem] bg-gradient-to-br from-white/55 via-transparent to-[#d6d3cc]/10"
          />
          <CardContent className="relative px-5 py-5 sm:px-7 sm:py-6">
            <div className="text-center">
              <p className="text-[clamp(1rem,1.8vw,1.4rem)] leading-tight font-semibold tracking-[-0.045em]">
                Sua sala está pronta
              </p>
              <p className="mt-1.5 text-[clamp(0.63rem,0.9vw,0.76rem)] text-[#8c8982]">
                Compartilhe o link para convidar outros peers.
              </p>
            </div>

            <div className="relative mt-4">
              <Input
                readOnly
                aria-label="Link da sala"
                value={shareUrl}
                className="h-10 rounded-xl border-black/[0.06] bg-[#f8f7f4]/85 pr-24 pl-4 font-mono text-[10px] tracking-[-0.01em] text-[#817e77] shadow-inner shadow-black/[0.025] selection:bg-[#ff826d]/20 focus-visible:border-black/10 focus-visible:ring-0 sm:h-11 sm:text-[11px]"
              />
              <Button
                type="button"
                onClick={copyRoomLink}
                aria-label={copied ? 'Link copiado' : 'Copiar link da sala'}
                className="absolute top-1 right-1 h-8 cursor-pointer gap-1.5 rounded-[0.6rem] bg-[#1d1d1b] px-3 text-[10px] font-medium text-white shadow-[0_7px_15px_-7px_rgba(0,0,0,0.7)] hover:bg-black sm:h-9 sm:px-3.5 sm:text-[11px]"
              >
                {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
                {copied ? 'Copiado' : 'Copiar'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </motion.div>
  )
}
