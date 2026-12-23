import { PARAMS, PRESET_SLOTS } from '../lib/params'
import { useActivePreset, useEditor } from '../store/editor'
import { Knob } from './Knob'

export function PedalPanel() {
  const preset = useActivePreset()
  const activeSlot = useEditor((s) => s.activeSlot)
  const mode = useEditor((s) => s.mode)
  const setParam = useEditor((s) => s.setParam)
  const selectSlot = useEditor((s) => s.selectSlot)

  return (
    <section aria-label="Painel do pedal Cube Baby AC" className="pedal-texture rounded-2xl p-4 text-pedal-ink shadow-[inset_0_-6px_0_rgb(0_0_0/0.18)] md:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <span className="text-xl font-bold tracking-tight">M-VAVE</span>
          <span className="text-sm font-semibold tracking-[0.3em]">CUBE BABY AC</span>
        </div>
        <div className="flex items-center gap-3" role="radiogroup" aria-label="Preset ativo">
          {PRESET_SLOTS.map((slot) => {
            const active = slot === activeSlot
            return (
              <button
                key={slot}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => selectSlot(slot)}
                className="flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-bold outline-none hover:bg-pedal-ink/10 focus-visible:ring-2 focus-visible:ring-pedal-ink"
              >
                <span
                  aria-hidden="true"
                  className={`size-2.5 rounded-full border border-pedal-ink/50 ${active ? 'bg-active shadow-[0_0_8px_var(--color-active)]' : 'bg-pedal-ink/25'}`}
                />
                {slot}
              </button>
            )
          })}
          <span className="flex items-center gap-1.5 text-xs font-semibold" title={mode === 'device' ? 'USB conectado' : 'Sem USB (simulação)'}>
            <span aria-hidden="true" className={`size-2 rounded-full ${mode === 'device' ? 'bg-active' : 'bg-danger'}`} />
            USB
          </span>
        </div>
      </div>

      <div className="grid grid-cols-5 gap-x-2 gap-y-5 md:grid-cols-10">
        {PARAMS.map((p) => (
          <Knob key={p.id} label={p.label} min={p.min} max={p.max} value={preset.params[p.id]} onChange={(v) => setParam(p.id, v)} />
        ))}
      </div>

      <div className="mt-5 flex flex-wrap gap-3 border-t border-pedal-ink/20 pt-4">
        <Lcd label="IR PERSONALIZADO" value={preset.customIr.name || '— nenhum —'} />
        <Lcd label="DISTÂNCIA" value={preset.customIr.distance != null ? `${preset.customIr.distance}%` : '—'} />
        <Lcd label="IR CAB" value={preset.params.irCab === 0 ? 'NENHUM' : `SLOT ${preset.params.irCab}`} />
      </div>
    </section>
  )
}

function Lcd({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] font-bold tracking-wider">{label}</span>
      <span className="max-w-52 truncate rounded bg-pedal-ink px-2 py-1 font-mono text-xs text-pedal">{value}</span>
    </div>
  )
}
