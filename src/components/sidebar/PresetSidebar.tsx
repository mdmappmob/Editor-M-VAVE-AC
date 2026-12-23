import { PresetControls } from './PresetControls'
import { IrSlotList } from './IrSlotList'
import { IrLibraryTools } from './IrLibraryTools'
import { CustomIrForm } from './CustomIrForm'
import { IrBackupList } from './IrBackupList'

export function PresetSidebar() {
  return (
    <aside aria-label="Presets e IRs" className="flex flex-col gap-6 rounded-2xl border border-border bg-surface p-4">
      <PresetControls />
      <IrSlotList />
      <IrLibraryTools />
      <CustomIrForm />
      <IrBackupList />
    </aside>
  )
}
