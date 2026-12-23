import { FlaskConical } from 'lucide-react'
import { useEditor } from './store/editor'
import { PedalPanel } from './components/PedalPanel'
import { ChainCanvas } from './components/canvas/ChainCanvas'
import { PresetSidebar } from './components/sidebar/PresetSidebar'
import { MidiPanel } from './components/midi/MidiPanel'

export function App() {
  const mode = useEditor((s) => s.mode)

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-border px-4 py-3">
        <div className="flex items-baseline gap-2">
          <h1 className="text-base font-bold tracking-tight">Cube Baby AC Editor</h1>
          <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-muted">protótipo</span>
        </div>
        <p className="hidden text-xs text-muted md:block">USB-MIDI · Web MIDI API + SysEx</p>
      </header>

      {mode === 'simulation' && (
        <div role="status" className="flex items-center justify-center gap-2 bg-pedal/10 px-4 py-2 text-center text-xs font-semibold text-pedal">
          <FlaskConical className="size-4 shrink-0" aria-hidden="true" />
          Modo simulação — nenhum pedal conectado
        </div>
      )}

      <main className="flex flex-1 flex-col gap-4 p-4">
        <PedalPanel />
        <div className="grid flex-1 gap-4 lg:grid-cols-[280px_minmax(0,1fr)_320px]">
          <div className="order-2 lg:order-1">
            <PresetSidebar />
          </div>
          <div className="order-1 flex lg:order-2">
            <div className="flex flex-1 flex-col">
              <ChainCanvas />
            </div>
          </div>
          <div className="order-3 flex">
            <div className="flex flex-1 flex-col">
              <MidiPanel />
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
