import type { Root } from 'react-dom/client'
import type { PhotoProgress } from '../../src/data/images/imageProcessor'

type Processor = typeof import('../../src/data/images/imageProcessor')


declare global {
  interface Window {
    testRoot: Root
    root: Root
    geoWatches: Map<number, { success: PositionCallback; failure: PositionErrorCallback }>
    geoStarts: number
    geoClears: number
    geoQueries: number
    geoWatchStarts: number
    lastGeoSuccess: PositionCallback
    geoPermission(state: PermissionState): void
    geoFix(): void
    geoFailure: PositionErrorCallback
    animated: boolean
    parentClosed: boolean
    posts: { imageFile: File }[]
    duplicateReview?: boolean
    failSave?: boolean
    submitted?: boolean
    selectedPhotos: string[]
    renderRooms(progress: PhotoProgress | null): void
    originalToBlob: HTMLCanvasElement['toBlob']
    processor: Processor
    makeImage(type: string, width?: number, height?: number, transparent?: boolean): Promise<File>
    describeImage(file: File): Promise<ReturnType<Processor['inspectImage']> & {
      name: string; size: number; alpha: number; top: number[]; bottom: number[]; metadata: boolean
    }>
  }
}
