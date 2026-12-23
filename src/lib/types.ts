import type { Preset, PresetSlot } from './params'

export interface IrSlot {
  index: number
  name: string
  custom: boolean
  known: boolean
  sampleRate?: number
  sizeBytes?: number
}

export interface IrPayload {
  name: string
  data: ArrayBuffer | null
  sampleRate?: number
}

export interface IrBackup extends IrPayload {
  id: string
  slot: number
  takenAt: number
}

/** Interface comum entre o pedal real (sysex.ts) e o modo simulado (simulator.ts). */
export interface DeviceTransport {
  kind: 'device' | 'simulation'
  readPreset(slot: PresetSlot): Promise<Preset>
  writePreset(slot: PresetSlot, preset: Preset): Promise<void>
  readCustomIR(slot: number): Promise<IrPayload>
  uploadCustomIR(slot: number, payload: IrPayload): Promise<void>
}
