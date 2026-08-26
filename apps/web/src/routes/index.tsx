import { createFileRoute } from '@tanstack/react-router'
import * as m from '#/paraglide/messages.js'

import Header from '#/components/Header'
import Footer from '#/components/Footer'
import { Hero } from '#/components/sections/Hero'
import { Features } from '#/components/sections/Features'
import { DirectByDesign } from '#/components/sections/DirectByDesign'
import { VoiceScreen } from '#/components/sections/VoiceScreen'
import { PrivateRooms } from '#/components/sections/PrivateRooms'
import { HowItWorks } from '#/components/sections/HowItWorks'
import { BuiltForYou } from '#/components/sections/BuiltForYou'
import { CtaSection } from '#/components/sections/CtaSection'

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
    <div className="flex min-h-dvh w-full flex-col">
      <Header />

      <main className="flex w-full flex-1 flex-col pt-16">
        {/* Hero */}
        <Hero />

        {/* Feature highlights */}
        <Features />

        {/* Alternating feature sections */}
        <DirectByDesign />
        <VoiceScreen />
        <PrivateRooms />

        {/* How it works */}
        <HowItWorks />

        {/* Cross-platform */}
        <BuiltForYou />

        {/* Bottom call to action */}
        <CtaSection />
      </main>

      <Footer />
    </div>
  )
}
