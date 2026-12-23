import { useId } from 'react'
import { ExternalLink, TriangleAlert, Usb } from 'lucide-react'
import { isEmbedded, isFirefoxBrowser, type MidiStatus } from '../../lib/midi'
import { useEditor } from '../../store/editor'

const STATUS_LABEL: Record<MidiStatus, { text: string; tone: string }> = {
  idle: { text: 'Desconectado', tone: 'text-muted' },
  unsupported: { text: 'Web MIDI indisponível', tone: 'text-danger' },
  requesting: { text: 'Solicitando acesso…', tone: 'text-pedal' },
  denied: { text: 'Permissão negada', tone: 'text-danger' },
  'no-device': { text: 'Pedal não encontrado', tone: 'text-pedal' },
  blocked: { text: 'Bloqueado pelo preview', tone: 'text-danger' },
  busy: { text: 'Porta MIDI ocupada', tone: 'text-danger' },
  connected: { text: 'Conectado (USB-MIDI)', tone: 'text-active' },
  'connected-relay': { text: 'Conectado (relay Wi-Fi)', tone: 'text-active' },
  error: { text: 'Erro de conexão', tone: 'text-danger' },
}

const selectClass = 'w-full rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground outline-none focus:border-pedal'

export function ConnectionCard() {
  const uid = useId()
  const midi = useEditor((s) => s.midi)
  const mode = useEditor((s) => s.mode)
  const device = useEditor((s) => s.device)
  const connect = useEditor((s) => s.connect)
  const disconnect = useEditor((s) => s.disconnect)
  const selectPorts = useEditor((s) => s.selectPorts)
  const openSelectedPorts = useEditor((s) => s.openSelectedPorts)

  const status = STATUS_LABEL[midi.status]
  const firefox = isFirefoxBrowser()
  const isConnected = midi.status === 'connected' || midi.status === 'connected-relay'
  const inputs = midi.ports.filter((p) => p.type === 'input')
  const outputs = midi.ports.filter((p) => p.type === 'output')
  const showPortPicker = midi.ports.length > 0 && mode !== 'device'

  return (
    <div className="flex flex-col gap-3">
      <div role="note" className="flex items-start gap-2 rounded-xl border border-pedal/40 bg-pedal/10 px-3 py-2.5 text-xs leading-relaxed text-pedal">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          <strong className="font-semibold">Feche o CubeSuite.exe antes de conectar.</strong> A porta USB-MIDI só pode ser aberta por um
          programa de cada vez.
        </span>
      </div>

      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-semibold tracking-wider text-muted">CONEXÃO MIDI</h2>
        <span className={`flex items-center gap-1.5 text-xs font-semibold ${status.tone}`}>
          <span aria-hidden="true" className="size-2 rounded-full bg-current" />
          {status.text}
        </span>
      </div>
      <p role="status" className="text-xs leading-relaxed text-muted">
        {midi.message}
      </p>

      {isConnected && device && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg border border-border bg-background px-3 py-2 text-[11px]">
          <dt className="text-muted">Modelo</dt>
          <dd className="text-right text-foreground">Cube Baby AC</dd>
          <dt className="text-muted">Firmware</dt>
          <dd className="text-right font-mono text-foreground">{device.version}</dd>
          <dt className="text-muted">Chip</dt>
          <dd className="text-right font-mono text-foreground">0x{device.chipId.toString(16).toUpperCase()}</dd>
          <dt className="text-muted">Área de IR</dt>
          <dd className="text-right font-mono text-foreground">0x{device.irBase.toString(16).toUpperCase()}</dd>
        </dl>
      )}

      {isEmbedded() && !isConnected && (
        <a
          href={window.location.href}
          target="_blank"
          rel="noopener"
          className="flex items-center justify-center gap-1.5 rounded-lg border border-pedal/50 px-3 py-2 text-xs font-semibold text-pedal hover:bg-pedal/10"
        >
          <ExternalLink className="size-3.5" aria-hidden="true" />
          Abrir editor em nova aba (recomendado para USB-MIDI)
        </a>
      )}

      {midi.status === 'denied' && (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-danger/50 px-3 py-2.5 text-xs leading-relaxed text-danger">
          <p className="font-semibold">{firefox ? 'Como liberar o MIDI no Firefox:' : 'Como liberar o MIDI neste site:'}</p>
          {firefox ? (
            <ol className="flex list-decimal flex-col gap-1 pl-4 text-foreground/90">
              <li>
                Clique em “Conectar via USB-MIDI”: o Firefox mostra um aviso no alto da janela pedindo para instalar o{' '}
                <strong>complemento de permissão do site</strong> — aceite.
              </li>
              <li>
                Se o aviso não aparecer: abra <span className="font-mono">about:addons</span> → Extensões, remova o complemento de
                permissão deste site (se existir), recarregue a página e tente de novo.
              </li>
              <li>
                O Firefox é mais restritivo com MIDI/SysEx; se continuar sem aviso, use <strong>Chrome ou Edge</strong>.
              </li>
            </ol>
          ) : (
            <>
              <ol className="flex list-decimal flex-col gap-1 pl-4 text-foreground/90">
                <li>Clique no ícone de ajustes (ou no cadeado) à esquerda do endereço.</li>
                <li>
                  Abra “Permissões do site” (ou “Configurações do site”) → <strong>Dispositivos MIDI</strong> → <strong>Permitir</strong>.
                </li>
                <li>Recarregue a página e clique em “Conectar via USB-MIDI”; escolha “Permitir” no aviso do navegador.</li>
              </ol>
              <p className="text-muted">
                Atalho: digite <span className="font-mono text-foreground/90">chrome://settings/content/midi</span> (ou{' '}
                <span className="font-mono text-foreground/90">edge://settings/content/midi</span>) na barra de endereços e remova o
                bloqueio deste site.
              </p>
            </>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="self-start rounded-lg border border-danger/50 px-2.5 py-1 font-semibold hover:bg-danger/10"
          >
            Recarregar página
          </button>
        </div>
      )}

      {midi.status === 'busy' && (
        <p role="alert" className="rounded-lg border border-danger/50 px-3 py-2 text-xs leading-relaxed text-danger">
          Outro programa (provavelmente o CubeSuite.exe) está usando a porta. Feche-o, aguarde alguns segundos e clique em
          “Tentar novamente”.
        </p>
      )}

      {showPortPicker && (
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-1 text-[11px] text-muted" htmlFor={`${uid}-in`}>
            Entrada
            <select id={`${uid}-in`} className={selectClass} value={midi.inputId ?? ''} onChange={(e) => selectPorts(e.target.value || null, midi.outputId)}>
              <option value="">Selecione…</option>
              {inputs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-muted" htmlFor={`${uid}-out`}>
            Saída
            <select id={`${uid}-out`} className={selectClass} value={midi.outputId ?? ''} onChange={(e) => selectPorts(midi.inputId, e.target.value || null)}>
              <option value="">Selecione…</option>
              {outputs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {mode === 'device' ? (
        <button type="button" onClick={disconnect} className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface-2">
          Desconectar
        </button>
      ) : showPortPicker ? (
        <button
          type="button"
          disabled={!midi.inputId || !midi.outputId}
          onClick={() => void openSelectedPorts()}
          className="flex items-center justify-center gap-2 rounded-lg bg-active px-3 py-2 text-sm font-semibold text-background hover:brightness-110 disabled:opacity-40"
        >
          <Usb className="size-4" aria-hidden="true" />
          {midi.status === 'busy' ? 'Tentar novamente' : 'Abrir portas'}
        </button>
      ) : (
        <button
          type="button"
          disabled={midi.status === 'requesting'}
          onClick={() => void connect()}
          className="flex items-center justify-center gap-2 rounded-lg bg-active px-3 py-2 text-sm font-semibold text-background hover:brightness-110 disabled:opacity-50"
        >
          <Usb className="size-4" aria-hidden="true" />
          Conectar via USB-MIDI
        </button>
      )}
    </div>
  )
}
