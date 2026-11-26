import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

/** Page-local shell header (back + title left, profile right). null = normal global Header. */
export type ShellHeaderOverride = {
  title: string
  onBack: () => void
} | null

type Ctx = {
  override: ShellHeaderOverride
  setOverride: (next: ShellHeaderOverride) => void
}

const ShellHeaderOverrideContext = createContext<Ctx | null>(null)

/**
 * React state (not a module singleton) so Fast Refresh / leaving a page always
 * restores the global Header — the old module store could stay stuck and blank the left nav.
 */
export function ShellHeaderOverrideProvider({ children }: { children: ReactNode }) {
  const [override, setOverrideState] = useState<ShellHeaderOverride>(null)
  const setOverride = useCallback((next: ShellHeaderOverride) => {
    setOverrideState(next)
  }, [])
  const value = useMemo(() => ({ override, setOverride }), [override, setOverride])
  return (
    <ShellHeaderOverrideContext.Provider value={value}>{children}</ShellHeaderOverrideContext.Provider>
  )
}

export function useShellHeaderOverride(): ShellHeaderOverride {
  return useContext(ShellHeaderOverrideContext)?.override ?? null
}

export function useSetShellHeaderOverride(): (next: ShellHeaderOverride) => void {
  const ctx = useContext(ShellHeaderOverrideContext)
  return ctx?.setOverride ?? (() => {})
}
