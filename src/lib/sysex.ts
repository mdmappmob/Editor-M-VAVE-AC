/**
 * Protocolo SysEx do M-VAVE Cube Baby AC — cliente USB-MIDI.
 *
 * Implementado a partir da engenharia reversa do CubeSuite V2.8.10 para o AC
 * (walbertfreitas/cubebaby-editor, docs/PROTOCOL.md — capturas USB + Ghidra) e da
 * família Cube Baby (MrGariZack/cubecontrol, MIT). O codec puro (packing 7-bit,
 * quadro, checksum, presets, IR) fica em protocol.ts e é coberto por testes com os
 * quadros capturados do CubeSuite (src/lib/protocol.test.ts).
 *
 * Mapa de memória usado aqui:
 *   banco 5, addr 0                 48 bytes = presets A/B/C (16 bytes cada, persistente)
 *   banco 5, addr 0x80000000 + n    mesmo byte, aplicado ao vivo (RAM), slot*16 + offset
 *   banco 0, addr 0x2100            20 bytes de informações do dispositivo (chip, base dos IRs)
 *   banco 0, addr irBase + i*0x1000 IR i (0..7), 4 KB por setor; registro de 0x808 bytes
 *
 * Trava de segurança: só o cliente escreve na flash (banco 0) dentro da área de IRs
 * (irBase .. irBase + 8×0x1000). O firmware fica na mesma flash — nada fora daí é
 * apagado ou gravado. Chip diferente de 0x4FCE (Cube Baby AC) é recusado.
 */
import { PARAM_MAP } from './params'
import type { ParamId, Preset, PresetSlot, SectionId } from './params'
import type { MidiIO } from './midi'
import * as proto from './protocol'
import type { DeviceTransport, IrMeta, IrPayload, IrWriteRequest } from './types'
import { encodeWavFloat32 } from './wav'

export const { bytesToHex, hexToBytes, isSysEx } = proto
export { ProtocolError } from './protocol'

/**
 * Recursos que dependem de suporte confirmado do pedal.
 * chainReorder continua false: o protocolo não tem comando para reordenar a cadeia.
 */
export const CAPABILITIES = {
  chainReorder: false,
} as const

export class CubeBabyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CubeBabyError'
  }
}

export class DeviceTimeoutError extends CubeBabyError {
  constructor(command: number) {
    super(
      `Sem resposta do pedal (comando 0x${command.toString(16).padStart(2, '0').toUpperCase()}). ` +
        'Verifique o cabo USB, se o pedal está ligado e se o CubeSuite.exe está fechado.',
    )
    this.name = 'DeviceTimeoutError'
  }
}

export function modelNameForChip(chipId: number): string {
  return chipId === proto.AC_CHIP_ID ? 'Cube Baby AC' : `desconhecido (0x${chipId.toString(16).toUpperCase()})`
}

export interface DeviceInfo {
  version: number
  chipId: number
  flashA: number
  flashB: number
  irBase: number
}

const DEFAULT_TIMEOUT_MS = 2000
// Apagar um setor de flash leva até ~30 s segundo a captura do CubeSuite.
const ERASE_TIMEOUT_MS = 30_000

const arraysEqual = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}

export class CubeBabyClient implements DeviceTransport {
  readonly kind = 'device' as const
  private info: DeviceInfo | null = null
  private block = 0x80
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly io: MidiIO) {}

  // ---------------------------------------------------------------------------
  // Transporte: uma transação por vez (o pedal atende uma por vez)
  // ---------------------------------------------------------------------------

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task)
    this.queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  private transact(command: number, frame: () => Uint8Array, match: (frame: proto.Frame) => boolean, timeoutMs = DEFAULT_TIMEOUT_MS) {
    return this.enqueue(
      () =>
        new Promise<proto.Frame>((resolve, reject) => {
          let settled = false
          const finish = (fn: () => void) => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            unsubscribe()
            fn()
          }
          const unsubscribe = this.io.onMessage((data) => {
            let parsed: proto.Frame
            try {
              parsed = proto.parseFrame(data)
            } catch {
              return
            }
            if (match(parsed)) finish(() => resolve(parsed))
          })
          const timer = setTimeout(() => finish(() => reject(new DeviceTimeoutError(command))), timeoutMs)
          try {
            this.io.send(frame())
          } catch (e) {
            finish(() => reject(e))
          }
        }),
    )
  }

  // ---------------------------------------------------------------------------
  // Comandos
  // ---------------------------------------------------------------------------

  async identify(): Promise<string> {
    const reply = await this.transact(proto.CMD.IDENTIFY, proto.buildIdentifyFrame, (f) => f.cmd === proto.CMD.IDENTIFY)
    return proto.parseIdentityName(reply.data)
  }

  async status(): Promise<Uint8Array> {
    const reply = await this.transact(proto.CMD.STATUS, proto.buildStatusFrame, (f) => f.cmd === proto.CMD.STATUS)
    return reply.data
  }

  async readDeviceInfo(): Promise<DeviceInfo> {
    const raw = await this.readMemory(proto.FLASH_BANK, proto.FLASH_INFO_ADDR, proto.FLASH_INFO_LENGTH)
    const info: DeviceInfo = {
      version: proto.readU32LE(raw, 0),
      chipId: proto.readU32LE(raw, 4),
      flashA: proto.readU32LE(raw, 8),
      flashB: proto.readU32LE(raw, 12),
      irBase: proto.readU32LE(raw, 16),
    }
    if (info.chipId !== proto.AC_CHIP_ID) {
      throw new CubeBabyError(
        `Modelo não suportado (chip 0x${info.chipId.toString(16).toUpperCase()}). Este editor foi validado só para o Cube Baby AC (chip 0x4FCE); outros modelos usam o mesmo protocolo, mas com outro mapa de memória.`,
      )
    }
    this.info = info
    this.block = proto.blockSize(info.chipId)
    return info
  }

  private requireInfo(): DeviceInfo {
    if (!this.info) throw new CubeBabyError('Informações do dispositivo ainda não foram lidas.')
    return this.info
  }

  private irSlotAddress(slot: number): number {
    if (!Number.isInteger(slot) || slot < 0 || slot >= proto.IR_SLOT_COUNT) {
      throw new CubeBabyError(`Slot de IR inválido: ${slot}`)
    }
    return this.requireInfo().irBase + slot * proto.IR_SLOT_SIZE
  }

  async readMemory(bank: number, addr: number, length: number): Promise<Uint8Array> {
    const out = new Uint8Array(length)
    let offset = 0
    while (offset < length) {
      const n = Math.min(length - offset, this.block - 15)
      const at = (addr + offset) >>> 0
      const reply = await this.transact(
        proto.CMD.READ,
        () => proto.buildReadFrame(bank, at, n),
        (f) => f.cmd === proto.CMD.READ && proto.matchesReadResponse(f.data, bank, at, n),
      )
      out.set(reply.data.slice(8, 8 + n), offset)
      offset += n
    }
    return out
  }

  async writeMemory(bank: number, addr: number, data: Uint8Array): Promise<void> {
    for (let offset = 0; offset < data.length; offset += this.block) {
      const chunk = data.slice(offset, Math.min(offset + this.block, data.length))
      const at = (addr + offset) >>> 0
      const reply = await this.transact(
        proto.CMD.WRITE,
        () => proto.buildWriteFrame(bank, at, chunk),
        (f) => f.cmd === proto.CMD.ACK,
      )
      if (!proto.ackOk(reply)) {
        throw new CubeBabyError(`Pedal recusou a gravação (status ${proto.bytesToHex(reply.data)}).`)
      }
    }
  }

  /** Apaga um setor de 4 KB da flash. Só permitido dentro da área de IRs. */
  async eraseIrSector(addr: number): Promise<void> {
    const info = this.requireInfo()
    const start = info.irBase
    const end = info.irBase + proto.IR_SLOT_COUNT * proto.IR_SLOT_SIZE
    if (addr % proto.IR_SLOT_SIZE !== 0 || addr < start || addr + proto.IR_SLOT_SIZE > end) {
      throw new CubeBabyError(`Bloqueado: apagar 0x${addr.toString(16).toUpperCase()} está fora da área de IRs do pedal.`)
    }
    const reply = await this.transact(
      proto.CMD.ERASE,
      () => proto.buildEraseFrame(proto.FLASH_BANK, addr),
      (f) => f.cmd === proto.CMD.ACK,
      ERASE_TIMEOUT_MS,
    )
    if (!proto.ackOk(reply)) {
      throw new CubeBabyError(`Falha ao apagar o setor 0x${addr.toString(16).toUpperCase()} (status ${proto.bytesToHex(reply.data)}).`)
    }
  }

  // ---------------------------------------------------------------------------
  // DeviceTransport: presets
  // ---------------------------------------------------------------------------

  async readPreset(slot: PresetSlot): Promise<Preset> {
    const bytes = await this.readMemory(proto.PRESET_BANK, proto.presetSlotAddress(slot), proto.PRESET_SIZE)
    const preset = proto.decodePresetSlot(bytes, slot)
    const irIndex = preset.params.irCab - 1
    if (irIndex >= 0 && irIndex < proto.IR_SLOT_COUNT) {
      const meta = await this.readIrMeta(irIndex).catch(() => null)
      if (meta?.present) {
        preset.customIr = { name: `IR do slot ${irIndex + 1}`, source: `Pedal · slot ${irIndex + 1}`, distance: meta.distance }
      }
    }
    return preset
  }

  async writePreset(slot: PresetSlot, preset: Preset): Promise<void> {
    // O pedal grava os 48 bytes do banco de uma vez; preservamos os outros dois presets.
    const bank = await this.readMemory(proto.PRESET_BANK, 0, proto.PRESET_BANK_SIZE)
    bank.set(proto.encodePresetSlot(preset), proto.presetSlotAddress(slot))
    await this.writeMemory(proto.PRESET_BANK, 0, bank)
    const verify = await this.readMemory(proto.PRESET_BANK, 0, proto.PRESET_BANK_SIZE)
    if (!arraysEqual(verify, bank)) {
      throw new CubeBabyError('A verificação falhou: o banco lido do pedal difere do que foi gravado. Nada foi confirmado como salvo.')
    }
  }

  async setLiveParam(slot: PresetSlot, param: ParamId, value: number): Promise<void> {
    const def = PARAM_MAP[param]
    const clamped = Math.min(def.max, Math.max(def.min, Math.round(value)))
    await this.writeMemory(proto.PRESET_BANK, proto.liveAddress(slot, proto.PARAM_OFFSET[param]), Uint8Array.of(clamped))
  }

  async setLiveSection(slot: PresetSlot, section: SectionId, enabled: boolean): Promise<void> {
    const offset = proto.SECTION_OFFSET[section]
    await this.writeMemory(proto.PRESET_BANK, proto.liveAddress(slot, offset), Uint8Array.of(enabled ? 1 : 0))
  }

  // ---------------------------------------------------------------------------
  // DeviceTransport: IRs
  // ---------------------------------------------------------------------------

  async readIrMeta(slot: number): Promise<IrMeta> {
    const head = await this.readMemory(proto.FLASH_BANK, this.irSlotAddress(slot), 8)
    const parsed = proto.parseIrHeader(head)
    return { present: parsed.present, distance: parsed.distance }
  }

  async readCustomIR(slot: number): Promise<IrPayload> {
    const record = await this.readMemory(proto.FLASH_BANK, this.irSlotAddress(slot), proto.IR_RECORD_SIZE)
    const label = `Slot ${slot + 1}`
    if (!proto.isIrRecordPresent(record)) {
      return { name: `${label} (vazio)`, data: null, sampleRate: 48000 }
    }
    const { distancePercent, samples } = proto.parseIrRecord(record)
    return { name: label, data: encodeWavFloat32(samples), sampleRate: 48000, distance: distancePercent }
  }

  /**
   * Muda apenas a distância (%) de um IR que já está no slot: lê o registro inteiro,
   * troca o float32 do offset 4, apaga o setor, regrava e confere. Em caso de falha,
   * tenta restaurar o registro original.
   */
  async writeIrDistance(slot: number, distance: number): Promise<void> {
    const addr = this.irSlotAddress(slot)
    const record = await this.readMemory(proto.FLASH_BANK, addr, proto.IR_RECORD_SIZE)
    if (!proto.isIrRecordPresent(record)) {
      throw new CubeBabyError(`Slot ${slot + 1} está vazio: grave um IR antes de definir a distância.`)
    }
    const updated = record.slice()
    const view = new DataView(updated.buffer, updated.byteOffset, updated.byteLength)
    view.setFloat32(4, Math.min(1, Math.max(0, Math.round(distance) / 100)), true)

    await this.eraseIrSector(addr)
    try {
      await this.writeMemory(proto.FLASH_BANK, addr, updated)
      const verify = await this.readMemory(proto.FLASH_BANK, addr, proto.IR_RECORD_SIZE)
      if (!arraysEqual(verify, updated)) {
        throw new CubeBabyError('A verificação falhou: a distância lida do pedal difere do que foi gravado.')
      }
    } catch (e) {
      try {
        await this.eraseIrSector(addr)
        await this.writeMemory(proto.FLASH_BANK, addr, record)
      } catch {
        // Sem como restaurar: o erro original abaixo é mais informativo.
      }
      throw e
    }
  }

  async uploadCustomIR(slot: number, req: IrWriteRequest): Promise<void> {
    const addr = this.irSlotAddress(slot)
    const record = proto.buildIrRecord(req.samples, req.distance)
    // Mesma sequência do CubeSuite (FUN_00498f50): apagar setor → gravar → ler e comparar.
    await this.eraseIrSector(addr)
    await this.writeMemory(proto.FLASH_BANK, addr, record)
    const verify = await this.readMemory(proto.FLASH_BANK, addr, proto.IR_RECORD_SIZE)
    if (!arraysEqual(verify, record)) {
      throw new CubeBabyError('A verificação falhou: o IR lido do pedal difere do que foi gravado.')
    }
  }
}
