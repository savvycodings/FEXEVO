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
  }, [])

  useEffect(() => {
    const onBeforeRemove = (
      e: EventArg<'beforeRemove', true, { action: NavigationAction }>,
    ) => {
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
              await saveRef.current()
              allowRef.current = true
              navigation.dispatch(e.data.action)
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
