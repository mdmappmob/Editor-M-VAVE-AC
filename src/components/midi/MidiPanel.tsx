import { ConnectionCard } from './ConnectionCard'
import { DiagnosticPanel } from './DiagnosticPanel'
import { SysexLog } from './SysexLog'
import { SecurityPanel } from '../SecurityPanel'

export function MidiPanel() {
  return (
    <aside aria-label="Conexão MIDI e log" className="flex flex-col gap-6 rounded-2xl border border-border bg-surface p-4">
      <ConnectionCard />
      <DiagnosticPanel />
      <SysexLog />
      <SecurityPanel />
    </aside>
  )
}
