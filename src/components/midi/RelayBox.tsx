import { useId, useState } from 'react'
import { ChevronDown, Wifi } from 'lucide-react'
import { normalizeRelayUrl } from '../../lib/relay'
import { useEditor } from '../../store/editor'

/**
 * Relay Wi-Fi: o PC fica ligado ao pedal pelo USB e roda `pnpm run relay`; o celular
 * (ou outro PC) abre o app servido pelo relay e conecta no WebSocket local.
 */
export function RelayBox() {
  const uid = useId()
  const mode = useEditor((s) => s.mode)
  const busy = useEditor((s) => s.busy)
  const connectRelay = useEditor((s) => s.connectRelay)

  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null
  const autoOpen = params?.has('relay') ?? false
  const https = typeof window !== 'undefined' && window.location.protocol === 'https:'
  const defaultUrl =
    typeof window !== 'undefined' ? `${https ? 'wss' : 'ws'}://${window.location.host}/ws` : 'ws://192.168.0.10:8787/ws'
  const [url, setUrl] = useState(defaultUrl)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setError(null)
    try {
      const normalized = normalizeRelayUrl(url || defaultUrl)
      if (https && normalized.startsWith('ws://')) {
        throw new Error(
          'Esta página está em HTTPS e o navegador bloqueia conexões ws:// na rede local (conteúdo misto). Abra o app pelo endereço http que o relay mostra no PC (ex.: http://192.168.0.10:8787/?relay=1).',
        )
      }
      await connectRelay(normalized)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <details open={autoOpen} className="group rounded-xl border border-border bg-background/60 open:bg-background">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-foreground outline-none hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-pedal [&::-webkit-details-marker]:hidden">
        <Wifi className="size-4 shrink-0 text-pedal" aria-hidden="true" />
        <span className="flex-1">Relay Wi-Fi</span>
        <span className="text-[10px] font-normal text-muted">usar o celular sem cabo no pedal</span>
        <ChevronDown className="size-3.5 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="flex flex-col gap-2.5 border-t border-border px-3 py-3 text-[11px] leading-relaxed">
        <p className="text-muted">
          No PC ligado ao pedal pelo USB, rode <span className="font-mono text-foreground/90">pnpm run relay</span>. Ele imprime um endereço{' '}
          <span className="font-mono text-foreground/90">http://SEU-IP:8787/?relay=1</span>; abra esse endereço no celular (mesma rede Wi-Fi) e
          toque em “Conectar via relay”.
        </p>
        <label className="flex flex-col gap-1 text-muted" htmlFor={`${uid}-url`}>
          Endereço do relay (WebSocket)
          <input
            id={`${uid}-url`}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) void submit()
            }}
            spellCheck={false}
            placeholder="ws://192.168.0.10:8787/ws"
            className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground outline-none focus:border-pedal"
          />
        </label>
        <button
          type="button"
          disabled={!!busy || mode === 'device'}
          onClick={() => void submit()}
          className="self-start rounded-lg bg-pedal px-3 py-1.5 text-xs font-semibold text-pedal-ink hover:brightness-110 disabled:opacity-40"
        >
          Conectar via relay
        </button>
        {mode === 'device' && <p className="text-muted">Já conectado. Use “Desconectar” acima para trocar de relay ou voltar ao USB.</p>}
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <p className="text-[10px] text-muted/80">
          Segurança: o relay só aceita conexões da sua rede local; evite redes Wi-Fi públicas ou use o token opcional (RELAY_TOKEN).
        </p>
      </div>
    </details>
  )
}
