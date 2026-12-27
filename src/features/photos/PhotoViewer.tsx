import type { Photo } from './PhotoLightbox'
import { Suspense, useState } from 'react'
import { Dialog } from '@base-ui/react/dialog'
import CloseIcon from '../../shared/components/CloseIcon'
import { lazyFeature } from '../../shared/utils/lazyFeature'
import './PhotoViewer.css'

const PhotoLightbox = lazyFeature(() => import('./PhotoLightbox'))

export default function PhotoViewer({ photos, className = '', imageClassName = '', thumbnailWidth, thumbnailHeight }: {
  photos: Photo[]; className?: string; imageClassName?: string; thumbnailWidth?: number; thumbnailHeight?: number
}) {
  const [index, setIndex] = useState(0)

  if (photos.length === 0) return null

  return (
    <Dialog.Root>
      {photos.map((photo, photoIndex) => (
        <Dialog.Trigger
          key={photo.id ?? photo.src}
          type="button"
          className={`photo-viewer-trigger ${className}`}
          aria-label={`${photo.alt}を全画面表示`}
          onClick={() => setIndex(photoIndex)}
        >
          <img src={photo.src} alt={photo.alt} className={imageClassName} width={thumbnailWidth} height={thumbnailHeight} loading="lazy" decoding="async" />
        </Dialog.Trigger>
      ))}
      <Dialog.Portal>
        <Dialog.Backdrop className="photo-viewer-backdrop" />
        <Dialog.Viewport className="photo-viewer-viewport">
          <Dialog.Popup className="photo-viewer" aria-describedby={undefined}>
            <Dialog.Title className="photo-viewer-title">{photos[index]?.alt ?? photos[0].alt}</Dialog.Title>
            <Suspense fallback={<p role="status">写真を読み込み中…</p>}>
              <PhotoLightbox photos={photos} index={index} setIndex={setIndex} />
            </Suspense>
            <Dialog.Close type="button" className="photo-viewer-close" aria-label="写真を閉じる">
              <CloseIcon />
            </Dialog.Close>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
