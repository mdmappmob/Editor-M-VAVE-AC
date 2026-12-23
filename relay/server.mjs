#!/usr/bin/env node
/**
 * Cube Baby AC — relay Wi-Fi local.
 *
 * Roda no PC conectado ao pedal via USB: abre a porta USB-MIDI, serve o app já
 * compilado (`dist/`) e expõe um WebSocket em `/ws` para outros aparelhos da mesma
 * rede Wi-Fi (celular, tablet, outro PC) controlarem o pedal pelo navegador.
 *
 * Uso:
 *   pnpm run build            (na raiz do projeto, uma vez)
 *   pnpm run relay            (ou: node relay/server.mjs)
 *   node relay/server.mjs --port 8787 --midi "USB2.0"
 *   node relay/server.mjs --list
 *   RELAY_TOKEN=segredo node relay/server.mjs   (exige ?token=segredo na URL do WS)
 *   node relay/server.mjs --mock                (backend falso, só para testes)
 *
 * Segurança: o relay escuta na rede local por padrão (0.0.0.0). Qualquer aparelho que
 * alcance o endereço pode enviar MIDI ao pedal; use só em rede confiável, ou restrinja
 * com --host 127.0.0.1 ou RELAY_TOKEN. O envio manual de bytes continua sujeito às
 * travas do app (flash só na área de IRs, chip conferido no handshake).
 */
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

// ---------------------------------------------------------------------------
// Argumentos
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = {
    port: Number(process.env.RELAY_PORT ?? 8787),
    host: process.env.RELAY_HOST ?? '0.0.0.0',
    midi: process.env.RELAY_MIDI ?? '',
    dist: process.env.RELAY_DIST ?? path.join(ROOT, 'dist'),
    token: process.env.RELAY_TOKEN ?? '',
    mock: process.env.RELAY_MOCK === '1' || argv.includes('--mock'),
    list: false,
    help: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const next = () => {
      const v = argv[++i]
      if (v === undefined) fail(`Faltou valor depois de ${a}`)
      return v
    }
    if (a === '--port') args.port = Number(next())
    else if (a === '--host') args.host = next()
    else if (a === '--midi') args.midi = next()
    else if (a === '--dist') args.dist = path.resolve(next())
    else if (a === '--token') args.token = next()
    else if (a === '--mock') args.mock = true
    else if (a === '--list') args.list = true
    else if (a === '--help' || a === '-h') args.help = true
  }
  if (!Number.isInteger(args.port) || args.port < 1 || args.port > 65535) fail('Porta inválida.')
  return args
}

function fail(message) {
  console.error(`\n[relay] ${message}\n`)
  process.exit(1)
}

const HELP = `
Cube Baby AC — relay Wi-Fi local

  node relay/server.mjs [opções]

  --port <n>       porta HTTP/WebSocket (padrão 8787; env RELAY_PORT)
  --host <addr>    interface (padrão 0.0.0.0 = rede local; env RELAY_HOST)
  --midi <texto>   texto para achar a porta MIDI (padrão automático: Cube / USB2.0 Device / USB-Midi)
  --dist <pasta>   build do app (padrão ../dist)
  --token <txt>    exige ?token=<txt> na conexão WebSocket (env RELAY_TOKEN)
  --list           lista as portas MIDI e sai
  --mock           backend MIDI falso (testes, sem pedal)
`

// ---------------------------------------------------------------------------
// Backends MIDI
// ---------------------------------------------------------------------------

// No Windows (WinMM) o pedal aparece como "USB-Midi"; no Linux, "USB2.0 Device MIDI 1".
// "Microsoft GS Wavetable Synth" é só saída e nunca casaria com um nome de entrada.
const CUBE_PORT_PATTERN = /cube|m-?vave|cuvave|usb2\.0 device|smartlink|usb[-\s]?midi/i

async function realBackend(selector) {
  const midi = (await import('@julusian/midi')).default
  const listPorts = () => {
    const input = new midi.Input()
    const names = Array.from({ length: input.getPortCount() }, (_, i) => input.getPortName(i))
    return names
  }
  let names
  try {
    names = listPorts()
  } catch (e) {
    throw new Error(`Não foi possível inicializar o MIDI (${e.message}).`)
  }
  return {
    mock: false,
    names,
    open() {
      const input = new midi.Input()
      const output = new midi.Output()
      const inNames = Array.from({ length: input.getPortCount() }, (_, i) => input.getPortName(i))
      const outNames = Array.from({ length: output.getPortCount() }, (_, i) => output.getPortName(i))
      const match = (name) => (selector ? name.toLowerCase().includes(selector.toLowerCase()) : CUBE_PORT_PATTERN.test(name))
      const inIndex = inNames.findIndex(match)
      const outIndex = outNames.findIndex(match)
      if (inIndex < 0 || outIndex < 0) {
        input.closePort?.()
        output.closePort?.()
        const visible = [...new Set([...inNames, ...outNames])]
        const detail =
          visible.length > 0
            ? ` Portas MIDI visíveis para o sistema: ${visible.map((n) => `"${n}"`).join(', ')} — rode com --midi "<parte do nome>".`
            : ' O Windows não está expondo nenhuma porta MIDI para o Node: confira o cabo USB, se o pedal está ligado e se o CubeSuite.exe está fechado; depois rode --list.'
        throw new Error(
          `Nenhuma porta MIDI ${selector ? `com "${selector}"` : 'do Cube Baby AC'} encontrada.${detail}`,
        )
      }
      input.ignoreTypes(false, true, true) // não ignorar SysEx; ignorar timing/active sensing
      input.openPort(inIndex)
      output.openPort(outIndex)
      return {
        name: `${inNames[inIndex]} → ${outNames[outIndex]}`,
        onMessage(cb) {
          input.on('message', (_deltaTime, message) => cb(Uint8Array.from(message)))
        },
        send(bytes) {
          output.sendMessage(Array.from(bytes))
        },
        close() {
          try {
            input.closePort()
          } catch {}
          try {
            output.closePort()
          } catch {}
        },
      }
    },
  }
}

/** Backend falso (--mock): responde o suficiente para testar o app sem pedal. */
function mockBackend() {
  const bytesToHex = (a) => Array.from(a, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ')
  const hexToBytes = (s) => s.trim().split(/\s+/).map((x) => parseInt(x, 16))
  const pack7 = (data) => {
    const out = []
    let acc = 0
    let bits = 0
    for (const b of data) {
      acc |= (b & 0xff) << bits
      bits += 8
      while (bits >= 7) {
        out.push(acc & 0x7f)
        acc >>>= 7
        bits -= 7
      }
    }
    if (bits > 0) out.push(acc & 0x7f)
    return out
  }
  const unpack7 = (data) => {
    const out = []
    let acc = 0
    let bits = 0
    for (const b of data) {
      acc |= (b & 0x7f) << bits
      bits += 7
      while (bits >= 8) {
        out.push(acc & 0xff)
        acc >>>= 8
        bits -= 8
      }
    }
    return out
  }
  const checksum = (data) => ~data.reduce((s, b) => (s + (b & 0xff)) & 0xff, 0) & 0xff
  const buildFrame = (cmd, data = []) => {
    const len = data.length
    const raw = [0x00, 0x59, cmd, len & 0xff, (len >> 8) & 0xff, (len >> 16) & 0xff, ...data, checksum(data)]
    return Uint8Array.from([0xf0, ...pack7(raw), 0xf7])
  }
  const parseFrame = (sysex) => {
    const raw = unpack7(sysex.subarray(1, sysex.length - 1))
    if (raw.length < 7 || raw[0] !== 0x00 || raw[1] !== 0x59) throw new Error('frame inválido')
    const cmd = raw[2]
    const len = raw[3] | (raw[4] << 8) | (raw[5] << 16)
    const data = raw.slice(6, 6 + len)
    if (raw[6 + len] !== checksum(data)) throw new Error('checksum inválido')
    return { cmd, data }
  }

  const read32 = (a, o) => (a[o] | (a[o + 1] << 8) | (a[o + 2] << 16) | (a[o + 3] << 24)) >>> 0
  const read24 = (a, o) => a[o] | (a[o + 1] << 8) | (a[o + 2] << 16)
  const IR_BASE = 0x69000
  const flash = new Uint8Array(0x10000).fill(0xff)
  const presets = new Uint8Array(48)
  // Preset A real (captura do AC): TREB 45, MID 31, BASS 60, TIME 34, MOD 6, VOLUME 95, ANTI FB 2, SPACE 4, COMP 2, IR CAB 0, seções 1/1/1
  presets.set(hexToBytes('2D 1F 3C 22 06 5F 02 04 02 00 01 01 01 00 00 00'), 0)
  const info = new Uint8Array(20)
  new DataView(info.buffer).setUint32(0, 1, true)
  new DataView(info.buffer).setUint32(4, 0x4fce, true)
  new DataView(info.buffer).setUint32(8, 0x30000, true)
  new DataView(info.buffer).setUint32(12, 0x60000, true)
  new DataView(info.buffer).setUint32(16, IR_BASE, true)

  const read = (bank, addr, len) => {
    if (bank === 5 && addr === 0) return presets.slice(0, len)
    if (bank === 0 && addr === 0x2100) return info.slice(0, len)
    if (bank === 0 && addr >= IR_BASE) return flash.slice(addr - IR_BASE, addr - IR_BASE + len)
    return new Uint8Array(len).fill(0xff)
  }
  const handle = (frame) => {
    if (frame.cmd === 0x11) {
      const name = [...'SINCO-CubeBaby'].map((c) => c.charCodeAt(0))
      return [buildFrame(0x11, [...name, 0, 0, 0, 0, 0, 0, 0, 0])]
    }
    if (frame.cmd === 0x12) return [buildFrame(0x12, [1, 0, 0, 0, 0, 0])]
    if (frame.cmd === 0x23) {
      const bank = frame.data[0]
      const addr = read32(frame.data, 1)
      const len = read24(frame.data, 5)
      return [buildFrame(0x23, [...frame.data.slice(0, 8), ...read(bank, addr, len)])]
    }
    if (frame.cmd === 0x22) {
      const bank = frame.data[0]
      const addr = read32(frame.data, 1)
      const payload = frame.data.slice(8)
      if (bank === 5 && addr === 0) presets.set(payload, 0)
      if (bank === 0 && addr >= IR_BASE) flash.set(payload, addr - IR_BASE)
      return [buildFrame(0x00, [0])]
    }
    if (frame.cmd === 0x21) {
      const addr = read32(frame.data, 1)
      if (addr >= IR_BASE) flash.fill(0xff, addr - IR_BASE, addr - IR_BASE + 0x1000)
      return [buildFrame(0x00, [0])]
    }
    return []
  }

  return {
    mock: true,
    names: ['Cube Baby AC (mock)'],
    open() {
      const listeners = []
      return {
        name: 'Cube Baby AC (mock)',
        onMessage(cb) {
          listeners.push(cb)
        },
        send(bytes) {
          try {
            const frame = parseFrame(Uint8Array.from(bytes))
            for (const reply of handle(frame)) queueMicrotask(() => listeners.forEach((l) => l(reply)))
          } catch (e) {
            console.error(`[relay:mock] ${e.message}: ${bytesToHex(bytes).slice(0, 80)}`)
          }
        },
        close() {},
      }
    },
  }
}

// ---------------------------------------------------------------------------
// HTTP estático (dist/) + WebSocket /ws
// ---------------------------------------------------------------------------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
}

function makeStaticHandler(distDir) {
  const root = path.resolve(distDir)
  return (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end('Method Not Allowed')
      return
    }
    let pathname
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://relay.local').pathname)
    } catch {
      res.writeHead(400).end('Bad Request')
      return
    }
    if (pathname.includes('\0')) {
      res.writeHead(400).end('Bad Request')
      return
    }
    const rel = pathname === '/' ? '/index.html' : pathname
    const file = path.resolve(root, `.${rel}`)
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403).end('Forbidden')
      return
    }
    fs.stat(file, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404 — não encontrado')
        return
      }
      const type = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': stat.size,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'Cache-Control': rel === '/index.html' ? 'no-cache' : 'public, max-age=3600',
      })
      if (req.method === 'HEAD') res.end()
      else fs.createReadStream(file).pipe(res)
    })
  }
}

function lanAddresses() {
  const out = []
  for (const list of Object.values(os.networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) out.push(net.address)
    }
  }
  return out
}

// ---------------------------------------------------------------------------

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.help) {
    console.log(HELP)
    return
  }
  const backend = args.mock ? mockBackend() : await realBackend(args.midi)
  if (args.list) {
    console.log('[relay] Portas MIDI encontradas:')
    if (backend.names.length === 0) console.log('  (nenhuma — o pedal está ligado no USB? O CubeSuite está fechado?)')
    for (const name of backend.names) console.log(`  - ${name}`)
    return
  }

  let link
  try {
    link = backend.open()
  } catch (e) {
    fail(e.message)
  }

  if (!fs.existsSync(path.join(args.dist, 'index.html'))) {
    fail(`Build do app não encontrado em ${args.dist}. Rode "pnpm run build" na raiz do projeto primeiro.`)
  }

  const clients = new Set()
  const broadcast = (bytes) => {
    for (const ws of clients) {
      if (ws.readyState === ws.OPEN) ws.send(bytes, { binary: true })
    }
  }
  link.onMessage((bytes) => broadcast(bytes))

  const server = http.createServer(makeStaticHandler(args.dist))
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 })

  server.on('upgrade', (req, socket, head) => {
    let url
    try {
      url = new URL(req.url, 'http://relay.local')
    } catch {
      socket.destroy()
      return
    }
    if (url.pathname !== '/ws') {
      socket.destroy()
      return
    }
    if (args.token && url.searchParams.get('token') !== args.token) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n')
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req))
  })

  wss.on('connection', (ws) => {
    clients.add(ws)
    ws.send(JSON.stringify({ type: 'hello', ok: true, port: link.name, mock: backend.mock }))
    ws.on('message', (data, isBinary) => {
      if (!isBinary) {
        try {
          const msg = JSON.parse(data.toString())
          if (msg?.type === 'ping') ws.send(JSON.stringify({ type: 'pong' }))
        } catch {}
        return
      }
      try {
        link.send(new Uint8Array(data))
      } catch (e) {
        console.error(`[relay] falha ao enviar ao pedal: ${e.message}`)
      }
    })
    ws.on('close', () => clients.delete(ws))
    ws.on('error', () => clients.delete(ws))
  })

  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') fail(`A porta ${args.port} já está em uso. Use --port <outra>.`)
    fail(e.message)
  })

  server.listen(args.port, args.host, () => {
    const ips = lanAddresses()
    const lines = [
      '',
      'Cube Baby AC — relay Wi-Fi',
      `  MIDI aberto: ${link.name}${backend.mock ? '  [MOCK — sem pedal]' : ''}`,
      `  Neste PC:    http://localhost:${args.port}/?relay=1`,
      ...ips.map((ip) => `  No celular:  http://${ip}:${args.port}/?relay=1  (mesma rede Wi-Fi)`),
      `  WebSocket:   ws://${ips[0] ?? 'localhost'}:${args.port}/ws`,
      args.token
        ? '  Token:       ativo (RELAY_TOKEN) — acrescente ?token=... ao endereço do app'
        : '  Token:       inativo — qualquer aparelho na sua rede pode controlar o pedal (use em rede confiável)',
      '  Lembrete:    feche o CubeSuite.exe antes. Ctrl+C encerra o relay.',
      '',
    ]
    console.log(lines.join('\n'))
  })

  const shutdown = () => {
    for (const ws of clients) ws.close()
    wss.close()
    server.close()
    link.close()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}

main().catch((e) => fail(e.message))
