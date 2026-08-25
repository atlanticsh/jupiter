import { Globe } from 'lucide-react'
import { getLocale, setLocale } from '#/paraglide/runtime.js'
import { cn } from '#/lib/utils'
import { Button } from './ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu'

interface LanguageSwitcherProps {
  className?: string
  tone?: 'light' | 'dark'
}

export function LanguageSwitcher({
  className,
  tone = 'dark',
}: LanguageSwitcherProps) {
  const locale = getLocale()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label="Change language"
            className={cn(
              tone === 'light'
                ? 'text-[var(--sea-ink)] hover:bg-black/5'
                : 'text-white hover:bg-white/10',
              className,
            )}
          />
        }
      >
        <Globe className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem
          className={cn(locale === 'en' && 'font-semibold')}
          onClick={() => setLocale('en')}
        >
          EN
        </DropdownMenuItem>
        <DropdownMenuItem
          className={cn(locale === 'pt-BR' && 'font-semibold')}
          onClick={() => setLocale('pt-BR')}
        >
          PT
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
