import { useId, useState, type ChangeEvent } from 'react'
import { FileAudio, ShieldCheck } from 'lucide-react'
import { DISTANCE_RANGE, IR_SLOT_COUNT } from '../../lib/params'
import { parseWav, REQUIRED_SAMPLE_RATE, type WavInfo } from '../../lib/wav'
import { useActivePreset, useEditor } from '../../store/editor'
import { ConfirmDialog } from '../ConfirmDialog'

interface PickedFile {
  fileName: string
  data: ArrayBuffer
  info: WavInfo
}

const fieldClass =
  'w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-pedal'

export function CustomIrForm() {
  const uid = useId()
  const { customIr, params } = useActivePreset()
  const irSlots = useEditor((s) => s.irSlots)
  const busy = useEditor((s) => s.busy)
  const setCustomIr = useEditor((s) => s.setCustomIr)
  const uploadIr = useEditor((s) => s.uploadIr)

  const [picked, setPicked] = useState<PickedFile | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [targetSlot, setTargetSlot] = useState(params.irCab)
  const [confirming, setConfirming] = useState(false)

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    setPicked(null)
    setFileError(null)
    if (!file) return
    try {
      const data = await file.arrayBuffer()
      const info = parseWav(data)
      if (info.sampleRate !== REQUIRED_SAMPLE_RATE) {
        setFileError(`Taxa de amostragem ${info.sampleRate} Hz. O Cube Baby AC exige 48 kHz — converta o arquivo antes.`)
        return
      }
      setPicked({ fileName: file.name, data, info })
      if (!customIr.name) setCustomIr({ name: file.name.replace(/\.wav$/i, '') })
      setCustomIr({ source: file.name })
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Falha ao ler o arquivo.')
    }
  }

  const target = irSlots[targetSlot]
  const canUpload = !!picked && customIr.name.trim().length > 0 && !busy

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-xs font-semibold tracking-wider text-muted">IR PERSONALIZADO</h2>

      <label className="flex flex-col gap-1 text-xs text-muted" htmlFor={`${uid}-name`}>
        Nome
        <input
          id={`${uid}-name`}
          className={fieldClass}
          maxLength={32}
          value={customIr.name}
          placeholder="Ex.: Taylor 314 SM57"
          onChange={(e) => setCustomIr({ name: e.target.value })}
        />
      </label>

      <label className="flex flex-col gap-1 text-xs text-muted" htmlFor={`${uid}-source`}>
        Origem (URL ou arquivo)
        <input
          id={`${uid}-source`}
          className={fieldClass}
          value={customIr.source}
          placeholder="https://… ou nome do .wav"
          onChange={(e) => setCustomIr({ source: e.target.value })}
        />
      </label>

      <label className="flex flex-col gap-1 text-xs text-muted" htmlFor={`${uid}-distance`}>
        <span className="flex justify-between">
          Distância
          <span className="font-mono text-pedal">{customIr.distance ?? '—'}</span>
        </span>
        <input
          id={`${uid}-distance`}
          type="range"
          min={DISTANCE_RANGE.min}
          max={DISTANCE_RANGE.max}
          value={customIr.distance ?? DISTANCE_RANGE.min}
          onChange={(e) => setCustomIr({ distance: Number(e.target.value) })}
          className="accent-pedal"
        />
      </label>

      <label
        htmlFor={`${uid}-file`}
        className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed border-border px-3 py-4 text-center text-xs text-muted hover:border-pedal hover:text-foreground focus-within:border-pedal"
      >
        <FileAudio className="size-5" aria-hidden="true" />
        {picked ? (
          <span className="text-foreground">
            {picked.fileName}
            <span className="block font-mono text-[11px] text-muted">
              {picked.info.sampleRate / 1000} kHz · {picked.info.bitsPerSample} bit · {picked.info.channels} ch · {picked.info.durationMs} ms
            </span>
          </span>
        ) : (
          <span>Selecionar .wav (48 kHz)</span>
        )}
        <input id={`${uid}-file`} type="file" accept=".wav,audio/wav,audio/x-wav" className="sr-only" onChange={(e) => void onFile(e)} />
      </label>
      {fileError && (
        <p role="alert" className="text-xs leading-relaxed text-danger">
          {fileError}
        </p>
      )}

      <div className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1 text-xs text-muted" htmlFor={`${uid}-slot`}>
          Slot de destino
          <select id={`${uid}-slot`} className={fieldClass} value={targetSlot} onChange={(e) => setTargetSlot(Number(e.target.value))}>
            {Array.from({ length: IR_SLOT_COUNT }, (_, i) => (
              <option key={i} value={i}>
                {i} · {irSlots[i]?.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!canUpload}
          onClick={() => setConfirming(true)}
          className="rounded-lg bg-pedal px-3 py-1.5 text-sm font-semibold text-pedal-ink hover:brightness-110 disabled:opacity-40"
        >
          Enviar
        </button>
      </div>
      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-active" aria-hidden="true" />
        Antes de sobrescrever, o slot atual é lido e salvo como backup. Se o backup falhar, o envio é cancelado.
      </p>

      <ConfirmDialog
        open={confirming}
        title={`Sobrescrever slot ${targetSlot}?`}
        confirmLabel="Fazer backup e enviar"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false)
          if (!picked) return
          void uploadIr({
            slot: targetSlot,
            name: customIr.name.trim(),
            source: customIr.source || picked.fileName,
            distance: customIr.distance,
            data: picked.data,
            sampleRate: picked.info.sampleRate,
          })
        }}
      >
        O slot {targetSlot} atualmente contém <strong className="text-foreground">{target?.name}</strong>. Um backup
        automático será feito antes de gravar <strong className="text-foreground">{customIr.name}</strong>.
      </ConfirmDialog>
    </div>
  )
}
