import { useState, useEffect } from 'react'
import type { SampleRequest, SampleResult } from '../shared/research'
import { request, useApp } from './core'

export function useSamples(selection: SampleRequest | undefined) {
  const { w } = useApp()
  const key = selection ? JSON.stringify(selection) : ''
  const [result, set] = useState<{ key: string; data?: SampleResult; error?: string }>()
  useEffect(() => {
    if (!key) return
    let active = true
    request<SampleResult>('samples', JSON.parse(key))
      .then((data) => {
        if (active) set({ key, data })
      })
      .catch((error) => {
        if (active) set({ key, error: error.message })
      })
    return () => {
      active = false
    }
  }, [key, w.revision])
  return result?.key === key ? result : undefined
}
