import { Handle, type Node, type NodeProps, type Position } from '@xyflow/react'
import { MODULE_MAP, PARAM_MAP, SECTION_MAP, SECTION_OF_MODULE, type ModuleId } from '../../lib/params'
import { useActivePreset, useEditor } from '../../store/editor'

export type ModuleNodeData = { moduleId: ModuleId; inPos: Position; outPos: Position }
export type ModuleNodeType = Node<ModuleNodeData, 'module'>

export function ModuleNode({ data }: NodeProps<ModuleNodeType>) {
  const mod = MODULE_MAP[data.moduleId]
  const sectionId = SECTION_OF_MODULE[data.moduleId]
  const section = sectionId ? SECTION_MAP[sectionId] : null
  const preset = useActivePreset()
  const irSlots = useEditor((s) => s.irSlots)
  const setParam = useEditor((s) => s.setParam)
  const toggleModule = useEditor((s) => s.toggleModule)
  const enabled = preset.enabled[data.moduleId]
  const irLabel =
    preset.params.irCab === 0
      ? 'Sem IR'
      : `Slot ${preset.params.irCab} · ${irSlots[preset.params.irCab - 1]?.name ?? 'não lido'}`

  return (
    <div
      className={`w-52 rounded-xl border bg-surface shadow-lg transition-colors ${enabled ? 'border-active/50' : 'border-border'}`}
    >
      <Handle type="target" position={data.inPos} isConnectable={false} />
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={`size-2 shrink-0 rounded-full ${enabled ? 'bg-active shadow-[0_0_6px_var(--color-active)]' : 'bg-muted/40'}`}
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">{mod.title}</p>
            <p className="truncate font-mono text-[10px] text-muted">{mod.subtitle}</p>
          </div>
        </div>
        {section ? (
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label={`Seção ${section.label} (${mod.title}) ${enabled ? 'ligada' : 'desligada'}`}
            title={`Liga/desliga a seção ${section.label} do pedal: ${section.note}`}
            onClick={() => toggleModule(data.moduleId)}
            className={`nodrag relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-pedal ${enabled ? 'bg-active' : 'bg-border'}`}
          >
            <span
              className={`absolute top-0.5 size-4 rounded-full bg-background transition-transform ${enabled ? 'translate-x-4.5' : 'translate-x-0.5'}`}
            />
          </button>
        ) : (
          <span className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] text-muted" title="O pedal não tem bypass para o VOLUME">
            sempre ativo
          </span>
        )}
      </div>
      <div className={`flex flex-col gap-3 px-3 py-3 ${enabled ? '' : 'opacity-50'}`}>
        {mod.params.map((pid) => {
          const def = PARAM_MAP[pid]
          const value = preset.params[pid]
          return (
            <label key={pid} className="flex flex-col gap-1">
              <span className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-muted">
                {def.label}
                <span className="font-mono text-sm text-pedal tabular-nums">{value}</span>
              </span>
              <input
                type="range"
                min={def.min}
                max={def.max}
                value={value}
                onChange={(e) => setParam(pid, Number(e.target.value))}
                className="nodrag nowheel w-full accent-pedal"
              />
            </label>
          )
        })}
        {data.moduleId === 'irCab' && <p className="truncate font-mono text-[11px] text-muted">{irLabel}</p>}
        <p className="truncate font-mono text-[10px] text-muted/70">
          {section ? `chave: seção ${section.label}` : 'sem chave de seção no pedal'}
        </p>
      </div>
      <Handle type="source" position={data.outPos} isConnectable={false} />
    </div>
  )
}
