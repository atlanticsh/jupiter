import { Monitor, Smartphone } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { SectionFrame } from './SectionFrame'

interface Device {
  icon: LucideIcon
  label: string
}

const DEVICES: Device[] = [
  { icon: Monitor, label: 'Desktop' },
  { icon: Monitor, label: 'Laptop' },
  { icon: Smartphone, label: 'Android' },
]

export function BuiltForYou() {
  return (
    <SectionFrame
      eyebrow="Built for you"
      title="Works across your devices."
      reverse
      visual={
        <div className="flex items-center justify-center gap-10">
          {DEVICES.map((device) => (
            <div key={device.label} className="flex flex-col items-center gap-2">
              <device.icon className="size-8 text-muted-foreground" aria-hidden />
              <span className="text-xs text-muted-foreground">
                SVG: line drawing of a {device.label.toLowerCase()}
              </span>
            </div>
          ))}
        </div>
      }
    >
      <p>
        Use Jupiter on your desktop, laptop, or Android device. The same room,
        the same identity, and the same direct connection on every screen.
      </p>
    </SectionFrame>
  )
}
