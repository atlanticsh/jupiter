import Logo from '@/assets/logo.png'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { Button } from '@/components/ui/button'
import * as m from '#/paraglide/messages.js'


type NavItem = {
  label: string
}

const navItems: NavItem[] = [
  { label: 'Features' },
  { label: 'How it works' },
  { label: 'Security' },
  { label: 'Download' },
]


export default function Header() {
  return (


    <header className="fixed inset-x-0 top-0 z-50 p-6 flex items-center justify-center bg-background/60 backdrop-blur-xl">
      <nav
        aria-label={m.nav_how()}
        className="mx-auto grid grid-cols-3 max-w-5xl items-center justify-between"
      >
        <div className="flex items-center justify-start gap-2.5">
          <img src={Logo} alt="jupiter" className="size-9 rounded-full" />
          <h1 className='flex flex-col -space-y-2'>
            <span className="text-lg font-semibold tracking-[-0.02em]">
              jupiter
            </span>
          </h1>
        </div>

        <div className='flex items-center justify-center gap-2'>
          {navItems.map((item, index) => (
            <Button variant={"ghost"} key={index} className="text-sm font-semibold tracking-[-0.02em]">
              {item.label}
            </Button>
          ))}
        </div>


        <div className="flex items-center gap-2.5 justify-end">
          <LanguageSwitcher/>
        </div>
      </nav>
    </header>
  )
}

{/*<header className="sticky z-50 top-0 w-full h-12 flex items-start justify-start p-3">

  <div className='border p-2 rounded-md w-full flex items-center justify-start'>
  <div className='flex gap-2 items-center justify-center'>
    <img src={Logo} alt="logo" className='size-9 bg-[#0B0B0B] rounded-md' />
    <h1 className='flex flex-col -space-y-2 select-none'>
      <span className='text-sm font-semibold'>atlantic</span>
      <span className='text-lg font-light'>jupiter</span>
    </h1>
    </div>
  </div>
</header>*/}
