/**
 * Camada SysEx do M-VAVE Cube Baby AC — STUBS.
 *
 * NENHUM comando SysEx específico do pedal está implementado aqui de propósito.
 * O protocolo do Cube Baby AC não é documentado publicamente; inventar bytes pode
 * corromper presets ou slots de IR. Cada função abaixo marca exatamente onde plugar
 * o protocolo real assim que ele for confirmado.
 *
 * Fontes de referência para preencher os TODOs:
 *  - cubecontrol (projeto comunitário de engenharia reversa do protocolo Cube Baby):
 *    usar como referência de framing, cabeçalho do fabricante, checksum e IDs de parâmetro.
 *  - Capturas USB do CubeSuite.exe (app oficial da M-VAVE): capturar com USBPcap + Wireshark
 *    as trocas de "ler preset", "gravar preset" e "carregar IR" e comparar com o cubecontrol.
 *  - BlackboxEdit: referência apenas de UX (canvas de nós). Não reaproveitar o protocolo dele.
 *
 * Fluxo sugerido para cada comando:
 *  1. Montar o corpo da requisição a partir do protocolo confirmado.
 *  2. io.send(wrapSysEx(body)).
 *  3. await waitForSysEx(io, match, timeout) para a resposta.
 *  4. Decodificar / validar checksum e converter para os tipos do editor.
 */
import type { MidiIO } from './midi'
import type { ModuleId, ParamId, Preset, PresetSlot } from './params'
import type { IrPayload } from './types'

export class ProtocolNotImplementedError extends Error {
  constructor(fn: string) {
    super(`${fn}(): protocolo SysEx ainda não implementado — ver src/lib/sysex.ts (TODO cubecontrol / CubeSuite.exe).`)
    this.name = 'ProtocolNotImplementedError'
  }
}

/**
 * Recursos que dependem do protocolo. Mantenha `false` até haver confirmação.
 * chainReorder: a reordenação física da cadeia NÃO é habilitada na UI enquanto for false.
 */
export const CAPABILITIES = {
  chainReorder: false,
  realtimeParameterChange: false,
  moduleBypass: false,
} as const

// ---------------------------------------------------------------------------
// Utilitários genéricos de MIDI (padrão MIDI 1.0, não específicos do pedal)
// ---------------------------------------------------------------------------

export const SYSEX_START = 0xf0
export const SYSEX_END = 0xf7

export function bytesToHex(bytes: ArrayLike<number>): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ')
}

export function hexToBytes(hex: string): number[] {
  const clean = hex.replace(/0x/gi, '').replace(/[^0-9a-f]/gi, ' ').trim()
  if (!clean) throw new Error('Nenhum byte informado.')
  const parts = clean.split(/\s+/)
  return parts.map((part) => {
    if (!/^[0-9a-f]{1,2}$/i.test(part)) throw new Error(`Byte inválido: "${part}"`)
    return parseInt(part, 16)
  })
}

export function isSysEx(bytes: ArrayLike<number>): boolean {
  return bytes.length >= 2 && bytes[0] === SYSEX_START && bytes[bytes.length - 1] === SYSEX_END
}

/** Envolve um corpo (sem F0/F7) em uma mensagem SysEx. Os bytes do corpo devem ser 7-bit. */
export function wrapSysEx(body: number[]): number[] {
  if (body.some((b) => b < 0 || b > 0x7f)) throw new Error('Corpo SysEx deve conter apenas bytes 7-bit (0x00–0x7F).')
  return [SYSEX_START, ...body, SYSEX_END]
}

/** Aguarda a próxima mensagem SysEx que satisfaça `match`. */
export function waitForSysEx(
  io: MidiIO,
  match: (bytes: Uint8Array) => boolean,
  timeoutMs = 2000,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe()
      reject(new Error(`Timeout de ${timeoutMs} ms aguardando resposta SysEx do pedal.`))
    }, timeoutMs)
    const unsubscribe = io.onMessage((data) => {
      if (isSysEx(data) && match(data)) {
        clearTimeout(timer)
        unsubscribe()
        resolve(data)
      }
    })
  })
}

// ---------------------------------------------------------------------------
// Comandos do Cube Baby AC — TODO
// ---------------------------------------------------------------------------

export async function readPreset(io: MidiIO, slot: PresetSlot): Promise<Preset> {
  // TODO: implementar conforme protocolo cubecontrol / capturas do CubeSuite.exe
  //  - identificar a requisição "dump de preset" para o slot A/B/C
  //  - mapear os bytes da resposta para os 10 controles (VOLUME, IR CAB, TIME, SPACE,
  //    MOD, ANTI FB, COMP, BASS, MID, TREB) + IR personalizado + Distância
  //  - validar com os presets reais de exemplo em src/lib/params.ts
  void io
  void slot
  throw new ProtocolNotImplementedError('readPreset')
}

export async function writePreset(io: MidiIO, slot: PresetSlot, preset: Preset): Promise<void> {
  // TODO: implementar conforme protocolo cubecontrol / capturas do CubeSuite.exe
  //  - codificar `preset` no formato aceito pelo pedal
  //  - aguardar ACK (se o protocolo tiver) antes de considerar gravado
  void io
  void slot
  void preset
  throw new ProtocolNotImplementedError('writePreset')
}

export async function readCustomIR(io: MidiIO, slot: number): Promise<IrPayload> {
  // TODO: implementar conforme protocolo cubecontrol / capturas do CubeSuite.exe
  //  - usado como BACKUP obrigatório antes de qualquer upload; se falhar, o upload é cancelado
  void io
  void slot
  throw new ProtocolNotImplementedError('readCustomIR')
}

export async function uploadCustomIR(io: MidiIO, slot: number, payload: IrPayload): Promise<void> {
  // TODO: implementar conforme protocolo cubecontrol / capturas do CubeSuite.exe
  //  - formato esperado: WAV 48 kHz (validado em src/lib/wav.ts antes de chegar aqui)
  //  - confirmar se o pedal aceita PCM bruto, quantos samples, e o tamanho de cada pacote
  //  - nunca chamar sem readCustomIR() bem-sucedido antes (backup)
  void io
  void slot
  void payload
  throw new ProtocolNotImplementedError('uploadCustomIR')
}

export async function sendParameterChange(io: MidiIO, param: ParamId, value: number): Promise<void> {
  // TODO: implementar conforme protocolo cubecontrol / capturas do CubeSuite.exe
  //  - alteração em tempo real de um knob (se suportado). Mantenha CAPABILITIES.realtimeParameterChange=false até confirmar.
  void io
  void param
  void value
  throw new ProtocolNotImplementedError('sendParameterChange')
}

export async function sendModuleEnable(io: MidiIO, module: ModuleId, enabled: boolean): Promise<void> {
  // TODO: implementar conforme protocolo cubecontrol / capturas do CubeSuite.exe
  //  - confirmar se o AC expõe bypass por módulo; caso contrário, remover os toggles do modo real
  void io
  void module
  void enabled
  throw new ProtocolNotImplementedError('sendModuleEnable')
}
