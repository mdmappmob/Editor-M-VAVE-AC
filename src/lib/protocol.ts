/**
 * Codec do protocolo USB-MIDI do M-VAVE Cube Baby AC (sem dependências de MIDI).
 *
 * Fontes (engenharia reversa para interoperabilidade):
 *  - walbertfreitas/cubebaby-editor (MIT) — docs/PROTOCOL.md, feito a partir de capturas
 *    USB do CubeSuite V2.8.10 + Ghidra, validado no Cube Baby AC (chip 0x4FCE).
 *  - MrGariZack/cubecontrol (MIT) — mesma família de framing/7-bit do Cube Baby.
 *
 * SysEx:            F0 <pack7(quadro)> F7   (packing LSB-first, 7 bits por byte)
 * Quadro:           00 59 | CMD | LEN u24 LE | DATA | CHK        CHK = ~soma(DATA) & 0xFF
 * "F0 00 32 …" nas capturas é o resultado do packing, não um manufacturer ID.
 *
 * Só o Cube Baby AC foi validado: outros modelos da família usam os mesmos quadros
 * mas mapas de memória diferentes.
 */
import { PARAM_MAP, SECTION_MAP, SECTIONS, slotToIndex } from './params'
import type { ModuleId, ParamId, Preset, PresetSlot, SectionId } from './params'

export class ProtocolError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProtocolError'
  }
}

export const CMD = {
  ACK: 0x00,
  IDENTIFY: 0x11,
  STATUS: 0x12,
  ERASE: 0x21,
  WRITE: 0x22,
  READ: 0x23,
  SUM: 0x24,
} as const

export const MAGIC = [0x00, 0x59] as const

export const FLASH_BANK = 0
export const PRESET_BANK = 5
export const PRESET_SIZE = 16
export const PRESET_COUNT = 3
export const PRESET_BANK_SIZE = PRESET_SIZE * PRESET_COUNT
/** Bit de endereço que aplica a escrita ao vivo (RAM), sem persistir. */
export const LIVE_BIT = 0x80000000

export const FLASH_INFO_ADDR = 0x2100
export const FLASH_INFO_LENGTH = 20
export const AC_CHIP_ID = 0x4fce

export const IR_SAMPLES = 512
export const IR_RECORD_SIZE = 0x808
export const IR_SLOT_SIZE = 0x1000
export const IR_SLOT_COUNT = 8

/** Offset de cada controle dentro dos 16 bytes de um preset (banco 5). */
export const PARAM_OFFSET: Record<ParamId, number> = {
  treb: 0x00,
  mid: 0x01,
  bass: 0x02,
  time: 0x03,
  mod: 0x04,
  volume: 0x05,
  antiFb: 0x06,
  space: 0x07,
  comp: 0x08,
  irCab: 0x09,
}

/** Chaves de seção: byte 0/1 liga ou desliga a seção inteira. */
export const SECTION_OFFSET: Record<SectionId, number> = {
  ir: 0x0a,
  ambience: 0x0b,
  tone: 0x0c,
}

// Chip ids que usam blocos de 128 bytes em vez de 1024 (FUN_005071f0).
const SMALL_BLOCK_IDS = new Set([0x76df, 0x4f06, 0x272e, 0x5032, 0x4fce, 0x2792, 0x4e3e, 0x4ea2, 0x4f09, 0x272f, 0x4e3f])
const MEDIUM_BLOCK_IDS = new Set([0x2733, 0x29e5, 0x2a49])

export function blockSize(chipId: number): number {
  if (SMALL_BLOCK_IDS.has(chipId)) return 0x80
  if (MEDIUM_BLOCK_IDS.has(chipId)) return 0x200
  return 0x400
}

// ---------------------------------------------------------------------------
// 7-bit packing (FUN_00486980)
// ---------------------------------------------------------------------------

export function pack7(data: ArrayLike<number>): Uint8Array {
  const out: number[] = []
  let acc = 0
  let bits = 0
  for (let i = 0; i < data.length; i++) {
    acc |= (data[i] & 0xff) << bits
    bits += 8
    while (bits >= 7) {
      out.push(acc & 0x7f)
      acc >>>= 7
      bits -= 7
    }
  }
  if (bits > 0) out.push(acc & 0x7f)
  return Uint8Array.from(out)
}

export function unpack7(data: ArrayLike<number>): Uint8Array {
  const out: number[] = []
  let acc = 0
  let bits = 0
  for (let i = 0; i < data.length; i++) {
    acc |= (data[i] & 0x7f) << bits
    bits += 7
    while (bits >= 8) {
      out.push(acc & 0xff)
      acc >>>= 8
      bits -= 8
    }
  }
  return Uint8Array.from(out)
}

// ---------------------------------------------------------------------------
// Quadro
// ---------------------------------------------------------------------------

export function checksum(data: ArrayLike<number>): number {
  let sum = 0
  for (let i = 0; i < data.length; i++) sum = (sum + (data[i] & 0xff)) & 0xff
  return ~sum & 0xff
}

export function buildFrame(cmd: number, data: ArrayLike<number> = []): Uint8Array {
  const length = data.length
  const raw = new Uint8Array(7 + length)
  raw[0] = MAGIC[0]
  raw[1] = MAGIC[1]
  raw[2] = cmd & 0xff
  raw[3] = length & 0xff
  raw[4] = (length >> 8) & 0xff
  raw[5] = (length >> 16) & 0xff
  for (let i = 0; i < length; i++) raw[6 + i] = data[i] & 0xff
  raw[6 + length] = checksum(data)
  const packed = pack7(raw)
  const sysex = new Uint8Array(packed.length + 2)
  sysex[0] = 0xf0
  sysex.set(packed, 1)
  sysex[sysex.length - 1] = 0xf7
  return sysex
}

export interface Frame {
  cmd: number
  data: Uint8Array
}

export function parseFrame(sysex: Uint8Array): Frame {
  if (sysex.length < 3 || sysex[0] !== 0xf0 || sysex[sysex.length - 1] !== 0xf7) {
    throw new ProtocolError('não é SysEx')
  }
  const raw = unpack7(sysex.subarray(1, sysex.length - 1))
  if (raw.length < 7 || raw[0] !== MAGIC[0] || raw[1] !== MAGIC[1]) {
    throw new ProtocolError('cabeçalho inválido')
  }
  const cmd = raw[2]
  const length = raw[3] | (raw[4] << 8) | (raw[5] << 16)
  if (raw.length < 7 + length) throw new ProtocolError(`tamanho incorreto: esperado ${length}`)
  const data = raw.slice(6, 6 + length)
  if (raw[6 + length] !== checksum(data)) throw new ProtocolError('checksum inválido')
  return { cmd, data }
}

export function isSysEx(bytes: ArrayLike<number>): boolean {
  return bytes.length >= 2 && bytes[0] === 0xf0 && bytes[bytes.length - 1] === 0xf7
}

export function bytesToHex(bytes: ArrayLike<number>): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ')
}

export function hexToBytes(hex: string): number[] {
  const clean = hex.replace(/0x/gi, '').replace(/[^0-9a-f]/gi, ' ').trim()
  if (!clean) throw new Error('Nenhum byte informado.')
  return clean.split(/\s+/).map((part) => {
    if (!/^[0-9a-f]{1,2}$/i.test(part)) throw new Error(`Byte inválido: "${part}"`)
    return parseInt(part, 16)
  })
}

// ---------------------------------------------------------------------------
// Construção de comandos de memória
// ---------------------------------------------------------------------------

const u24le = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff]
const u32le = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]

export function readU24LE(data: ArrayLike<number>, offset: number): number {
  return (data[offset] | (data[offset + 1] << 8) | (data[offset + 2] << 16)) >>> 0
}

export function readU32LE(data: ArrayLike<number>, offset: number): number {
  return (data[offset] | (data[offset + 1] << 8) | (data[offset + 2] << 16) | (data[offset + 3] << 24)) >>> 0
}

/** bank u8 + addr u32 LE + length u24 LE */
export function memHeader(bank: number, addr: number, length: number): Uint8Array {
  return Uint8Array.of(bank & 0xff, ...u32le(addr), ...u24le(length))
}

export function buildReadFrame(bank: number, addr: number, length: number): Uint8Array {
  return buildFrame(CMD.READ, memHeader(bank, addr, length))
}

export function buildWriteFrame(bank: number, addr: number, payload: ArrayLike<number>): Uint8Array {
  return buildFrame(CMD.WRITE, [...memHeader(bank, addr, payload.length), ...Array.from(payload, (b) => b & 0xff)])
}

export function buildEraseFrame(bank: number, addr: number): Uint8Array {
  return buildFrame(CMD.ERASE, Uint8Array.of(bank & 0xff, ...u32le(addr)))
}

export function buildIdentifyFrame(): Uint8Array {
  return buildFrame(CMD.IDENTIFY)
}

export function buildStatusFrame(): Uint8Array {
  return buildFrame(CMD.STATUS)
}

/** Confere se um response 0x23 ecoa o cabeçalho do pedido e traz `length` bytes de dados. */
export function matchesReadResponse(data: Uint8Array, bank: number, addr: number, length: number): boolean {
  return (
    data.length === 8 + length &&
    data[0] === (bank & 0xff) &&
    readU32LE(data, 1) === (addr >>> 0) &&
    readU24LE(data, 5) === length
  )
}

export function ackOk(frame: Frame): boolean {
  return frame.cmd === CMD.ACK && frame.data.length >= 1 && frame.data[0] === 0
}

export function decodeAscii(data: ArrayLike<number>): string {
  return Array.from(data, (b) => String.fromCharCode(b)).join('')
}

/** Nome da resposta de identify: ASCII imprimível até o primeiro byte de metadados. */
export function parseIdentityName(data: ArrayLike<number>): string {
  const bytes: number[] = []
  for (let i = 0; i < data.length; i++) {
    const b = data[i]
    if (b < 0x20 || b > 0x7e) break
    bytes.push(b)
  }
  return decodeAscii(bytes).trimEnd()
}

// ---------------------------------------------------------------------------
// Presets (16 bytes cada)
// ---------------------------------------------------------------------------

function clampParam(id: ParamId, value: number): number {
  const def = PARAM_MAP[id]
  if (!Number.isFinite(value)) return def.min
  return Math.min(def.max, Math.max(def.min, Math.round(value)))
}

export function encodePresetSlot(preset: Preset): Uint8Array {
  const out = new Uint8Array(PRESET_SIZE)
  for (const [id, offset] of Object.entries(PARAM_OFFSET) as [ParamId, number][]) {
    out[offset] = clampParam(id, preset.params[id] ?? 0)
  }
  for (const section of SECTIONS) {
    out[SECTION_OFFSET[section.id]] = preset.enabled[section.modules[0]] ? 1 : 0
  }
  return out
}

export function decodePresetSlot(bytes: ArrayLike<number>, slot: PresetSlot): Preset {
  if (bytes.length < PRESET_SIZE) throw new ProtocolError(`preset precisa de ${PRESET_SIZE} bytes`)
  const params = {} as Record<ParamId, number>
  for (const [id, offset] of Object.entries(PARAM_OFFSET) as [ParamId, number][]) {
    params[id] = clampParam(id, bytes[offset])
  }
  const enabled = {} as Record<ModuleId, boolean>
  for (const section of SECTIONS) {
    const on = (bytes[SECTION_OFFSET[section.id]] ?? 0) !== 0
    for (const moduleId of section.modules) enabled[moduleId] = on
  }
  return {
    name: `Preset ${slot} · pedal`,
    params,
    enabled,
    customIr: { name: '', source: '', distance: null },
  }
}

export function presetSlotAddress(slot: PresetSlot): number {
  return slotToIndex(slot) * PRESET_SIZE
}

export function liveAddress(slot: PresetSlot, offset: number): number {
  return (LIVE_BIT + slotToIndex(slot) * PRESET_SIZE + offset) >>> 0
}

export function sectionNote(section: SectionId): string {
  return SECTION_MAP[section].note
}

// ---------------------------------------------------------------------------
// Registro de IR (0x808 bytes dentro de um setor de 4 KB)
// ---------------------------------------------------------------------------

export function buildIrRecord(samples: ArrayLike<number>, distancePercent: number): Uint8Array {
  if (samples.length !== IR_SAMPLES) throw new Error(`o IR precisa ter exatamente ${IR_SAMPLES} amostras`)
  const record = new Uint8Array(IR_RECORD_SIZE)
  const view = new DataView(record.buffer)
  record[0] = 0
  view.setFloat32(4, Math.min(1, Math.max(0, distancePercent / 100)), true)
  for (let i = 0; i < IR_SAMPLES; i++) view.setFloat32(8 + i * 4, samples[i], true)
  return record
}

export interface ParsedIrRecord {
  distancePercent: number
  samples: Float32Array
}

export function parseIrRecord(record: Uint8Array): ParsedIrRecord {
  if (record.length < IR_RECORD_SIZE) throw new ProtocolError('registro de IR incompleto')
  const view = new DataView(record.buffer, record.byteOffset, record.byteLength)
  const distance = view.getFloat32(4, true)
  const samples = new Float32Array(IR_SAMPLES)
  for (let i = 0; i < IR_SAMPLES; i++) samples[i] = view.getFloat32(8 + i * 4, true)
  return {
    distancePercent: Number.isFinite(distance) ? Math.min(100, Math.max(0, Math.round(distance * 100))) : 0,
    samples,
  }
}

/** Cabeçalho do registro: [0..3] = 0 e float32 de distância em [4..7]. Setor apagado é tudo 0xFF. */
export function parseIrHeader(head: ArrayLike<number>): { present: boolean; distance: number | null } {
  if (head.length < 8) return { present: false, distance: null }
  const marker = head[0] | head[1] | head[2] | head[3]
  if (marker === 0xff) return { present: false, distance: null }
  if (marker !== 0) return { present: false, distance: null }
  const header = new Uint8Array(8)
  for (let i = 0; i < 8; i++) header[i] = head[i]
  const distance = new DataView(header.buffer).getFloat32(4, true)
  if (!Number.isFinite(distance)) return { present: false, distance: null }
  return {
    present: true,
    distance: Math.min(100, Math.max(0, Math.round(distance * 100))),
  }
}

export function isIrRecordPresent(record: Uint8Array): boolean {
  return parseIrHeader(record).present
}

/**
 * Trava para o envio manual de bytes ("Enviar bytes brutos"): nunca permite apagar setor
 * de flash nem escrever na flash (banco 0) fora da área de IRs — o firmware fica na mesma
 * flash do pedal. Mensagens que não são do protocolo Cube Baby passam direto.
 */
export function assertSafeRawMessage(bytes: ArrayLike<number>, irBase: number | null): void {
  if (!isSysEx(bytes)) return
  let frame: Frame
  try {
    frame = parseFrame(Uint8Array.from(bytes))
  } catch {
    return
  }
  if (frame.cmd === CMD.ERASE) {
    throw new Error('Envio bloqueado: apagar setor de flash (comando 0x21) não é permitido pelo envio manual.')
  }
  if (frame.cmd === CMD.WRITE && frame.data.length >= 8 && frame.data[0] === FLASH_BANK) {
    const addr = readU32LE(frame.data, 1)
    const length = readU24LE(frame.data, 5)
    const inIrArea =
      irBase !== null &&
      addr >= irBase &&
      addr + length <= irBase + IR_SLOT_COUNT * IR_SLOT_SIZE &&
      length >= 1 &&
      length <= IR_SLOT_SIZE
    if (!inIrArea) {
      throw new Error('Envio bloqueado: escrita na flash fora da área de IRs pode danificar o firmware do pedal.')
    }
  }
}
