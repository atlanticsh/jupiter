import { createFileRoute } from '@tanstack/react-router'

import NotebookDark from '@/assets/notebook_dark.svg'

export const Route = createFileRoute('/svg')({
  component: RouteComponent,
})

function RouteComponent() {
  return <div className="flex h-screen items-center justify-center">

    <img src={NotebookDark} alt="Notebook" className="size-50" />

  </div>
}
