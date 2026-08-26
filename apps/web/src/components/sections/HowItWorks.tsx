import type { LucideIcon } from 'lucide-react'
import { Link2, Plus, Users } from 'lucide-react'

interface Step {
  icon: LucideIcon
  title: string
  description: string
}

const STEPS: Step[] = [
  {
    icon: Plus,
    title: 'Create a room',
    description: 'Start a new room in seconds.',
  },
  {
    icon: Link2,
    title: 'Share the link',
    description: 'Send the link to your friends or teammates.',
  },
  {
    icon: Users,
    title: 'Talk and stream',
    description: 'Connect directly and enjoy private voice and screen streaming.',
  },
]

export function HowItWorks() {
  return (
    <section id="how-it-works" className="border-b">
      <div className="container mx-auto max-w-5xl px-6 py-20 sm:px-8">
        <p className="mb-3 text-xs font-medium uppercase tracking-widest text-muted-foreground">
          How it works
        </p>
        <h2 className="mb-12 max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">
          Three steps. No accounts.
        </h2>

        <ol className="grid gap-x-8 gap-y-10 sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-lg border bg-muted/40">
                  <step.icon className="size-4 text-muted-foreground" aria-hidden />
                </span>
                <span className="font-mono text-xs text-muted-foreground">
                  0{index + 1}
                </span>
              </div>
              <h3 className="text-sm font-semibold">{step.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
