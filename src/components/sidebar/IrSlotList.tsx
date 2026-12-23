import { useEditor } from '../../store/editor'

export function IrSlotList() {
  const irSlots = useEditor((s) => s.irSlots)
  const current = useEditor((s) => s.presets[s.activeSlot].params.irCab)
  const setParam = useEditor((s) => s.setParam)

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-xs font-semibold tracking-wider text-muted">SLOTS DE IR (0–7)</h2>
      <ul className="flex flex-col gap-1">
        {irSlots.map((slot) => {
          const active = slot.index === current
          return (
            <li key={slot.index}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => setParam('irCab', slot.index)}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors ${active ? 'bg-surface-2 text-foreground ring-1 ring-pedal/60' : 'text-muted hover:bg-surface-2 hover:text-foreground'}`}
              >
                <span className={`font-mono text-xs ${active ? 'text-pedal' : ''}`}>{slot.index}</span>
                <span className="flex-1 truncate">{slot.name}</span>
                {slot.custom && (
                  <span className="rounded bg-active/15 px-1.5 py-0.5 text-[10px] font-semibold text-active">CUSTOM</span>
                )}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
