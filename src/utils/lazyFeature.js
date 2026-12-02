import { lazy } from 'react'
import FeatureLoadError from '../components/FeatureLoadError'

export function lazyFeature(load) {
  return lazy(() => load().catch(() => ({ default: FeatureLoadError })))
}
