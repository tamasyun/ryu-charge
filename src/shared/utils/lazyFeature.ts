import { lazy, createElement } from 'react'
import FeatureLoadError from '../components/FeatureLoadError'

export function lazyFeature<P extends object>(load: () => Promise<{ default: React.ComponentType<P> }>) {
  return lazy<React.ComponentType<P>>(() => load().catch(() => ({
    default: (props: P) => createElement(FeatureLoadError, {
      open: 'open' in props && typeof props.open === 'boolean' ? props.open : true,
    }),
  })))
}
