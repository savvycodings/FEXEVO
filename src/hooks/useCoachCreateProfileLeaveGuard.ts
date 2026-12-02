import { useCallback, useEffect, useRef } from 'react'
import { Alert } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import type { EventArg, NavigationAction } from '@react-navigation/native'
import { useTranslation } from 'react-i18next'

type Options = {
  /** When false, back / leave navigates immediately. */
  dirty: boolean
  /** Persist wizard progress before leaving (body-scan style). */
  onSaveDraft: () => void | Promise<void>
}

/**
 * Shared across every create-profile screen. Publishing / Leave & Save often pops
 * several routes at once; each would otherwise show its own leave alert.
 * Consume one pass per `beforeRemove` until the stack finishes leaving.
 */
let leavePassesRemaining = 0

function grantLeavePasses(count = 12) {
  leavePassesRemaining = Math.max(leavePassesRemaining, count)
}

function consumeLeavePass(): boolean {
  if (leavePassesRemaining <= 0) return false
  leavePassesRemaining -= 1
  return true
}

/**
 * Body-scan style leave prompt: Stay vs Leave & Save whenever the step has work
 * and the user tries to leave (back, tabs, etc.).
 * Call `allowNextNavigation()` before Continue / Skip / Publish so those aren’t blocked.
 */
export function useCoachCreateProfileLeaveGuard({ dirty, onSaveDraft }: Options) {
  const navigation = useNavigation()
  const { t } = useTranslation()
  const dirtyRef = useRef(dirty)
  const saveRef = useRef(onSaveDraft)
  const allowRef = useRef(false)

  dirtyRef.current = dirty
  saveRef.current = onSaveDraft

  const allowNextNavigation = useCallback(() => {
    allowRef.current = true
    // Cover multi-screen pops (publish / exit flow), not only this screen.
    grantLeavePasses(12)
  }, [])

  useEffect(() => {
    const onBeforeRemove = (
      e: EventArg<'beforeRemove', true, { action: NavigationAction }>,
    ) => {
      if (consumeLeavePass()) return
      if (allowRef.current) {
        allowRef.current = false
        return
      }
      if (!dirtyRef.current) return

      e.preventDefault()
      Alert.alert(t('coachCreateProfile.leaveTitle'), t('coachCreateProfile.leaveBody'), [
        { text: t('coachCreateProfile.leaveStay'), style: 'cancel' },
        {
          text: t('coachCreateProfile.leaveSave'),
          onPress: () => {
            void (async () => {
              try {
                await saveRef.current()
              } finally {
                // One save covers the whole wizard exit — don't re-prompt on each popped route.
                grantLeavePasses(12)
                allowRef.current = true
                navigation.dispatch(e.data.action)
              }
            })()
          },
        },
      ])
    }

    const unsub = navigation.addListener('beforeRemove', onBeforeRemove)
    return unsub
  }, [navigation, t])

  return { allowNextNavigation }
}
