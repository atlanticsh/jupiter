import { SectionFrame } from './SectionFrame'

export function VoiceScreen() {
  return (
    <SectionFrame
      eyebrow="Voice + screen"
      title="Talk clearly. Share everything."
      reverse
      visual={
        <div className="text-xs text-muted-foreground">
          SVG: line drawing of a laptop screen sharing an app window next to a
          peer tile with sound waves for the active speaker.
        </div>
      }
    >
      <p>
        Crystal-clear voice and instant screen streaming, built for effortless
        collaboration. Share ideas, walk through demos, or review work
        together — without leaving the conversation.
      </p>
    </SectionFrame>
  )
}
