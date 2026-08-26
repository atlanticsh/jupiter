import { SectionFrame } from './SectionFrame'

export function PrivateRooms() {
  return (
    <SectionFrame
      eyebrow="Private rooms"
      title="Small rooms. Big focus."
      visual={
        <div className="text-xs text-muted-foreground">
          SVG: network diagram with one central hub connected to a handful of
          peer nodes, representing a small focused room.
        </div>
      }
    >
      <p>
        Create private rooms for meaningful conversations. Rooms are ephemeral
        and encrypted by default — invite the people you need and everything
        else stays out of the way.
      </p>
    </SectionFrame>
  )
}
