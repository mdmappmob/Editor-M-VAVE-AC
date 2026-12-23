import { Lock } from 'lucide-react'
import { MODULE_MAP, PARAM_MAP, SECTION_MAP, SECTION_OF_MODULE, type ModuleId } from '../../lib/params'
import { CAPABILITIES } from '../../lib/sysex'
import { useActivePreset, useEditor } from '../../store/editor'

/** Ordem visual = ordem do painel físico (mesma do canvas do desktop). */
const ORDER: ModuleId[] = ['volume', 'irCab', 'delay', 'reverb', 'mod', 'antiFb', 'comp', 'eq']

/**
 * Em celular/tablet a cadeia vira uma lista vertical de cartões em tamanho real,
 * com os mesmos sliders e chaves — não precisa dar zoom nem arrastar o canvas, e a
 * página rola naturalmente entre os efeitos e as demais seções.
 */
export function TouchChain() {
  const preset = useActivePreset()
  const irSlots = useEditor((s) => s.irSlots)
  const setParam = useEditor((s) => s.setParam)
  const toggleModule = useEditor((s) => s.toggleModule)

  return (
    <section aria-label="Cadeia de sinal" className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface/40">
      <header className="flex flex-col gap-2 border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Cadeia de sinal</h2>
        <p className="text-xs text-muted">
          Ajuste os efeitos direto nos cartões abaixo (os mesmos controles do painel). A ordem é fixa; cada chave liga/desliga uma seção do
          pedal (IR, Ambiente ou Tonalidade).
        </p>
        {!CAPABILITIES.chainReorder && (
          <span className="flex w-fit items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-1 text-[11px] text-muted">
            <Lock className="size-3" aria-hidden="true" />
            Ordem de processamento fixa · reordenação desabilitada
          </span>
        )}
      </header>

      <ol className="mx-auto flex w-full max-w-xl flex-col px-3 py-3">
        <li className="flex items-center gap-2 pb-1 text-xs text-muted">
          <span className="rounded-full border border-border bg-surface-2 px-2.5 py-1 font-semibold text-foreground">Entrada</span>
          Violão
        </li>

        {ORDER.map((id) => {
          const mod = MODULE_MAP[id]
          const sectionId = SECTION_OF_MODULE[id]
          const section = sectionId ? SECTION_MAP[sectionId] : null
          const enabled = preset.enabled[id]
          const irLabel =
            preset.params.irCab === 0
              ? 'Sem IR'
              : `Slot ${preset.params.irCab} · ${irSlots[preset.params.irCab - 1]?.name ?? 'não lido'}`

          return (
            <li key={id}>
              <div aria-hidden="true" className={`mx-auto my-1 h-4 w-px ${enabled ? 'bg-active' : 'bg-border'}`} />
              <div className={`rounded-xl border bg-surface p-3 shadow-lg ${enabled ? 'border-active/50' : 'border-border'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">{mod.title}</p>
                    <p className="font-mono text-[10px] text-muted">{mod.subtitle}</p>
                  </div>
                  {section ? (
                    <button
                      type="button"
                      role="switch"
                      aria-checked={enabled}
                      aria-label={`Seção ${section.label} (${mod.title}) ${enabled ? 'ligada' : 'desligada'}`}
                      onClick={() => toggleModule(id)}
                      className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-pedal ${enabled ? 'bg-active' : 'bg-border'}`}
                    >
                      <span
                        className={`absolute top-0.5 size-5 rounded-full bg-background transition-transform ${enabled ? 'translate-x-5.5' : 'translate-x-0.5'}`}
                      />
                    </button>
                  ) : (
                    <span className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] text-muted">sempre ativo</span>
                  )}
                </div>

                <div className={`mt-3 flex flex-col gap-3 ${enabled ? '' : 'opacity-50'}`}>
                  {mod.params.map((pid) => {
                    const def = PARAM_MAP[pid]
                    const value = preset.params[pid]
                    const inputId = `touch-${id}-${pid}`
                    return (
                      <label key={pid} htmlFor={inputId} className="flex flex-col gap-1">
                        <span className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-muted">
                          {def.label}
                          <span className="font-mono text-sm text-pedal tabular-nums">{value}</span>
                        </span>
                        <input
                          id={inputId}
                          type="range"
                          min={def.min}
                          max={def.max}
                          value={value}
                          onChange={(e) => setParam(pid, Number(e.target.value))}
                          className="h-6 w-full accent-pedal"
                        />
                      </label>
                    )
                  })}
                  {id === 'irCab' && <p className="font-mono text-[11px] text-muted">{irLabel}</p>}
                </div>

                {section && (
                  <p className="mt-2 font-mono text-[10px] text-muted/70">
                    chave: seção {section.label} ({section.note})
                  </p>
                )}
              </div>
            </li>
          )
        })}

        <li>
          <div aria-hidden="true" className={`mx-auto my-1 h-4 w-px ${preset.enabled.eq ? 'bg-active' : 'bg-border'}`} />
          <div className="flex items-center gap-2 px-1 pb-1 text-xs text-muted">
            <span className="rounded-full border border-border bg-surface-2 px-2.5 py-1 font-semibold text-foreground">Saída</span>
            P.A. / Fone
          </div>
        </li>
      </ol>
    </section>
  )
}
