import { useId, useState, type ChangeEvent } from 'react'
import { FileAudio, ShieldCheck } from 'lucide-react'
import { DEFAULT_DISTANCE, DISTANCE_RANGE, IR_SLOT_COUNT } from '../../lib/params'
import { decodeWav, type WavInfo } from '../../lib/wav'
import { useActivePreset, useEditor } from '../../store/editor'
import { ConfirmDialog } from '../ConfirmDialog'

interface PickedFile {
  fileName: string
  samples: Float32Array
  info: WavInfo
  truncated: boolean
  resampled: boolean
}

const fieldClass =
  'w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-pedal'

const formatRate = (rate: number) => (rate % 1000 === 0 ? String(rate / 1000) : (rate / 1000).toFixed(1).replace('.', ','))

export function CustomIrForm() {
  const uid = useId()
  const { params } = useActivePreset()
  const irSlots = useEditor((s) => s.irSlots)
  const busy = useEditor((s) => s.busy)
  const uploadIr = useEditor((s) => s.uploadIr)

  const initialSlot = Math.min(IR_SLOT_COUNT - 1, Math.max(0, params.irCab - 1))
  const [picked, setPicked] = useState<PickedFile | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [targetSlot, setTargetSlot] = useState(initialSlot)
  const [confirming, setConfirming] = useState(false)
  // Nome, origem e distância são do NOVO IR que será gravado no slot escolhido — cada slot tem os seus.
  const [irName, setIrName] = useState(() => irSlots[initialSlot]?.customName ?? '')
  const [irSource, setIrSource] = useState(() => irSlots[initialSlot]?.source ?? '')
  const [uploadDistance, setUploadDistance] = useState(() => irSlots[initialSlot]?.distance ?? DEFAULT_DISTANCE)

  const distance = uploadDistance
  const target = irSlots[targetSlot]

  const loadSlotDraft = (index: number) => {
    const slot = irSlots[index]
    setIrName(slot?.customName ?? '')
    setIrSource(slot?.source ?? '')
    setUploadDistance(slot?.distance ?? DEFAULT_DISTANCE)
  }

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    setPicked(null)
    setFileError(null)
    if (!file) return
    try {
      const decoded = decodeWav(await file.arrayBuffer())
      setPicked({
        fileName: file.name,
        samples: decoded.samples,
        info: decoded.info,
        truncated: decoded.truncated,
        resampled: decoded.resampled,
      })
      setIrSource(file.name)
      setIrName((prev) => (prev.trim() ? prev : file.name.replace(/\.wav$/i, '')))
    } catch (err) {
      setFileError(err instanceof Error ? err.message : 'Falha ao ler o arquivo.')
    }
  }

  const canUpload = !!picked && irName.trim().length > 0 && !busy

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-xs font-semibold tracking-wider text-muted">IR PERSONALIZADO</h2>

      <label className="flex flex-col gap-1 text-xs text-muted" htmlFor={`${uid}-name`}>
        Nome
        <input
          id={`${uid}-name`}
          className={fieldClass}
          maxLength={32}
          value={irName}
          placeholder="Ex.: Taylor 314 SM57"
          onChange={(e) => setIrName(e.target.value)}
        />
      </label>

      <label className="flex flex-col gap-1 text-xs text-muted" htmlFor={`${uid}-source`}>
        Origem (URL ou arquivo)
        <input
          id={`${uid}-source`}
          className={fieldClass}
          value={irSource}
          placeholder="https://… ou nome do .wav"
          onChange={(e) => setIrSource(e.target.value)}
        />
      </label>

      <label className="flex flex-col gap-1 text-xs text-muted" htmlFor={`${uid}-distance`}>
        <span className="flex justify-between">
          Distância deste IR
          <span className="font-mono text-pedal">{distance}%</span>
        </span>
        <input
          id={`${uid}-distance`}
          type="range"
          min={DISTANCE_RANGE.min}
          max={DISTANCE_RANGE.max}
          value={distance}
          onChange={(e) => setUploadDistance(Number(e.target.value))}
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
              {formatRate(picked.info.sampleRate)} kHz · {picked.info.bitsPerSample} bit · {picked.info.channels} ch ·{' '}
              {picked.info.durationMs} ms
            </span>
            {picked.resampled && (
              <span className="mt-1 block text-[11px] text-active">
                Taxa original {formatRate(picked.info.sampleRate)} kHz → reamostrado para 48 kHz
              </span>
            )}
            {picked.truncated && (
              <span className="mt-1 block text-[11px] text-pedal">
                O pedal guarda só 512 amostras (~10,7 ms); serão usadas as primeiras 512 amostras (já a 48 kHz).
              </span>
            )}
          </span>
        ) : (
          <span>Selecionar .wav (PCM 16/24/32 ou float 32 · qualquer taxa vira 48 kHz)</span>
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
          <select
            id={`${uid}-slot`}
            className={fieldClass}
            value={targetSlot}
            onChange={(e) => {
              const next = Number(e.target.value)
              setTargetSlot(next)
              loadSlotDraft(next)
            }}
          >
            {irSlots.map((slot) => (
              <option key={slot.index} value={slot.index}>
                Slot {slot.index + 1} · {slot.name}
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
          Gravar IR
        </button>
      </div>
      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted">
        <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-active" aria-hidden="true" />
        Antes de sobrescrever, o slot atual é lido e salvo como backup. Se o backup falhar, a gravação é cancelada. Ao gravar, o preset
        ativo passa a usar este IR (IR CAB = nº do slot, seção IR ligada) e é salvo no pedal. Cada IR tem a sua própria distância — a do
        topo ajusta o IR selecionado no IR CAB.
      </p>

      <ConfirmDialog
        open={confirming}
        title={`Sobrescrever slot ${targetSlot + 1}?`}
        confirmLabel="Fazer backup e gravar"
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false)
          if (!picked) return
          const submittedSource = irSource.trim() || picked.fileName
          if (!irSource.trim()) setIrSource(submittedSource)
          void uploadIr({
            slot: targetSlot,
            name: irName.trim(),
            source: submittedSource,
            distance,
            samples: picked.samples,
          })
        }}
      >
        O slot {targetSlot + 1} atualmente contém <strong className="text-foreground">{target?.name}</strong>. Um backup automático será
        feito e depois o setor de flash do slot será apagado para gravar{' '}
        <strong className="text-foreground">{irName.trim()}</strong>. Em seguida o preset ativo passará a usar{' '}
        <strong className="text-foreground">IR CAB {targetSlot + 1}</strong> (com a seção IR ligada) e será gravado no pedal.
      </ConfirmDialog>
    </div>
  )
}
