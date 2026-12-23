import { Download } from 'lucide-react'
import type { IrBackup } from '../../lib/types'
import { useEditor } from '../../store/editor'

function downloadBackup(b: IrBackup) {
  const stamp = new Date(b.takenAt).toISOString().replace(/[:.]/g, '-')
  const blob = b.data
    ? new Blob([b.data], { type: 'audio/wav' })
    : new Blob([JSON.stringify({ slot: b.slot, name: b.name, takenAt: b.takenAt, note: 'IR sem dados de áudio (fábrica/metadados)' }, null, 2)], {
        type: 'application/json',
      })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `backup-slot${b.slot}-${stamp}.${b.data ? 'wav' : 'json'}`
  a.click()
  URL.revokeObjectURL(url)
}

export function IrBackupList() {
  const backups = useEditor((s) => s.irBackups)
  if (backups.length === 0) return null

  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-xs font-semibold tracking-wider text-muted">BACKUPS DE IR</h2>
      <ul className="flex flex-col gap-1">
        {backups.map((b) => (
          <li key={b.id} className="flex items-center gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs">
            <span className="font-mono text-pedal">{b.slot}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-foreground">{b.name}</span>
              <span className="block text-[10px] text-muted">{new Date(b.takenAt).toLocaleTimeString('pt-BR')}</span>
            </span>
            <button
              type="button"
              onClick={() => downloadBackup(b)}
              aria-label={`Baixar backup do slot ${b.slot}`}
              className="rounded p-1 text-muted hover:text-foreground"
            >
              <Download className="size-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
