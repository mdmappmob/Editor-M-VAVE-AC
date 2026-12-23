export type MidiStatus =
  | 'idle'
  | 'unsupported'
  | 'requesting'
  | 'denied'
  | 'no-device'
  | 'busy'
  | 'connected'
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
  send(bytes: number[]): void
  onMessage(cb: (data: Uint8Array) => void): () => void
  isOpen(): boolean
}

export class MidiPortBusyError extends Error {
  constructor(portName: string) {
    super(`Porta MIDI "${portName}" ocupada por outro programa. Feche o CubeSuite.exe e tente novamente.`)
    this.name = 'MidiPortBusyError'
  }
}

const CUBE_PORT_PATTERN = /cube|m-?vave|cuvave/i

let access: MIDIAccess | null = null
let input: MIDIInput | null = null
let output: MIDIOutput | null = null
const listeners = new Set<(data: Uint8Array) => void>()
let outgoingLogger: ((bytes: number[]) => void) | null = null

export function isWebMidiSupported(): boolean {
  return typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator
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
    if (ev.data) listeners.forEach((l) => l(ev.data as Uint8Array))
  }
  input = i
  output = o
}

export function closePorts() {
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

export function setOutgoingLogger(fn: (bytes: number[]) => void) {
  outgoingLogger = fn
}

export const midiIO: MidiIO = {
  send(bytes) {
    if (!output) throw new Error('Nenhuma porta MIDI de saída aberta.')
    output.send(bytes)
    outgoingLogger?.(bytes)
  },
  onMessage(cb) {
    listeners.add(cb)
    return () => listeners.delete(cb)
  },
  isOpen: () => output !== null,
}
