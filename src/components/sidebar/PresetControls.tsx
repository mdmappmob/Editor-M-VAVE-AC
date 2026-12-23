import { useState } from 'react'
import { Download, Upload, X } from 'lucide-react'
import { PRESET_SLOTS } from '../../lib/params'
import { useEditor } from '../../store/editor'
import { ConfirmDialog } from '../ConfirmDialog'

export function PresetControls() {
  const activeSlot = useEditor((s) => s.activeSlot)
  const presetName = useEditor((s) => s.presets[s.activeSlot].name)
  const dirty = useEditor((s) => s.dirty)
  const mode = useEditor((s) => s.mode)
  const busy = useEditor((s) => s.busy)
  const notice = useEditor((s) => s.notice)
  const selectSlot = useEditor((s) => s.selectSlot)
  const readFromDevice = useEditor((s) => s.readFromDevice)
  const writeToDevice = useEditor((s) => s.writeToDevice)
  const dismissNotice = useEditor((s) => s.dismissNotice)
  const [confirmWrite, setConfirmWrite] = useState(false)

  const target = mode === 'device' ? 'pedal' : 'pedal virtual'

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-xs font-semibold tracking-wider text-muted">PRESET</h2>
      <div role="radiogroup" aria-label="Preset" className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-background p-1">
        {PRESET_SLOTS.map((slot) => (
          <button
            key={slot}
            type="button"
            role="radio"
            aria-checked={slot === activeSlot}
            onClick={() => selectSlot(slot)}
            className={`relative rounded-lg py-2 text-sm font-bold transition-colors ${slot === activeSlot ? 'bg-pedal text-pedal-ink' : 'text-muted hover:bg-surface-2 hover:text-foreground'}`}
          >
            {slot}
            {dirty[slot] && <span className="absolute top-1 right-1.5 size-1.5 rounded-full bg-danger" aria-label="alterado" />}
          </button>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-muted">
        {presetName}
        {dirty[activeSlot] && <span className="text-danger"> · alterações não gravadas</span>}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={!!busy}
          onClick={() => void readFromDevice()}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm hover:border-muted disabled:opacity-50"
        >
          <Download className="size-4" aria-hidden="true" />
          Ler do pedal
        </button>
        <button
          type="button"
          disabled={!!busy}
          onClick={() => setConfirmWrite(true)}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-pedal px-3 py-2 text-sm font-semibold text-pedal-ink hover:brightness-110 disabled:opacity-50"
        >
          <Upload className="size-4" aria-hidden="true" />
          Gravar no pedal
        </button>
      </div>
      {busy && (
        <p role="status" className="text-xs text-pedal">
          {busy}
        </p>
      )}
      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed ${notice.kind === 'error' ? 'border-danger/50 text-danger' : 'border-active/40 text-active'}`}
        >
          <span className="flex-1">{notice.text}</span>
          <button type="button" onClick={dismissNotice} aria-label="Fechar aviso" className="shrink-0 opacity-70 hover:opacity-100">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmWrite}
        title={`Gravar preset ${activeSlot} no ${target}?`}
        confirmLabel="Gravar"
        onCancel={() => setConfirmWrite(false)}
        onConfirm={() => {
          setConfirmWrite(false)
          void writeToDevice()
        }}
      >
        O conteúdo atual do preset {activeSlot} no {target} será substituído pelos valores do editor.
      </ConfirmDialog>
    </div>
  )
}
