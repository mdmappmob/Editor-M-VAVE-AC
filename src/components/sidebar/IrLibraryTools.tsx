import { useId, useState, type ChangeEvent } from 'react'
import { Download, Upload } from 'lucide-react'
import { IR_LIBRARY_FILE } from '../../lib/irLibrary'
import { useEditor } from '../../store/editor'

/**
 * Nome e origem de cada IR ficam guardados neste navegador (o pedal não armazena nomes).
 * Exportar/Importar troca esses metadados em JSON — sem amostras de áudio.
 */
export function IrLibraryTools() {
  const uid = useId()
  const busy = useEditor((s) => s.busy)
  const exportJson = useEditor((s) => s.exportIrLibraryJson)
  const importLibrary = useEditor((s) => s.importIrLibrary)
  const [error, setError] = useState<string | null>(null)

  const onExport = () => {
    setError(null)
    const blob = new Blob([exportJson()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = IR_LIBRARY_FILE
    link.click()
    URL.revokeObjectURL(url)
  }

  const onImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    try {
      await importLibrary(await file.text())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao importar o arquivo.')
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-xs font-semibold tracking-wider text-muted">METADADOS DOS IRs</h2>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onExport}
          title="Baixa um JSON com nome e origem de cada slot (sem áudio)"
          className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm hover:border-muted"
        >
          <Download className="size-4" aria-hidden="true" />
          Exportar JSON
        </button>
        <label
          htmlFor={`${uid}-import`}
          className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm hover:border-muted focus-within:ring-2 focus-within:ring-pedal ${busy ? 'pointer-events-none opacity-50' : ''}`}
        >
          <Upload className="size-4" aria-hidden="true" />
          Importar JSON
          <input
            id={`${uid}-import`}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            onChange={(e) => void onImport(e)}
            disabled={!!busy}
          />
        </label>
      </div>
      <p className="text-[11px] leading-relaxed text-muted">
        Neste navegador, nome e origem de cada slot ficam salvos entre sessões (o pedal não guarda nomes). Use o JSON para backup ou para
        levar a outro aparelho — ele contém só metadados, nunca o áudio dos IRs.
      </p>
      {error && (
        <p role="alert" className="text-xs leading-relaxed text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
