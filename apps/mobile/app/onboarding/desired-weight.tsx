import { router } from 'expo-router'
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { bmi, UNDERWEIGHT_BMI } from '@nutai/goals'
import { OnboardingScreen } from '../../src/components/onboarding/Chrome'
import { EditableValue, RulerPicker } from '../../src/components/onboarding/Controls'
import { nextRoute, stepIndex, TOTAL_STEPS } from '../../src/onboarding/flow'
import { inferredGoal, MAINTAIN_THRESHOLD_LB, setAnswer, useAnswers } from '../../src/onboarding/store'
import { useTheme } from '../../src/theme/ThemeProvider'
import { radius, space, type } from '../../src/theme/tokens'
import { SourcesLink } from '../../src/components/SourcesLink'
import { UNDERWEIGHT_NOTE } from '../../src/health-sources'
import { fromKg, lbToKg, toKg, weightRange, weightText, weightUnit } from '../../src/units'

const GOAL_LABEL = { lose: 'Lose weight', maintain: 'Maintain', gain: 'Gain weight' } as const

export default function DesiredWeightScreen() {
  const theme = useTheme()
  const { width } = useWindowDimensions()
  const a = useAnswers()

  const currentKg = a.weightKg ?? 88.4
  // Defaults to the CURRENT weight, i.e. "maintain", so the direction is
  // something the user chooses by moving, not something we assumed for them.
  const kg = a.desiredWeightKg ?? currentKg

  const shown = fromKg(kg, a.units)
  const { min, max } = weightRange(a.units)

  // The non-blocking underweight note. It appears HERE, at goal-weight entry,
  // rather than after the plan is generated — telling someone their target is
  // concerning only once it is already on screen is far worse than saying it
  // while they are choosing. It never blocks Continue.
  const goalBmi = a.heightCm ? bmi(kg, a.heightCm) : null
  const underweight = goalBmi != null && goalBmi < UNDERWEIGHT_BMI

  // Direction is DERIVED, and updates live as the ruler moves — pass the current
  // ruler value rather than the stored one so the label never lags a frame.
  const goal = inferredGoal({ weightKg: currentKg, desiredWeightKg: kg })
  const delta = weightText(Math.abs(kg - currentKg), a.units)
  const near = a.units === 'metric' ? weightText(lbToKg(MAINTAIN_THRESHOLD_LB), 'metric') : `${MAINTAIN_THRESHOLD_LB} lbs`

  return (
    <OnboardingScreen
      step={stepIndex('desired-weight')}
      total={TOTAL_STEPS}
      title="What is your desired weight?"
      onCta={() => {
        if (a.desiredWeightKg == null) setAnswer('desiredWeightKg', kg)
        router.push(nextRoute('desired-weight') as never)
      }}
    >
      <View style={{ alignItems: 'center', marginTop: 72 }}>
        <EditableValue
          label={GOAL_LABEL[goal]}
          value={shown}
          unit={weightUnit(a.units)}
          min={min}
          max={max}
          onCommit={(v) => setAnswer('desiredWeightKg', toKg(v, a.units))}
        />
      </View>

      <View style={{ marginTop: space.lg, marginHorizontal: -space.lg }}>
        <RulerPicker
          key={a.units}
          width={width}
          min={min}
          max={max}
          step={0.1}
          value={Number(shown.toFixed(1))}
          onChange={(v) => setAnswer('desiredWeightKg', toKg(v, a.units))}
        />
      </View>

      <View style={{ alignItems: 'center', marginTop: space.lg }}>
        <Text style={[type.caption, { color: theme.textMuted, textAlign: 'center' }]}>
          {goal === 'maintain'
            ? `Within ${near} of where you are — we'll set you up to maintain.`
            : `${delta} to ${goal === 'gain' ? 'gain' : 'lose'}. We work the direction out from these two numbers.`}
        </Text>
      </View>

      {underweight ? (
        <View style={[styles.note, { backgroundColor: theme.uncertainBg }]}>
          <Text style={[type.caption, { color: theme.text }]}>
            {UNDERWEIGHT_NOTE}
          </Text>
        </View>
      ) : null}
      <View style={{ marginTop: space.md }}>
        <SourcesLink screen="desired-weight" note={false} />
      </View>
    </OnboardingScreen>
  )
}

const styles = StyleSheet.create({
  note: { marginTop: space.xl, padding: space.lg, borderRadius: radius.lg },
})
