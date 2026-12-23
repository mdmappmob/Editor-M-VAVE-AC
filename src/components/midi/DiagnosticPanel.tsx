import { CheckCircle2, Stethoscope, XCircle } from 'lucide-react'
import { useEditor } from '../../store/editor'

export function DiagnosticPanel() {
  const mode = useEditor((s) => s.mode)
  const busy = useEditor((s) => s.busy)
  const diagnostic = useEditor((s) => s.diagnostic)
  const runDiagnostics = useEditor((s) => s.runDiagnostics)
  const connected = mode === 'device'

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold tracking-wider text-muted">DIAGNÓSTICO</h2>
        <button
          type="button"
          disabled={!connected || !!busy}
          onClick={() => void runDiagnostics()}
          title={connected ? 'Lê identidade, chip, status, os 3 presets e os 8 IRs do pedal' : 'Conecte o pedal primeiro'}
          className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1 text-xs font-semibold hover:border-pedal disabled:opacity-40"
        >
          <Stethoscope className="size-3.5" aria-hidden="true" />
          Testar pedal
        </button>
      </div>
      {diagnostic === null ? (
        <p className="text-xs leading-relaxed text-muted">
          Com o pedal conectado, &ldquo;Testar pedal&rdquo; executa identify, leitura do chip, status, os 3 presets e os 8 IRs, e lista o
          resultado aqui.
        </p>
      ) : diagnostic.length === 0 ? (
        <p role="status" className="text-xs text-pedal">
          Executando…
        </p>
      ) : (
        <ol className="flex max-h-64 flex-col gap-2 overflow-y-auto rounded-xl border border-border bg-background p-2.5 text-[11px]">
          {diagnostic.map((step, index) => (
            <li key={index} className="flex gap-2">
              {step.ok ? (
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-active" aria-hidden="true" />
              ) : (
                <XCircle className="mt-0.5 size-3.5 shrink-0 text-danger" aria-hidden="true" />
              )}
              <div className="min-w-0">
                <p className="font-semibold text-foreground">
                  {step.label}
                  <span className="sr-only">{step.ok ? ' — ok' : ' — falhou'}</span>
                </p>
                <p className="font-mono break-all text-muted">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
