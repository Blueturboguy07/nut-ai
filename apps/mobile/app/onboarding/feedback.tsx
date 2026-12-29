import { router } from 'expo-router'
import { FeedbackStep, openReport } from '../../src/publik-report'

/** The last page of the set-up: where bug reports and ideas go (STEP.md). The plan opens it one time for each install. */
export default function FeedbackScreen() {
  return (
    <FeedbackStep
      ok="Continue"
      onClose={(send) => {
        router.replace('/(tabs)' as never)
        if (send) openReport()
      }}
    />
  )
}
