import { ArrowRight } from 'lucide-react'
import { Link } from '@tanstack/react-router'

import { Button } from '#/components/ui/button'
import * as m from '#/paraglide/messages.js'

export function CtaSection() {
  return (
    <section>
      <div className="container mx-auto max-w-5xl px-6 py-24 text-center sm:px-8">
        <h2 className="mx-auto max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">
          Private communication, made simple.
        </h2>
        <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
          Create a room, invite your people, and connect privately — voice and
          screen, with no distractions.
        </p>

        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button size="lg" render={<Link to="/chat" />}>
            {m.hero_create()}
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </Button>
          <Button size="lg" variant="outline" render={<Link to="/chat" />}>
            {m.session_join_room()}
          </Button>
        </div>
      </div>
    </section>
  )
}
