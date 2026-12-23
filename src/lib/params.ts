export type ParamId =
  | 'volume'
  | 'irCab'
  | 'time'
  | 'space'
  | 'mod'
  | 'antiFb'
  | 'comp'
  | 'bass'
  | 'mid'
  | 'treb'

export type ModuleId = 'volume' | 'irCab' | 'delay' | 'reverb' | 'mod' | 'antiFb' | 'comp' | 'eq'

export type SectionId = 'ir' | 'ambience' | 'tone'

export type PresetSlot = 'A' | 'B' | 'C'

export interface ParamDef {
  id: ParamId
  label: string
  min: number
  max: number
  module: ModuleId
}

/**
 * Os 10 controles reais do Cube Baby AC, na ordem física do painel.
 * Faixas vêm da engenharia reversa do CubeSuite V2.8.10 para o AC
 * (walbertfreitas/cubebaby-editor, docs/PROTOCOL.md, FUN_00499bd0).
 */
export const PARAMS: ParamDef[] = [
  { id: 'volume', label: 'VOLUME', min: 0, max: 127, module: 'volume' },
  { id: 'irCab', label: 'IR CAB', min: 0, max: 8, module: 'irCab' },
  { id: 'time', label: 'TIME', min: 0, max: 127, module: 'delay' },
  { id: 'space', label: 'SPACE', min: 0, max: 31, module: 'reverb' },
  { id: 'mod', label: 'MOD', min: 0, max: 15, module: 'mod' },
  { id: 'antiFb', label: 'ANTI FB', min: 0, max: 8, module: 'antiFb' },
  { id: 'comp', label: 'COMP', min: 0, max: 8, module: 'comp' },
  { id: 'bass', label: 'BASS', min: 0, max: 127, module: 'eq' },
  { id: 'mid', label: 'MID', min: 0, max: 127, module: 'eq' },
  { id: 'treb', label: 'TREB', min: 0, max: 127, module: 'eq' },
]

export const PARAM_MAP = Object.fromEntries(PARAMS.map((p) => [p.id, p])) as Record<ParamId, ParamDef>

export interface ModuleDef {
  id: ModuleId
  title: string
  subtitle: string
  params: ParamId[]
}

export const MODULES: ModuleDef[] = [
  { id: 'volume', title: 'Volume', subtitle: 'VOLUME', params: ['volume'] },
  { id: 'irCab', title: 'IR Cab', subtitle: 'IR CAB · 0 = sem IR', params: ['irCab'] },
  { id: 'delay', title: 'Delay', subtitle: 'TIME', params: ['time'] },
  { id: 'reverb', title: 'Reverb', subtitle: 'SPACE', params: ['space'] },
  { id: 'mod', title: 'Mod', subtitle: 'MOD', params: ['mod'] },
  { id: 'antiFb', title: 'Anti-FB', subtitle: 'ANTI FB', params: ['antiFb'] },
  { id: 'comp', title: 'Comp', subtitle: 'COMP', params: ['comp'] },
  { id: 'eq', title: 'EQ 3 bandas', subtitle: 'BASS · MID · TREB', params: ['bass', 'mid', 'treb'] },
]

export const MODULE_MAP = Object.fromEntries(MODULES.map((m) => [m.id, m])) as Record<ModuleId, ModuleDef>

/**
 * O pedal não tem bypass por módulo: tem 3 chaves de seção (bytes 0x0A–0x0C do preset).
 * Os toggles dos nós controlam a seção inteira a que pertencem.
 */
export interface SectionDef {
  id: SectionId
  label: string
  modules: ModuleId[]
  note: string
}

export const SECTIONS: SectionDef[] = [
  { id: 'ir', label: 'IR', modules: ['irCab'], note: 'IR CAB' },
  { id: 'ambience', label: 'Ambiente', modules: ['delay', 'reverb', 'mod'], note: 'TIME · SPACE · MOD' },
  { id: 'tone', label: 'Tonalidade', modules: ['antiFb', 'comp', 'eq'], note: 'ANTI FB · COMP · BASS · MID · TREB' },
]

export const SECTION_MAP = Object.fromEntries(SECTIONS.map((s) => [s.id, s])) as Record<SectionId, SectionDef>

/** Volume não pertence a nenhuma chave de seção no pedal (não tem bypass). */
export const SECTION_OF_MODULE: Record<ModuleId, SectionId | null> = {
  volume: null,
  irCab: 'ir',
  delay: 'ambience',
  reverb: 'ambience',
  mod: 'ambience',
  antiFb: 'tone',
  comp: 'tone',
  eq: 'tone',
}

export const IR_SLOT_COUNT = 8

/** Distância gravada junto com cada IR, em % (float32 no registro = valor / 100). */
export const DISTANCE_RANGE = { min: 0, max: 100 } as const
export const DEFAULT_DISTANCE = 50

/** IR CAB 0 = sem IR; 1–8 = IRs 1–8 (índice de flash 0–7). */
export function cabinetToIrIndex(cabinet: number): number | null {
  return cabinet >= 1 && cabinet <= IR_SLOT_COUNT ? cabinet - 1 : null
}

export interface CustomIrMeta {
  name: string
  source: string
  distance: number | null
}

export interface Preset {
  name: string
  params: Record<ParamId, number>
  enabled: Record<ModuleId, boolean>
  customIr: CustomIrMeta
}

const allEnabled = (): Record<ModuleId, boolean> =>
  Object.fromEntries(MODULES.map((m) => [m.id, true])) as Record<ModuleId, boolean>

/** Presets reais capturados de um Cube Baby AC. Não adicionar valores inventados. */
const PRESET_1: Preset = {
  name: 'Preset 1 (exemplo real)',
  params: { volume: 95, irCab: 0, time: 34, space: 4, mod: 6, antiFb: 2, comp: 2, bass: 60, mid: 31, treb: 45 },
  enabled: allEnabled(),
  customIr: { name: '', source: '', distance: 5 },
}

const PRESET_2: Preset = {
  name: 'Preset 2 (exemplo real)',
  params: { volume: 46, irCab: 6, time: 118, space: 8, mod: 11, antiFb: 1, comp: 3, bass: 23, mid: 63, treb: 95 },
  enabled: allEnabled(),
  customIr: { name: '', source: '', distance: null },
}

export const SAMPLE_PRESETS: Record<PresetSlot, Preset> = {
  A: PRESET_1,
  B: PRESET_2,
  C: { ...structuredClone(PRESET_1), name: 'Cópia do Preset 1 (sem dados reais para C)' },
}

export const PRESET_SLOTS: PresetSlot[] = ['A', 'B', 'C']

export const slotToIndex = (slot: PresetSlot): number => PRESET_SLOTS.indexOf(slot)
