import { useEffect, useMemo, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  Controls,
  Position,
  ReactFlow,
  useNodesState,
  type Edge,
  type NodeTypes,
} from '@xyflow/react'
import { Lock } from 'lucide-react'
import { CAPABILITIES } from '../../lib/sysex'
import type { ModuleId } from '../../lib/params'
import { useActivePreset } from '../../store/editor'
import { ModuleNode, type ModuleNodeType } from './ModuleNode'
import { IoNode, type IoNodeType } from './IoNode'

const nodeTypes: NodeTypes = { module: ModuleNode, io: IoNode }

/** Ordem visual = ordem do painel físico. A ordem real de processamento não é confirmada. */
const CHAIN = ['in', 'volume', 'irCab', 'delay', 'reverb', 'mod', 'antiFb', 'comp', 'eq', 'out'] as const

const moduleNode = (id: ModuleId, x: number, y: number, inPos: Position, outPos: Position): ModuleNodeType => ({
  id,
  type: 'module',
  position: { x, y },
  data: { moduleId: id, inPos, outPos },
})

const L = Position.Left
const R = Position.Right

const INITIAL_NODES: (ModuleNodeType | IoNodeType)[] = [
  { id: 'in', type: 'io', position: { x: 0, y: 40 }, data: { label: 'Violão', kind: 'input', handlePos: R } },
  moduleNode('volume', 160, 0, L, R),
  moduleNode('irCab', 420, 0, L, R),
  moduleNode('delay', 680, 0, L, R),
  moduleNode('reverb', 940, 0, L, Position.Bottom),
  moduleNode('mod', 940, 260, Position.Top, L),
  moduleNode('antiFb', 680, 260, R, L),
  moduleNode('comp', 420, 260, R, L),
  moduleNode('eq', 160, 260, R, L),
  { id: 'out', type: 'io', position: { x: 0, y: 320 }, data: { label: 'P.A. / Fone', kind: 'output', handlePos: R } },
]

/** true em celular/tablet (dedo como ponteiro principal). */
function useCoarsePointer(): boolean {
  const query = '(pointer: coarse)'
  const [coarse, setCoarse] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const onChange = () => setCoarse(media.matches)
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return coarse
}

export function ChainCanvas() {
  const [nodes, , onNodesChange] = useNodesState(INITIAL_NODES)
  const { enabled } = useActivePreset()
  const coarse = useCoarsePointer()

  const edges = useMemo<Edge[]>(() => {
    const isOn = (id: string) => id === 'in' || id === 'out' || enabled[id as ModuleId]
    return CHAIN.slice(0, -1).map((source, i) => {
      const target = CHAIN[i + 1]
      const live = isOn(source) && isOn(target)
      return {
        id: `${source}->${target}`,
        source,
        target,
        type: 'smoothstep',
        animated: live,
        selectable: false,
        focusable: false,
        style: { stroke: live ? 'var(--color-active)' : 'var(--color-muted)', strokeWidth: 2, strokeOpacity: live ? 1 : 0.4 },
      }
    })
  }, [enabled])

  return (
    <section aria-label="Cadeia de sinal" className="flex h-[400px] flex-col overflow-hidden rounded-2xl border border-border bg-surface/40 sm:h-[480px] lg:h-[728px]">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold">Cadeia de sinal</h2>
          <p className="text-xs text-muted">
            {coarse
              ? 'No toque, arraste para rolar a página: os nós ficam fixos. Sliders, toggles e o painel continuam sincronizados.'
              : 'Arraste os nós para organizar a visualização. Sliders e toggles sincronizam com o painel; cada toggle liga/desliga uma seção do pedal (IR, Ambiente ou Tonalidade).'}
          </p>
        </div>
        {!CAPABILITIES.chainReorder && (
          <span className="flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-1 text-[11px] text-muted">
            <Lock className="size-3" aria-hidden="true" />
            Ordem de processamento fixa · reordenação desabilitada
          </span>
        )}
      </header>
      <div className="relative min-h-0 flex-1">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          nodeTypes={nodeTypes}
          className={coarse ? 'cube-touch' : undefined}
          forceColorMode="dark"
          fitView
          fitViewOptions={{ padding: 0.12 }}
          minZoom={0.3}
          maxZoom={1.6}
          nodesConnectable={CAPABILITIES.chainReorder}
          nodesDraggable={!coarse}
          panOnDrag={!coarse}
          zoomOnScroll={!coarse}
          zoomOnPinch={!coarse}
          zoomOnDoubleClick={false}
          preventScrolling={!coarse}
          edgesReconnectable={false}
          deleteKeyCode={null}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--color-border)" />
          {!coarse && <Controls showInteractive={false} />}
        </ReactFlow>
      </div>
    </section>
  )
}
