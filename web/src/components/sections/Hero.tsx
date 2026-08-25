import { ArrowRight } from 'lucide-react'
import { motion } from 'motion/react'
import { useState } from 'react'

import { Button } from '#/components/ui/button'
import * as m from '#/paraglide/messages.js'
import { Badge } from '#/components/ui/badge'

const rise = {
  hidden: { opacity: 0, y: 22 },
  show: { opacity: 1, y: 0 },
}

export function Hero() {
  const [isCreating] = useState(false)
  const [error] = useState<string | null>(null)

  return (
    <section className="mx-auto flex min-h-svh max-w-7xl items-center justify-between px-5">
      <div className='flex items-start justify-center gap-5'>
        <div>
          {/*<motion.div
            variants={rise}
            initial="hidden"
            animate="show"
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          >

            <Badge variant={"outline"} className='lowercase font-mono gap-3'>
              <span className="relative flex size-1.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#77ded0] opacity-70" />
                <span className="relative inline-flex size-1.5 rounded-full bg-[#77ded0]" />
              </span>

              {m.hero_badge()}
            </Badge>
          </motion.div>*/}

          <motion.h1
            variants={rise}
            initial="hidden"
            animate="show"
            transition={{
              duration: 0.65,
              delay: 0.08,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="text-5xl max-w-md text-left  font-semibold"
          >
            {m.hero_title()}
          </motion.h1>

          <motion.div
            variants={rise}
            initial="hidden"
            animate="show"
            transition={{
              duration: 0.65,
              delay: 0.24,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="mt-9 flex flex-col gap-3 sm:flex-row"
          >
            <Button
            disabled={isCreating}
              size={"lg"}
              variant={"default"}
            >
              {isCreating ? m.hero_preparing() : m.hero_create()}
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Button>
            <Button
            variant="outline"
            size={"lg"}
              onClick={() =>
                document
                  .getElementById('entrar')
                  ?.scrollIntoView({ behavior: 'smooth' })
              }
            >
              {m.hero_have_code()}
            </Button>
          </motion.div>

        </div>
          <motion.p
            variants={rise}
            initial="hidden"
            animate="show"
            transition={{
              duration: 0.65,
              delay: 0.16,
              ease: [0.22, 1, 0.36, 1],
            }}
            className="mt-6 max-w-lg text-left text-lg leading-8 text-muted-foreground"
          >
            {m.hero_description()}
          </motion.p>



          {error ? (
            <p role="alert" className="mt-5 text-sm text-[#ff9b9b]">
              {error}
            </p>
          ) : null}
        </div>
    </section>
  )
}
