import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface ComboboxOption {
  value: string
  label?: string
}

interface ComboboxProps {
  id?: string
  value: string
  options: Array<string | ComboboxOption>
  onChange: (value: string) => void
  placeholder?: string
}

function normalizeOption(option: string | ComboboxOption): ComboboxOption {
  return typeof option === 'string' ? { value: option } : option
}

export function Combobox({ id, value, options, onChange, placeholder }: ComboboxProps) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onDoc = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])

  return (
    <div ref={wrapRef} className="relative">
      <input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        className={cn(
          'h-9 w-full rounded-lg border border-[var(--app-border)] bg-white py-0 pr-8 pl-3 text-sm',
          'text-[var(--app-text)] outline-none transition',
          'placeholder:text-slate-400 focus:border-[var(--app-accent)] focus:ring-2 focus:ring-[var(--app-accent-soft)]',
        )}
      />
      <button
        type="button"
        tabIndex={-1}
        onClick={() => setOpen((prev) => !prev)}
        className="absolute top-1/2 right-1.5 -translate-y-1/2 cursor-pointer rounded p-0.5 text-slate-400 hover:text-[var(--app-muted)]"
        aria-label="展开模型列表"
      >
        <ChevronDown size={14} />
      </button>
      {open && options.length ? (
        <div className="absolute z-30 mt-1 max-h-52 w-full overflow-y-auto rounded-lg border border-[var(--app-border)] bg-white py-1 shadow-lg">
          {options.map((raw) => {
            const option = normalizeOption(raw)
            const active = option.value === value.trim()
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => {
                  onChange(option.value)
                  setOpen(false)
                }}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-left text-xs',
                  active
                    ? 'bg-[var(--app-accent-soft)] font-medium text-[var(--app-accent)]'
                    : 'text-[var(--app-text)] hover:bg-slate-50',
                )}
              >
                <span className="min-w-0 truncate">{option.value}</span>
                {option.label ? (
                  <span className={cn('shrink-0 text-[10px]', active ? 'text-[var(--app-accent)]' : 'text-slate-400')}>
                    {option.label}
                  </span>
                ) : null}
                {active ? <Check size={12} className="shrink-0" /> : null}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
