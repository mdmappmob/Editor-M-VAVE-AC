import { Handle, type Node, type NodeProps, type Position } from '@xyflow/react'

export type IoNodeData = { label: string; kind: 'input' | 'output'; handlePos: Position }
export type IoNodeType = Node<IoNodeData, 'io'>

export function IoNode({ data }: NodeProps<IoNodeType>) {
  return (
    <div className="flex w-28 flex-col items-center gap-0.5 rounded-full border border-border bg-surface-2 px-3 py-2 text-center">
      <span className="text-[10px] font-semibold tracking-wider text-muted">{data.kind === 'input' ? 'ENTRADA' : 'SAÍDA'}</span>
      <span className="text-xs font-semibold text-foreground">{data.label}</span>
      <Handle type={data.kind === 'input' ? 'source' : 'target'} position={data.handlePos} isConnectable={false} />
    </div>
  )
}
