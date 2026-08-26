import { SectionFrame } from './SectionFrame'

export function DirectByDesign() {
  return (
    <SectionFrame
      eyebrow="Direct by design"
      title="Connection that stays between you."
      visual={
        <div className="text-xs text-muted-foreground">
          SVG: isometric line drawing of a laptop connected through a central
          node to a tablet, with a dotted direct path between the devices.
        </div>
      }
    >
      <p>
        Jupiter uses peer-to-peer technology to connect your devices directly,
        reducing latency and keeping your data away from unnecessary
        middlemen. What you say and share travels straight between peers.
      </p>
    </SectionFrame>
  )
}
