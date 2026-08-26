import { Lock, MonitorUp, Users, Wifi } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

interface Feature {
  icon: LucideIcon
  title: string
  description: string
}

const FEATURES: Feature[] = [
  {
    icon: Wifi,
    title: 'Peer-to-peer',
    description: 'Direct connections between devices.',
  },
  {
    icon: MonitorUp,
    title: 'Voice + screen',
    description: 'High quality voice calls and screen streaming.',
  },
  {
    icon: Lock,
    title: 'Private rooms',
    description: 'Encrypted by default. Your conversations stay private.',
  },
  {
    icon: Users,
    title: 'Small rooms',
    description: 'Focused rooms for distraction-free sessions.',
  },
]

export function Features() {
  return (
    <section className="border-b">
      <div className="container mx-auto max-w-5xl px-6 py-20 sm:px-8">
        <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((feature) => (
            <div key={feature.title} className="flex flex-col gap-3">
              <feature.icon className="size-5 text-muted-foreground" aria-hidden />
              <h3 className="text-sm font-semibold">{feature.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {feature.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
