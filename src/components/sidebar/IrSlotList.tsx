import { useEditor } from '../../store/editor'

const rowClass = (active: boolean) =>
  `flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors ${active ? 'bg-surface-2 text-foreground ring-1 ring-pedal/60' : 'text-muted hover:bg-surface-2 hover:text-foreground'}`

export function IrSlotList() {
  const irSlots = useEditor((s) => s.irSlots)
  const current = useEditor((s) => s.presets[s.activeSlot].params.irCab)
  const setParam = useEditor((s) => s.setParam)

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-xs font-semibold tracking-wider text-muted">IR CAB · SLOTS 1–8</h2>
      <ul className="flex flex-col gap-1">
        <li>
          <button type="button" aria-pressed={current === 0} onClick={() => setParam('irCab', 0)} className={rowClass(current === 0)}>
            <span className={`font-mono text-xs ${current === 0 ? 'text-pedal' : ''}`}>0</span>
            <span className="flex-1 truncate">Sem IR</span>
          </button>
        </li>
        {irSlots.map((slot) => {
          const value = slot.index + 1
          const active = current === value
          return (
            <li key={slot.index}>
              <button type="button" aria-pressed={active} onClick={() => setParam('irCab', value)} className={rowClass(active)}>
                <span className={`font-mono text-xs ${active ? 'text-pedal' : ''}`}>{value}</span>
                <span className="flex-1 truncate">{slot.name}</span>
                {typeof slot.distance === 'number' && <span className="font-mono text-[10px] text-muted">{slot.distance}%</span>}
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
