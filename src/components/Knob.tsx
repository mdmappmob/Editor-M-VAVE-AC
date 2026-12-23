import { useEffect, useEffectEvent, useRef, type KeyboardEvent, type PointerEvent } from 'react'

interface KnobProps {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}

const SWEEP = 270
const START = -135

function polar(r: number, deg: number) {
  const rad = ((deg - 90) * Math.PI) / 180
  return [50 + r * Math.cos(rad), 50 + r * Math.sin(rad)]
}

function arcPath(r: number, from: number, to: number) {
  const [sx, sy] = polar(r, from)
  const [ex, ey] = polar(r, to)
  return `M ${sx} ${sy} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${ex} ${ey}`
}

export function Knob({ label, value, min, max, onChange }: KnobProps) {
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; value: number } | null>(null)
  const range = max - min
  const pct = range === 0 ? 0 : (value - min) / range
  const angle = START + pct * SWEEP
  const step = Math.max(1, Math.round(range / 100))

  const commit = (v: number) => onChange(Math.min(max, Math.max(min, Math.round(v))))

  const handleWheel = useEffectEvent((e: WheelEvent) => {
    e.preventDefault()
    commit(value + (e.deltaY < 0 ? step : -step))
  })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const listener = (e: WheelEvent) => handleWheel(e)
    el.addEventListener('wheel', listener, { passive: false })
    return () => el.removeEventListener('wheel', listener)
  }, [])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { y: e.clientY, value }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    const pixelsForFullRange = e.shiftKey ? 600 : 180
    commit(drag.current.value + ((drag.current.y - e.clientY) / pixelsForFullRange) * range)
  }
  const onPointerUp = () => {
    drag.current = null
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const big = Math.max(1, Math.round(range / 10))
    const map: Record<string, number> = {
      ArrowUp: value + step,
      ArrowRight: value + step,
      ArrowDown: value - step,
      ArrowLeft: value - step,
      PageUp: value + big,
      PageDown: value - big,
      Home: min,
      End: max,
    }
    if (e.key in map) {
      e.preventDefault()
      commit(map[e.key])
    }
  }

  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        className="size-14 cursor-ns-resize touch-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-pedal-ink focus-visible:ring-offset-2 focus-visible:ring-offset-pedal md:size-16"
      >
        <svg viewBox="0 0 100 100" className="size-full" aria-hidden="true">
          <path d={arcPath(46, START, START + SWEEP)} fill="none" stroke="var(--color-pedal-ink)" strokeOpacity="0.2" strokeWidth="6" strokeLinecap="round" />
          {pct > 0.005 && (
            <path d={arcPath(46, START, angle)} fill="none" stroke="var(--color-pedal-ink)" strokeWidth="6" strokeLinecap="round" />
          )}
          <circle cx="50" cy="50" r="36" fill="var(--color-pedal-ink)" />
          <circle cx="50" cy="50" r="30" fill="none" stroke="var(--color-surface-2)" strokeWidth="1.5" />
          <line
            x1="50"
            y1="50"
            x2="50"
            y2="20"
            transform={`rotate(${angle} 50 50)`}
            stroke="var(--color-pedal)"
            strokeWidth="5"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <span className="text-[11px] font-bold tracking-wider text-pedal-ink md:text-xs">{label}</span>
      <span className="min-w-10 rounded bg-pedal-ink px-1.5 py-0.5 text-center font-mono text-xs text-pedal tabular-nums">
        {value}
      </span>
    </div>
  )
}
