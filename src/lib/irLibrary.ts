/**
 * Biblioteca local de metadados dos IRs (nome e origem por slot, 0–7).
 *
 * O registro de IR na flash do pedal guarda só distância e amostras — não guarda nome.
 * Estes metadados ficam no armazenamento local DESTE navegador e podem ser exportados/
 * importados como JSON para backup ou para levar a outro aparelho. O JSON tem apenas
 * nomes/origens, nunca amostras de áudio.
 */
export const IR_LIBRARY_FILE = 'cube-baby-ir-library.json'
export const MAX_IR_NAME_LENGTH = 32
export const MAX_IR_SOURCE_LENGTH = 200

const APP_ID = 'cube-baby-ac-editor'
const LIBRARY_VERSION = 1
const STORAGE_KEY = 'cube-baby-ac-editor.ir-library.v1'
export const IR_SLOT_COUNT = 8

export interface IrLibraryEntry {
  name: string
  source: string
}

/** Chave = índice do slot (0–7). */
export type IrLibrary = Record<number, IrLibraryEntry>

export interface ParsedIrLibrary {
  library: IrLibrary
  /** Entradas que existiam no arquivo mas foram ignoradas (slot inválido, nome vazio etc.). */
  rejected: number
}

const cleanText = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '')

export function serializeIrLibrary(library: IrLibrary): string {
  const irs = Object.keys(library)
    .map(Number)
    .filter((index) => Number.isInteger(index) && index >= 0 && index < IR_SLOT_COUNT)
    .sort((a, b) => a - b)
    .map((index) => {
      const entry = library[index]
      return {
        slot: index + 1,
        name: cleanText(entry?.name, MAX_IR_NAME_LENGTH),
        source: cleanText(entry?.source, MAX_IR_SOURCE_LENGTH),
      }
    })
    .filter((entry) => entry.name.length > 0)
  return JSON.stringify({ app: APP_ID, version: LIBRARY_VERSION, irs }, null, 2)
}

export function parseIrLibrary(text: string): ParsedIrLibrary {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Arquivo inválido: não é um JSON válido.')
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('JSON inválido: esperado um objeto com a lista "irs".')
  }
  const doc = data as { app?: unknown; irs?: unknown }
  if (doc.app !== undefined && doc.app !== APP_ID) {
    throw new Error('Este JSON não parece ser a biblioteca de metadados do Cube Baby AC Editor.')
  }
  if (!Array.isArray(doc.irs)) {
    throw new Error('JSON inválido: campo "irs" ausente ou não é uma lista.')
  }
  const library: IrLibrary = {}
  let rejected = 0
  for (const item of doc.irs) {
    if (!item || typeof item !== 'object') {
      rejected++
      continue
    }
    const raw = item as { slot?: unknown; name?: unknown; source?: unknown }
    const slotNumber = typeof raw.slot === 'number' ? raw.slot : Number(raw.slot)
    const name = cleanText(raw.name, MAX_IR_NAME_LENGTH)
    if (!Number.isInteger(slotNumber) || slotNumber < 1 || slotNumber > IR_SLOT_COUNT || !name) {
      rejected++
      continue
    }
    library[slotNumber - 1] = { name, source: cleanText(raw.source, MAX_IR_SOURCE_LENGTH) }
  }
  if (Object.keys(library).length === 0) {
    throw new Error('Nenhuma entrada válida no arquivo (slot 1–8 e nome obrigatórios).')
  }
  return { library, rejected }
}

export function loadIrLibrary(): IrLibrary {
  try {
    if (typeof localStorage === 'undefined') return {}
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    return parseIrLibrary(raw).library
  } catch {
    return {}
  }
}

export function saveIrLibrary(library: IrLibrary): void {
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(STORAGE_KEY, serializeIrLibrary(library))
  } catch {
    // Armazenamento indisponível (modo privado/cota): os nomes continuam só na sessão.
  }
}
