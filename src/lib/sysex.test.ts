import { describe, expect, it } from 'vitest'
import * as proto from './protocol'
import { CubeBabyClient } from './sysex'
import type { MidiIO } from './midi'
import { SAMPLE_PRESETS, slotToIndex, type Preset } from './params'
import { decodeWav } from './wav'

const FLASH_BASE = 0x69000
const FLASH_SPAN = 0x10000

/** Pedal AC de mentira: responde aos mesmos quadros SysEx do CubeSuite. */
class FakePedal implements MidiIO {
  readonly listeners = new Set<(data: Uint8Array) => void>()
  readonly sent: string[] = []
  readonly presets = new Uint8Array(48)
  readonly flash = new Uint8Array(FLASH_SPAN).fill(0xff)
  readonly info = new Uint8Array(20)
  readonly live = new Map<number, number>()

  constructor(chipId = proto.AC_CHIP_ID) {
    const view = new DataView(this.info.buffer)
    view.setUint32(0, 1, true)
    view.setUint32(4, chipId, true)
    view.setUint32(8, 0x30000, true)
    view.setUint32(12, 0x60000, true)
    view.setUint32(16, FLASH_BASE, true)
  }

  isOpen() {
    return true
  }

  onMessage(cb: (data: Uint8Array) => void) {
    this.listeners.add(cb)
    return () => {
      this.listeners.delete(cb)
    }
  }

  send(bytes: ArrayLike<number>) {
    const frame = proto.parseFrame(Uint8Array.from(bytes))
    this.sent.push(`${frame.cmd.toString(16)}:${proto.bytesToHex(frame.data)}`)
    const reply = this.handle(frame)
    if (reply) queueMicrotask(() => this.listeners.forEach((l) => l(reply)))
  }

  private handle(frame: proto.Frame): Uint8Array | null {
    if (frame.cmd === proto.CMD.IDENTIFY) {
      const body = [...'SINCO-CubeBaby'].map((c) => c.charCodeAt(0))
      return proto.buildFrame(proto.CMD.IDENTIFY, [...body, 1, 2, 3, 4, 5, 6, 7, 8])
    }
    if (frame.cmd === proto.CMD.READ) {
      const bank = frame.data[0]
      const addr = proto.readU32LE(frame.data, 1)
      const length = proto.readU24LE(frame.data, 5)
      return proto.buildFrame(proto.CMD.READ, [...proto.memHeader(bank, addr, length), ...this.read(bank, addr, length)])
    }
    if (frame.cmd === proto.CMD.WRITE) {
      const bank = frame.data[0]
      const addr = proto.readU32LE(frame.data, 1)
      this.write(bank, addr, frame.data.slice(8))
      return proto.buildFrame(proto.CMD.ACK, Uint8Array.of(0))
    }
    if (frame.cmd === proto.CMD.ERASE) {
      this.erase(proto.readU32LE(frame.data, 1))
      return proto.buildFrame(proto.CMD.ACK, Uint8Array.of(0))
    }
    return null
  }

  private read(bank: number, addr: number, length: number): Uint8Array {
    if (bank === proto.PRESET_BANK && addr === 0) return this.presets.slice(0, length)
    if (bank === proto.FLASH_BANK && addr === proto.FLASH_INFO_ADDR) return this.info.slice(0, length)
    if (bank === proto.FLASH_BANK && addr >= FLASH_BASE && addr + length <= FLASH_BASE + FLASH_SPAN) {
      return this.flash.slice(addr - FLASH_BASE, addr - FLASH_BASE + length)
    }
    throw new Error(`leitura inesperada: banco ${bank} endereço 0x${addr.toString(16)} (${length} bytes)`)
  }

  private write(bank: number, addr: number, data: Uint8Array) {
    if (bank === proto.PRESET_BANK && (addr & proto.LIVE_BIT) !== 0) {
      this.live.set(((addr >>> 0) - proto.LIVE_BIT) >>> 0, data[0])
      return
    }
    if (bank === proto.PRESET_BANK && addr === 0) {
      this.presets.set(data, 0)
      return
    }
    if (bank === proto.FLASH_BANK && addr >= FLASH_BASE && addr + data.length <= FLASH_BASE + FLASH_SPAN) {
      this.flash.set(data, addr - FLASH_BASE)
      return
    }
    throw new Error(`escrita inesperada: banco ${bank} endereço 0x${addr.toString(16)}`)
  }

  private erase(addr: number) {
    // Só a área de IRs (0x69000–0x70FFF) pode ser apagada; o resto é firmware.
    if (addr < FLASH_BASE || addr + proto.IR_SLOT_SIZE > FLASH_BASE + proto.IR_SLOT_SIZE * proto.IR_SLOT_COUNT) {
      throw new Error(`apagamento fora da área de IRs: 0x${addr.toString(16)}`)
    }
    if (addr % proto.IR_SLOT_SIZE !== 0) throw new Error('apagamento não alinhado ao setor')
    this.flash.fill(0xff, addr - FLASH_BASE, addr - FLASH_BASE + proto.IR_SLOT_SIZE)
  }

  putPreset(slot: 'A' | 'B' | 'C', preset: Preset) {
    this.presets.set(proto.encodePresetSlot(preset), slotToIndex(slot) * proto.PRESET_SIZE)
  }

  putIr(slot: number, samples: Float32Array, distance: number) {
    this.flash.set(proto.buildIrRecord(samples, distance), (FLASH_BASE - FLASH_BASE) + slot * proto.IR_SLOT_SIZE)
  }
}

const clientFor = (pedal: FakePedal) => new CubeBabyClient(pedal)

describe('CubeBabyClient contra um pedal AC simulado', () => {
  it('identifica e lê as informações do dispositivo', async () => {
    const pedal = new FakePedal()
    const client = clientFor(pedal)
    expect(await client.identify()).toBe('SINCO-CubeBaby')
    const info = await client.readDeviceInfo()
    expect(info).toEqual({ version: 1, chipId: 0x4fce, flashA: 0x30000, flashB: 0x60000, irBase: 0x69000 })
  })

  it('recusa modelo com chip diferente do AC', async () => {
    const client = clientFor(new FakePedal(0x2733))
    await expect(client.readDeviceInfo()).rejects.toThrow(/Modelo não suportado/)
  })

  it('lê o preset A com os 10 controles e as seções', async () => {
    const pedal = new FakePedal()
    pedal.putPreset('A', SAMPLE_PRESETS.A)
    const preset = await clientFor(pedal).readPreset('A')
    expect(preset.params).toEqual(SAMPLE_PRESETS.A.params)
    expect(Object.values(preset.enabled).every(Boolean)).toBe(true)
  })

  it('lê a distância do IR do slot usado pelo preset', async () => {
    const pedal = new FakePedal()
    const preset: Preset = { ...structuredClone(SAMPLE_PRESETS.A), params: { ...SAMPLE_PRESETS.A.params, irCab: 3 } }
    pedal.putPreset('A', preset)
    pedal.putIr(2, new Float32Array(proto.IR_SAMPLES), 52)
    const client = clientFor(pedal)
    await client.readDeviceInfo()
    const read = await client.readPreset('A')
    expect(read.customIr.distance).toBe(52)
    expect(read.customIr.name).toBe('IR do slot 3')
  })

  it('grava um preset preservando os outros dois e confere por releitura', async () => {
    const pedal = new FakePedal()
    pedal.putPreset('A', SAMPLE_PRESETS.A)
    pedal.putPreset('C', SAMPLE_PRESETS.C)
    const edited: Preset = structuredClone(SAMPLE_PRESETS.B)
    edited.params.volume = 100
    edited.enabled.delay = edited.enabled.reverb = edited.enabled.mod = false
    await clientFor(pedal).writePreset('B', edited)

    expect(Array.from(pedal.presets.slice(0, 16))).toEqual(Array.from(proto.encodePresetSlot(SAMPLE_PRESETS.A)))
    expect(Array.from(pedal.presets.slice(16, 32))).toEqual(Array.from(proto.encodePresetSlot(edited)))
    expect(Array.from(pedal.presets.slice(32, 48))).toEqual(Array.from(proto.encodePresetSlot(SAMPLE_PRESETS.C)))
    // releitura de verificação (banco 5, 48 bytes)
    expect(pedal.sent.filter((s) => s.startsWith('23:05 00 00 00 00 30 00 00')).length).toBe(2)
  })

  it('envia alteração ao vivo de parâmetro e de seção para 0x80000000 + offset', async () => {
    const pedal = new FakePedal()
    const client = clientFor(pedal)
    await client.setLiveParam('A', 'volume', 97)
    await client.setLiveParam('C', 'treb', 45)
    await client.setLiveSection('B', 'ambience', false)
    expect(pedal.live.get(0x05)).toBe(97)
    expect(pedal.live.get(0x20 + 0x00)).toBe(45)
    expect(pedal.live.get(0x10 + 0x0b)).toBe(0)
    expect(pedal.sent.find((s) => s.startsWith('22:05 05 00 00 80 01 00 00 61'))).toBeDefined()
  })

  it('faz backup, apaga o setor, grava o registro de 0x808 bytes e verifica', async () => {
    const pedal = new FakePedal()
    const client = clientFor(pedal)
    await client.readDeviceInfo()
    const samples = new Float32Array(proto.IR_SAMPLES)
    samples[0] = 0.5
    samples[1] = -0.25
    await client.uploadCustomIR(3, { name: 'Teste', distance: 85, samples })

    const slotOffset = 3 * proto.IR_SLOT_SIZE
    const stored = pedal.flash.slice(slotOffset, slotOffset + proto.IR_RECORD_SIZE)
    expect(Array.from(stored)).toEqual(Array.from(proto.buildIrRecord(samples, 85)))
    // resto do setor continua apagado (0xFF)
    expect(pedal.flash[slotOffset + 0x900]).toBe(0xff)

    // ordem: ERASE antes da primeira escrita no banco 0
    const eraseIndex = pedal.sent.findIndex((s) => s.startsWith('21:'))
    const firstFlashWrite = pedal.sent.findIndex((s) => s.startsWith('22:00'))
    expect(eraseIndex).toBeGreaterThanOrEqual(0)
    expect(firstFlashWrite).toBeGreaterThan(eraseIndex)

    // verificação: leitura de 0x808 bytes em blocos de 113 (8 leituras)
    const verifyReads = pedal.sent.filter((s) => s.startsWith('23:00 '))
    expect(verifyReads.length).toBeGreaterThanOrEqual(8)

    const meta = await client.readIrMeta(3)
    expect(meta).toEqual({ present: true, distance: 85 })

    const backup = await client.readCustomIR(3)
    expect(backup.distance).toBe(85)
    expect(backup.data).not.toBeNull()
    const wav = decodeWav(backup.data!)
    expect(wav.info.sampleRate).toBe(48000)
    expect(wav.samples[0]).toBeCloseTo(0.5, 5)
    expect(wav.samples[1]).toBeCloseTo(-0.25, 5)
  })

  it('muda só a distância de um IR específico, preservando as amostras e os outros slots', async () => {
    const pedal = new FakePedal()
    const client = clientFor(pedal)
    await client.readDeviceInfo()
    const samples = new Float32Array(proto.IR_SAMPLES)
    samples[0] = 0.5
    samples[1] = -0.25
    await client.uploadCustomIR(2, { name: 'A', distance: 50, samples })
    await client.uploadCustomIR(4, { name: 'B', distance: 30, samples })

    await client.writeIrDistance(2, 85)

    const slot2 = pedal.flash.slice(2 * proto.IR_SLOT_SIZE, 2 * proto.IR_SLOT_SIZE + proto.IR_RECORD_SIZE)
    expect(proto.parseIrHeader(slot2)).toEqual({ present: true, distance: 85 })
    const parsed = proto.parseIrRecord(slot2)
    expect(parsed.samples[0]).toBeCloseTo(0.5, 6)
    expect(parsed.samples[1]).toBeCloseTo(-0.25, 6)

    // Distância é por IR: os outros slots não mudam.
    expect(await client.readIrMeta(2)).toEqual({ present: true, distance: 85 })
    expect(await client.readIrMeta(4)).toEqual({ present: true, distance: 30 })
    expect(await client.readIrMeta(0)).toEqual({ present: false, distance: null })

    await expect(client.writeIrDistance(0, 40)).rejects.toThrow(/vazio/)
  })

  it('slot vazio: backup é null e metadados dizem ausente', async () => {
    const pedal = new FakePedal()
    const client = clientFor(pedal)
    await client.readDeviceInfo()
    expect(await client.readIrMeta(0)).toEqual({ present: false, distance: null })
    expect((await client.readCustomIR(0)).data).toBeNull()
  })

  it('não apaga setor fora da área de IRs', async () => {
    const client = clientFor(new FakePedal())
    await client.readDeviceInfo()
    await expect(client.eraseIrSector(0x1000)).rejects.toThrow(/Bloqueado/)
    await expect(client.eraseIrSector(FLASH_BASE + proto.IR_SLOT_COUNT * proto.IR_SLOT_SIZE)).rejects.toThrow(/Bloqueado/)
    await expect(client.eraseIrSector(FLASH_BASE + 0x100)).rejects.toThrow(/Bloqueado/)
  })
})
