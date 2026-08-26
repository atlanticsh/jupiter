interface SectionFrameProps {
  eyebrow: string
  title: string
  children: React.ReactNode
  /** Visual slot: SVG placeholder or illustration. */
  visual: React.ReactNode
  /** Visual on the right (default) or left of the text block. */
  reverse?: boolean
}

/**
 * Shared two-column frame for the alternating feature sections:
 * text on one side, a bordered visual panel on the other.
 */
export function SectionFrame({
  eyebrow,
  title,
  children,
  visual,
  reverse = false,
}: SectionFrameProps) {
  return (
    <section className="border-b">
      <div className="container mx-auto max-w-5xl px-6 py-20 sm:px-8">
        <div
          className={`grid items-center gap-12 lg:grid-cols-2 ${
            reverse ? 'lg:[&>*:first-child]:order-2' : ''
          }`}
        >
          <div>
            <p className="mb-3 text-xs font-medium uppercase tracking-widest text-muted-foreground">
              {eyebrow}
            </p>
            <h2 className="mb-4 max-w-md text-3xl font-semibold tracking-tight sm:text-4xl">
              {title}
            </h2>
            <div className="max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
              {children}
            </div>
          </div>

          <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border bg-muted/30 p-6">
            {visual}
          </div>
        </div>
      </div>
    </section>
  )
}
