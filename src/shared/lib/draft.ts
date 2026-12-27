export type Draft = { saving: boolean; hasChanges: () => boolean }
export type DraftNavigation = {
  draftRef: React.RefObject<Draft | null>
  navigate: (action: () => void) => void
}
