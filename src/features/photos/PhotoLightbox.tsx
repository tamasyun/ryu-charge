import Lightbox from 'yet-another-react-lightbox'
import Inline from 'yet-another-react-lightbox/plugins/inline'
import Counter from 'yet-another-react-lightbox/plugins/counter'
import 'yet-another-react-lightbox/styles.css'
import 'yet-another-react-lightbox/plugins/counter.css'

export type Photo = { id?: string; src: string; alt: string }

export default function PhotoLightbox({ photos, index, setIndex }: {
  photos: Photo[]; index: number; setIndex: (index: number) => void
}) {
  const multiple = photos.length > 1

  return (
    <Lightbox
      plugins={multiple ? [Inline, Counter] : [Inline]}
      slides={photos}
      index={index}
      on={{ view: ({ index }) => setIndex(index) }}
      controller={{ closeOnEscape: false }}
      carousel={{ finite: !multiple, imageProps: { className: 'photo-viewer-image' } }}
      labels={{
        Previous: '前の写真', Next: '次の写真',
        'Photo gallery': '写真ギャラリー', Carousel: 'カルーセル', Slide: '写真',
        '{index} of {total}': '{total}枚中{index}枚目',
      }}
      counter={{ container: { className: 'photo-viewer-counter' } }}
      render={{
        ...(!multiple && { buttonPrev: () => null, buttonNext: () => null }),
        iconError: () => <p className="photo-viewer-error" role="alert">写真を読み込めませんでした。</p>,
      }}
    />
  )
}
