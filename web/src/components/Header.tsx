import { Link } from '@tanstack/react-router'
import ThemeToggle from './ThemeToggle'

import Logo from '@/assets/logo.png'

export default function Header() {
  return (
    <header className="sticky z-50 top-0 w-full h-12 flex items-start justify-start p-3">

      <div className='border p-2 rounded-md w-full flex items-center justify-start'>
      <div className='flex gap-2 items-center justify-center'>
        <img src={Logo} alt="logo" className='size-9 bg-[#0B0B0B] rounded-md' />
        <h1 className='flex flex-col -space-y-2 select-none'>
          <span className='text-sm font-semibold'>atlantic</span>
          <span className='text-lg font-light'>jupiter</span>
        </h1>
        </div>
      </div>
    </header>
  )
}
