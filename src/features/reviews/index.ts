import { lazyFeature } from '../../shared/utils/lazyFeature'

export { useCampusReviews, type Review } from './useCampusReviews'
export { default as RoomReviewSummary } from './RoomReviewSummary'

export const ReviewForm = lazyFeature(() => import('./ReviewForm'))
export const RoomReviews = lazyFeature(() => import('./RoomReviews'))
