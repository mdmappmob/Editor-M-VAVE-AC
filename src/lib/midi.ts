export type MidiStatus =
  | 'idle'
  | 'unsupported'
  | 'requesting'
  | 'denied'
  | 'no-device'
  | 'blocked'
  | 'busy'
  | 'connected'
  | 'connected-relay'
  | 'error'

export interface PortInfo {
  id: string
  name: string
  manufacturer: string
  type: 'input' | 'output'
  state: string
  connection: string
}

export interface MidiIO {
  send(bytes: ArrayLike<number>): void
  onMessage(cb: (data: Uint8Array) => void): () => void
  isOpen(): boolean
}

export class MidiPortBusyError extends Error {
  constructor(portName: string) {
    super(`Porta MIDI "${portName}" ocupada por outro programa. Feche o CubeSuite.exe e tente novamente.`)
    this.name = 'MidiPortBusyError'
  }
}

// O Cube Baby AC aparece como "USB2.0 Device" (SmartlinkTechnology, 301a:5555) no USB.
const CUBE_PORT_PATTERN = /cube|m-?vave|cuvave|usb2\.0 device|smartlink/i

let access: MIDIAccess | null = null
let input: MIDIInput | null = null
let output: MIDIOutput | null = null
const listeners = new Set<(data: Uint8Array) => void>()
let outgoingLogger: ((bytes: ArrayLike<number>) => void) | null = null

export function isWebMidiSupported(): boolean {
  return typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator
}

/** O preview do v0 roda em iframe; sem allow="midi" a Permissions Policy bloqueia o Web MIDI. */
export function isMidiBlockedByPolicy(): boolean {
  if (typeof document === 'undefined') return false
  const doc = document as Document & {
    permissionsPolicy?: { allowsFeature(feature: string): boolean }
    featurePolicy?: { allowsFeature(feature: string): boolean }
  }
  const policy = doc.permissionsPolicy ?? doc.featurePolicy
  try {
    return policy ? !policy.allowsFeature('midi') : false
  } catch {
    return false
  }
}

export function isPolicyError(e: unknown): boolean {
  return e instanceof DOMException && /permissions policy|disallowed/i.test(e.message)
}

export function isFirefoxBrowser(): boolean {
  return typeof navigator !== 'undefined' && /firefox\//i.test(navigator.userAgent)
}

/** Estado da permissão "Dispositivos MIDI" do site, quando disponível (Firefox exige o campo sysex). */
export async function queryMidiPermission(): Promise<PermissionState | 'unknown'> {
  try {
    if (typeof navigator === 'undefined' || !navigator.permissions) return 'unknown'
    const status = await navigator.permissions.query({ name: 'midi', sysex: true } as unknown as PermissionDescriptor)
    return status.state
  } catch {
    return 'unknown'
  }
}

export function isEmbedded(): boolean {
  try {
    return window.self !== window.top
  } catch {
    return true
  }
}

export async function requestAccess(): Promise<MIDIAccess> {
  access = await navigator.requestMIDIAccess({ sysex: true })
  return access
}

export function onStateChange(cb: () => void) {
  if (access) access.onstatechange = () => cb()
}

export function listPorts(): PortInfo[] {
  if (!access) return []
  const toInfo = (p: MIDIPort): PortInfo => ({
    id: p.id,
    name: p.name ?? 'Sem nome',
    manufacturer: p.manufacturer ?? '',
    type: p.type,
    state: p.state,
    connection: p.connection,
  })
  return [...Array.from(access.inputs.values(), toInfo), ...Array.from(access.outputs.values(), toInfo)]
}

export function autoDetect(ports: PortInfo[]): { inputId: string | null; outputId: string | null } {
  const match = (p: PortInfo) => CUBE_PORT_PATTERN.test(`${p.name} ${p.manufacturer}`)
  return {
    inputId: ports.find((p) => p.type === 'input' && match(p))?.id ?? null,
    outputId: ports.find((p) => p.type === 'output' && match(p))?.id ?? null,
  }
}

const isBusyError = (e: unknown) =>
  e instanceof DOMException && (e.name === 'InvalidAccessError' || e.name === 'InvalidStateError')

// SysEx pode chegar fatiado ou junto com outras mensagens; reagrupamos entre F0 e F7.
let sysexBuffer: number[] | null = null

function emitMessage(data: Uint8Array) {
  listeners.forEach((listener) => listener(data))
}

function ingest(chunk: Uint8Array) {
  for (const byte of chunk) {
    if (byte >= 0xf8) continue // bytes de tempo real podem aparecer no meio de tudo
    if (sysexBuffer) {
      sysexBuffer.push(byte)
      if (byte === 0xf7) {
        const message = Uint8Array.from(sysexBuffer)
        sysexBuffer = null
        emitMessage(message)
      }
    } else if (byte === 0xf0) {
      sysexBuffer = [0xf0]
    }
  }
}

export async function openPorts(inputId: string, outputId: string): Promise<void> {
  if (!access) throw new Error('Acesso MIDI não concedido.')
  closePorts()
  const i = access.inputs.get(inputId)
  const o = access.outputs.get(outputId)
  if (!i || !o) throw new Error('Porta MIDI selecionada não encontrada.')

  for (const port of [i, o]) {
    try {
      await port.open()
    } catch (e) {
      if (isBusyError(e)) throw new MidiPortBusyError(port.name ?? port.id)
      throw e
    }
    if (port.connection !== 'open') throw new MidiPortBusyError(port.name ?? port.id)
  }

  i.onmidimessage = (ev) => {
    if (ev.data) ingest(ev.data as Uint8Array)
  }
  input = i
  output = o
}

export function closePorts() {
  sysexBuffer = null
  if (input) {
    input.onmidimessage = null
    void input.close()
  }
  if (output) void output.close()
  input = null
  output = null
}

export function openPortsStillPresent(): boolean {
  return input?.state === 'connected' && output?.state === 'connected'
}

export function setOutgoingLogger(fn: (bytes: ArrayLike<number>) => void) {
  outgoingLogger = fn
}

export const midiIO: MidiIO = {
  send(bytes) {
    if (!output) throw new Error('Nenhuma porta MIDI de saída aberta.')
    output.send(Array.from(bytes))
    outgoingLogger?.(bytes)
  },
  onMessage(cb) {
    listeners.add(cb)
    return () => {
      listeners.delete(cb)
    }
  },
  isOpen: () => output !== null,
}
