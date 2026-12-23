import type { ParamId, Preset, PresetSlot, SectionId } from './params'

export interface IrSlot {
  index: number
  /** Rótulo curto do conteúdo: "IR de fábrica", "IR gravado", "vazio"… */
  name: string
  custom: boolean
  known: boolean
  distance?: number | null
  sampleRate?: number
  sizeBytes?: number
}

export interface IrMeta {
  present: boolean
  /** Distância em % (0–100) ou null se não foi possível ler. */
  distance: number | null
}

export interface IrPayload {
  name: string
  /** WAV (float32, 48 kHz mono) para download do backup; null se o slot estava vazio. */
  data: ArrayBuffer | null
  sampleRate?: number
  distance?: number
}

export interface IrWriteRequest {
  name: string
  /** 0–100 */
  distance: number
  /** Exatamente 512 amostras, primeiro canal. */
  samples: Float32Array
}

export interface IrBackup extends IrPayload {
  id: string
  slot: number
  takenAt: number
}

/** Interface comum entre o pedal real (CubeBabyClient) e o modo simulado (simulator.ts). */
export interface DeviceTransport {
  kind: 'device' | 'simulation'
  identify(): Promise<string>
  readPreset(slot: PresetSlot): Promise<Preset>
  writePreset(slot: PresetSlot, preset: Preset): Promise<void>
  readCustomIR(slot: number): Promise<IrPayload>
  uploadCustomIR(slot: number, req: IrWriteRequest): Promise<void>
  readIrMeta(slot: number): Promise<IrMeta>
  setLiveParam(slot: PresetSlot, param: ParamId, value: number): Promise<void>
  setLiveSection(slot: PresetSlot, section: SectionId, enabled: boolean): Promise<void>
}
