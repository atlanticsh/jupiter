import { createFileRoute } from '@tanstack/react-router'
import * as m from '#/paraglide/messages.js'

import { Hero } from '#/components/sections/Hero'
import Header from '#/components/Header'

export const Route = createFileRoute('/')({
  head: () => ({
    meta: [
      { title: m.meta_title() },
      { name: 'description', content: m.meta_description() },
    ],
  }),
  component: LandingPage,
})

function LandingPage() {

  return (
    <div className="max-w-6xl relative min-h-screen overflow-x-clip">
      {/* Ambient depth: the product's own artwork, defocused */}
      {/*
        <div aria-hidden className="pointer-events-none fixed inset-0 z-0">
          <img
            src={heroImage}
            alt=""
            className="lp-bokeh h-full w-full scale-125 object-cover opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#05070d]/40 via-[#05070d]/78 to-[#05070d]" />
        </div>
      */}

      <Header />


      <main id="top" className="relative z-10">
      {/* Hero */}
        <Hero />


      </main>

      <footer className="relative z-10 border-t border-white/[0.06]">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 text-[13px] text-[#f4f5fb]/35 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span className="flex items-center gap-2.5">
            <span className="size-1.5 rounded-full bg-[#8b7cff]" />
            <span className="font-medium text-[#f4f5fb]/65">jupiter</span>
            <span>© {new Date().getFullYear()}</span>
          </span>
          <p>{m.footer_tagline()}</p>
        </div>
      </footer>
    </div>
  )
}
