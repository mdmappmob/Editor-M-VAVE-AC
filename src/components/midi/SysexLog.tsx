import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Send, Trash2 } from 'lucide-react'
import { useEditor, type LogDir } from '../../store/editor'

const DIR_STYLE: Record<LogDir, { tag: string; tone: string }> = {
  out: { tag: 'OUT', tone: 'text-pedal' },
  in: { tag: 'IN', tone: 'text-active' },
  sim: { tag: 'SIM', tone: 'text-muted' },
  info: { tag: 'INFO', tone: 'text-foreground' },
  error: { tag: 'ERR', tone: 'text-danger' },
}

const time = (ts: number) =>
  new Date(ts).toLocaleTimeString('pt-BR', { hour12: false }) + '.' + String(ts % 1000).padStart(3, '0')

export function SysexLog() {
  const uid = useId()
  const log = useEditor((s) => s.log)
  const mode = useEditor((s) => s.mode)
  const clearLog = useEditor((s) => s.clearLog)
  const sendRaw = useEditor((s) => s.sendRaw)
  const [raw, setRaw] = useState('')
  const listRef = useRef<HTMLOListElement>(null)

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [log.length])

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!raw.trim()) return
    sendRaw(raw)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold tracking-wider text-muted">LOG SYSEX (HEX)</h2>
        <button type="button" onClick={clearLog} aria-label="Limpar log" className="rounded p-1 text-muted hover:text-foreground">
          <Trash2 className="size-3.5" />
        </button>
      </div>
      <ol
        ref={listRef}
        aria-live="polite"
        className="h-72 overflow-y-auto rounded-xl border border-border bg-background p-2 font-mono text-[11px] leading-relaxed lg:h-auto lg:min-h-64 lg:flex-1"
      >
        {log.length === 0 && <li className="text-muted">Sem mensagens.</li>}
        {log.map((entry) => {
          const style = DIR_STYLE[entry.dir]
          return (
            <li key={entry.id} className="border-b border-border/50 py-1 last:border-0">
              <span className="text-muted">{time(entry.ts)}</span> <span className={`font-semibold ${style.tone}`}>{style.tag}</span>{' '}
              <span className="text-foreground/90">{entry.text}</span>
              {entry.hex && <span className="block break-all text-pedal/90">{entry.hex}</span>}
            </li>
          )
        })}
      </ol>
      <form onSubmit={onSubmit} className="flex flex-col gap-1">
        <label htmlFor={`${uid}-raw`} className="text-[11px] text-muted">
          Enviar bytes brutos {mode === 'simulation' ? '(simulação: apenas registra)' : '(use somente bytes capturados do CubeSuite)'}
        </label>
        <div className="flex gap-2">
          <input
            id={`${uid}-raw`}
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder="F0 … F7"
            spellCheck={false}
            className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs outline-none focus:border-pedal"
          />
          <button type="submit" aria-label="Enviar bytes" className="rounded-lg border border-border px-2.5 text-muted hover:text-foreground">
            <Send className="size-3.5" />
          </button>
        </div>
      </form>
    </div>
  )
}
