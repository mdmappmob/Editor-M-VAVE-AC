import type { MidiIO } from './midi'

export interface RelayConnection {
  io: MidiIO
  /** URL final do WebSocket (ws://host:port/ws) */
  url: string
  /** Nome da porta MIDI aberta no PC do relay */
  port: string
  /** Avisa quando a conexão cair depois de estabelecida */
  onClose(cb: () => void): void
  close(): void
}

/**
 * Aceita "192.168.0.10:8787", "ws://192.168.0.10:8787" ou a URL completa.
 * Sem caminho, usa `/ws` (rota do relay).
 */
export function normalizeRelayUrl(input: string, defaultHost?: string): string {
  let raw = input.trim()
  if (!raw) {
    const host = defaultHost ?? (typeof location !== 'undefined' ? location.host : '')
    if (!host) throw new Error('Informe o endereço do relay (ex.: ws://192.168.0.10:8787/ws).')
    raw = `${typeof location !== 'undefined' && location.protocol === 'https:' ? 'wss' : 'ws'}://${host}`
  }
  if (/^https?:\/\//i.test(raw)) raw = raw.replace(/^http/i, 'ws')
  if (!/^wss?:\/\//i.test(raw)) raw = `ws://${raw}`
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error(`Endereço de relay inválido: "${input}". Exemplo: ws://192.168.0.10:8787/ws`)
  }
  if (!url.pathname || url.pathname === '/') url.pathname = '/ws'
  return url.toString()
}

/**
 * Abre a conexão WebSocket com o relay local. Mensagens binárias= MIDI/SysEx cru;
 * texto = JSON de controle (hello/ping). O `hello` confirma que é mesmo um relay
 * com porta MIDI aberta.
 */
export function openRelay(
  input: string,
  onOutgoing?: (bytes: ArrayLike<number>) => void,
  timeoutMs = 5000,
): Promise<RelayConnection> {
  const url = normalizeRelayUrl(input)
  return new Promise((resolve, reject) => {
    if (typeof WebSocket === 'undefined') {
      reject(new Error('WebSocket indisponível neste navegador.'))
      return
    }
    let ws: WebSocket
    try {
      ws = new WebSocket(url)
    } catch (e) {
      reject(new Error(`Não foi possível abrir ${url}: ${e instanceof Error ? e.message : String(e)}`))
      return
    }
    ws.binaryType = 'arraybuffer'

    const listeners = new Set<(data: Uint8Array) => void>()
    let closeCb: (() => void) | null = null
    let settled = false

    const conn: RelayConnection = {
      url,
      port: '',
      io: {
        send(bytes) {
          if (ws.readyState !== WebSocket.OPEN) throw new Error('Relay Wi-Fi desconectado.')
          ws.send(Uint8Array.from(bytes))
          onOutgoing?.(bytes)
        },
        onMessage(cb) {
          listeners.add(cb)
          return () => {
            listeners.delete(cb)
          }
        },
        isOpen: () => ws.readyState === WebSocket.OPEN,
      },
      onClose(cb) {
        closeCb = cb
      },
      close() {
        closeCb = null
        try {
          ws.close()
        } catch {
          // já fechado
        }
      },
    }

    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try {
        ws.close()
      } catch {
        // ignora
      }
      reject(new Error(`Sem resposta do relay em ${url}. Confira o endereço e se os aparelhos estão na mesma rede Wi-Fi.`))
    }, timeoutMs)

    const failBeforeReady = (message: string) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        ws.close()
      } catch {
        // ignora
      }
      reject(new Error(message))
    }

    ws.onmessage = (ev) => {
      const data = ev.data as unknown
      if (typeof data === 'string') {
        try {
          const msg = JSON.parse(data) as { type?: string; port?: string }
          if (!settled && msg?.type === 'hello') {
            settled = true
            clearTimeout(timer)
            conn.port = typeof msg.port === 'string' ? msg.port : 'MIDI'
            resolve(conn)
          }
        } catch {
          // mensagem de texto desconhecida: ignora
        }
        return
      }
      let bytes: Uint8Array | null = null
      if (data instanceof ArrayBuffer) bytes = new Uint8Array(data)
      else if (ArrayBuffer.isView(data)) bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
      if (bytes) listeners.forEach((listener) => listener(bytes))
    }
    ws.onerror = () => failBeforeReady(`Não foi possível conectar ao relay em ${url}.`)
    ws.onclose = (ev) => {
      if (!settled) {
        failBeforeReady(`O relay em ${url} fechou a conexão (código ${ev.code}${ev.reason ? `: ${ev.reason}` : ''}).`)
        return
      }
      closeCb?.()
    }
  })
}
