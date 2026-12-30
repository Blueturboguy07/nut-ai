import { router } from 'expo-router'
import { useMemo } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  computeCalorieTarget,
  computeMacros,
  KCAL_PER_LB,
  type BodyInputs,
} from '@nutai/goals'
import { Icon, type IconName } from '../../src/components/Icon'
import { ProgressChart } from '../../src/components/onboarding/Charts'
import { SourcesLink } from '../../src/components/SourcesLink'
import { FLOOR_REASON } from '../../src/health-sources'
import { StatusBarScrim } from '../../src/components/StatusBarScrim'
import { planDateLine, planGoalLine } from '../../src/onboarding/goal-copy'
import { persistOnboarding } from '../../src/onboarding/persist'
import {
  activityFor,
  ageFrom,
  DIET_BIAS,
  inferredGoal,
  useAnswers,
} from '../../src/onboarding/store'
import { BugButton, feedbackStepSeen, noteError } from '../../src/publik-report'
import { useTheme } from '../../src/theme/ThemeProvider'
import { APP_NAME } from '../../src/inference/publik-copy'
import { radius, space, type } from '../../src/theme/tokens'
import { kgToLb, paceText, weightText } from '../../src/units'

/**
 * The plan reveal.
 *
 * This is where every earlier answer cashes out, and where the screen is most
 * careful about what it is willing to claim.
 *
 * KEPT: the editable calorie and macro cards, the "Your info" recap, and "How
 * to reach your goals". Those are genuinely useful.
 *
 * CHANGED (blind test round 1, Nov 14 2026, B6): the headline is the goal
 * with no date ("Goal: lose 12 lbs", not "... by March 3"). The date at the
 * chosen pace is a separate line labeled "Estimate, not a promise". The
 * estimated-progress chart shows only when the goal is to lose weight, with
 * the same label; "Maintain" and "Gain" get no projected curve
 * (src/onboarding/goal-copy.ts).
 *
 * REMOVED (App Store 2.1, Nov 14 2026): "What we set up for you". It listed
 * features that do not exist (reminders, calorie rollover, diet-biased food
 * matches, meal ideas, a Today screen that changes with your answers).
 *
 * CUT, deliberately:
 *   - "Trusted by millions: 10M+ users, 4.8 stars". We have no users. Inventing
 *     social proof is fabricating a record, and a rating counter on a plan screen
 *     is a conversion device, not information.
 *   - The "Without Nut AI ❌ / With Nut AI ✅" comparison. It is an ad, placed
 *     where a person is looking at their own body data.
 *
 * ADDED: the arithmetic. A target with no way to see where it came from is a
 * black box. Every number here can be traced, and the safety floor explains
 * itself in words whenever it fires.
 */
export default function PlanScreen() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const a = useAnswers()

  const derivedGoal = inferredGoal(a)

  const plan = useMemo(() => {
    // Today, not a fixed date: the goal date and the age are counted from now.
    const now = Date.now()
    const body: BodyInputs = {
      sex: a.sex ?? 'unspecified',
      weightKg: a.weightKg ?? 80,
      heightCm: a.heightCm ?? 170,
      ageYears: ageFrom(a, now),
    }

    const currentKg = a.weightKg ?? 80
    const targetKg = a.desiredWeightKg ?? currentKg
    const deltaLb = Math.abs(kgToLb(targetKg) - kgToLb(currentKg))

    // A sane default rate, then let the floor clamp argue with it if it must.
    const rate = derivedGoal === 'maintain' ? 0 : Math.min(1, Math.max(0.25, deltaLb / 12))

    const target = computeCalorieTarget({
      ...body,
      activity: activityFor(a.workoutsPerWeek),
      goal: derivedGoal,
      rateLbPerWeek: rate,
      metric: a.units === 'metric',
    })
    const macros = computeMacros(target.target, body.weightKg, derivedGoal)

    // Target date from the actual arithmetic, not a flattering guess.
    const weeks = rate > 0 ? deltaLb / rate : 0
    const date = new Date(now + weeks * 7 * 86_400_000)
    const dateLabel = date.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })

    return { target, macros, deltaLb, dateLabel, rate }
  }, [a, derivedGoal])

  const gaining = derivedGoal === 'gain'
  const goalLine = planGoalLine(derivedGoal, plan.deltaLb, a.units)
  const dateLine = planDateLine(derivedGoal, plan.deltaLb, plan.dateLabel)

  const diet = a.dietStyle ? DIET_BIAS[a.dietStyle] : null

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: space.lg,
          paddingTop: insets.top + space.xl,
          paddingBottom: 140,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ alignItems: 'center' }}>
          <View style={[styles.check, { backgroundColor: theme.text }]}>
            <Icon name="check" size={22} color={theme.bg} weight={2.4} />
          </View>
          <Text style={[styles.goal, { color: theme.text }]}>{goalLine}</Text>
          {dateLine ? (
            <Text style={[type.caption, { color: theme.textMuted, marginTop: space.sm, textAlign: 'center' }]}>
              {dateLine}
            </Text>
          ) : null}
          <BugButton style={{ position: 'absolute', top: 0, right: 0 }} />
        </View>

        {derivedGoal === 'lose' && dateLine ? (
          <View style={{ marginTop: space.xl }}>
            <ProgressChart
              targetLabel={weightText(a.desiredWeightKg ?? a.weightKg ?? 80, a.units)}
              dateLabel={plan.dateLabel}
            />
          </View>
        ) : null}

        {/* Daily recommendation */}
        <View style={[styles.section, { backgroundColor: theme.bgSunken }]}>
          <Text style={[type.heading, { color: theme.text }]}>Your daily recommendation</Text>
          <Text style={[type.caption, { color: theme.textMuted, marginTop: 2 }]}>
            You can edit this anytime
          </Text>

          <View style={[styles.bigCard, { backgroundColor: theme.bgElevated }]}>
            <View style={[styles.iconSq, { backgroundColor: theme.bgSunken }]}>
              <Icon name="flame" size={20} color={theme.text} />
            </View>
            <View>
              <Text style={[styles.bigNum, { color: theme.text }]}>
                {Math.round(plan.target.target)}
              </Text>
              <Text style={[type.caption, { color: theme.textMuted }]}>Calories</Text>
            </View>
          </View>

          <View style={styles.macroRow}>
            <MacroCard label="Protein" value={plan.macros.protein_g} icon="protein" color={theme.protein} />
            <MacroCard label="Carbs" value={plan.macros.carbs_g} icon="carbs" color={theme.carbs} />
            <MacroCard label="Fats" value={plan.macros.fat_g} icon="fat" color={theme.fat} />
          </View>
          {/* App Store 1.4.1 (Dec 2026): the sources, one tap from the target. */}
          <View style={{ marginTop: space.sm }}>
            <SourcesLink screen="plan" />
          </View>
        </View>

        {/* The floor clamp explains itself, in words, right where it applied. */}
        {plan.target.floorApplied ? (
          <View style={[styles.notice, { backgroundColor: theme.uncertainBg }]}>
            <Text style={[type.bodyStrong, { color: theme.text }]}>We raised your target</Text>
            <Text style={[type.caption, { color: theme.text, marginTop: space.xs }]}>
              {plan.target.floorExplanation} {FLOOR_REASON}
            </Text>
          </View>
        ) : null}

        {plan.target.warnings.map((w) => (
          <View key={w} style={[styles.notice, { backgroundColor: theme.uncertainBg }]}>
            <Text style={[type.caption, { color: theme.text }]}>{w}</Text>
          </View>
        ))}

        {/* Where the number came from. */}
        <View style={[styles.section, { backgroundColor: theme.bgSunken }]}>
          <Text style={[type.heading, { color: theme.text }]}>How we got there</Text>
          <Text style={[type.caption, { color: theme.textMuted, marginTop: 2 }]}>
            No black box. Check our arithmetic.
          </Text>
          <View style={[styles.mathCard, { backgroundColor: theme.bgElevated }]}>
            {/* Plain words, not "BMR (Mifflin-St Jeor)" (blind test round 2, N7). */}
            <MathRow label="Calories your body uses at rest" value={`${Math.round(plan.target.bmr)} kcal`} />
            <MathRow
              label={`With your activity (${activityFor(a.workoutsPerWeek)})`}
              value={`${Math.round(plan.target.tdee)} kcal`}
            />
            {derivedGoal !== 'maintain' ? (
              <MathRow
                label={`${gaining ? '+' : '−'} ${paceText(plan.rate, a.units)}/week`}
                value={`${gaining ? '+' : '−'}${Math.round((plan.rate * KCAL_PER_LB) / 7)} kcal`}
              />
            ) : null}
            <MathRow label="Your daily target" value={`${Math.round(plan.target.target)} kcal`} strong />
          </View>
          <View style={{ marginTop: space.sm }}>
            <SourcesLink screen="plan" note={false} />
          </View>
        </View>

        {/* Your info */}
        <View style={[styles.section, { backgroundColor: theme.bgSunken }]}>
          <Text style={[type.heading, { color: theme.text }]}>Your info</Text>
          <Text style={[type.caption, { color: theme.textMuted, marginTop: 2 }]}>
            Based on your inputs.
          </Text>
          <View style={[styles.mathCard, { backgroundColor: theme.bgElevated }]}>
            <InfoRow icon="person" label="Starting weight" value={weightText(a.weightKg ?? 80, a.units)} />
            <InfoRow icon="target" label="Goal weight" value={weightText(a.desiredWeightKg ?? a.weightKg ?? 80, a.units)} />
            <InfoRow icon="steps" label="Activity level" value={activityFor(a.workoutsPerWeek)} />
            {diet ? <InfoRow icon="bowl" label="Diet" value={diet.label} /> : null}
          </View>
        </View>

        {/* How to reach your goals */}
        <View style={[styles.section, { backgroundColor: theme.bgSunken }]}>
          <Text style={[type.heading, { color: theme.text }]}>How to reach your goals</Text>
          <View style={{ marginTop: space.md, gap: space.sm }}>
            <HowRow icon="scan" text="Track your food" />
            <HowRow icon="flame" text="Follow your daily calorie recommendation" />
            <HowRow icon="scaleBalance" text="Balance your carbs, protein and fat" />
            <HowRow icon="chart" text="Check the trend, not the daily number" />
          </View>
        </View>

        <Text style={[type.caption, { color: theme.textFaint, marginTop: space.xl, lineHeight: 19 }]}>
          These are estimates from population equations, not measurements of you. {APP_NAME} is not a
          medical device. Adjust anything that does not fit, and talk to a dietitian or doctor
          before making medical decisions.
        </Text>
      </ScrollView>

      <View
        style={[
          styles.dock,
          { paddingBottom: Math.max(insets.bottom, space.lg), backgroundColor: theme.bg, borderTopColor: theme.border },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            // Persist BEFORE navigating. A plan the user saw but the app forgot
            // is worse than no plan: they would arrive at a Today screen whose
            // targets contradict the screen they just approved.
            void persistOnboarding(a, plan.target, plan.macros).then(
              async () => {
                router.replace(((await feedbackStepSeen()) ? '/(tabs)' : '/onboarding/feedback') as never)
              },
              (e: unknown) => {
                console.warn('set-up was not saved', e)
                noteError(e)
                Alert.alert('Your plan could not be saved. Please try again.')
              },
            )
          }}
          style={[styles.cta, { backgroundColor: theme.text }]}
        >
          <Text style={[type.bodyStrong, { color: theme.bg, fontSize: 18 }]}>Let's get started!</Text>
        </Pressable>
      </View>
      <StatusBarScrim />
    </View>
  )
}

function MacroCard({ label, value, icon, color }: { label: string; value: number; icon: IconName; color: string }) {
  const theme = useTheme()
  return (
    <View style={[styles.macroCard, { backgroundColor: theme.bgElevated }]}>
      <View style={[styles.iconSq, { backgroundColor: theme.bgSunken, width: 34, height: 34 }]}>
        <Icon name={icon} size={18} color={color} />
      </View>
      <Text style={[styles.macroNum, { color: theme.text }]}>{Math.round(value)}g</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
        <Text style={[type.caption, { color: theme.textMuted }]}>{label}</Text>
      </View>
    </View>
  )
}

function MathRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const theme = useTheme()
  return (
    <View style={styles.mathRow}>
      <Text style={[strong ? type.bodyStrong : type.body, { color: strong ? theme.text : theme.textMuted, flex: 1 }]}>
        {label}
      </Text>
      <Text style={[type.bodyStrong, { color: theme.text }]}>{value}</Text>
    </View>
  )
}

function InfoRow({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  const theme = useTheme()
  return (
    <View style={styles.mathRow}>
      <View style={{ width: 26 }}>
        <Icon name={icon} size={17} color={theme.textMuted} />
      </View>
      <Text style={[type.body, { color: theme.textMuted, flex: 1 }]}>{label}</Text>
      <Text style={[type.bodyStrong, { color: theme.text }]}>{value}</Text>
    </View>
  )
}

function HowRow({ icon, text }: { icon: IconName; text: string }) {
  const theme = useTheme()
  return (
    <View style={[styles.howRow, { backgroundColor: theme.bgElevated }]}>
      <Icon name={icon} size={22} color={theme.text} />
      <Text style={[type.bodyStrong, { color: theme.text, flex: 1 }]}>{text}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  check: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  goal: {
    fontSize: 32, lineHeight: 40, fontWeight: '800', letterSpacing: -1,
    textAlign: 'center', marginTop: space.lg,
  },
  section: { marginTop: space.xl, padding: space.lg, borderRadius: radius.xl },
  bigCard: {
    flexDirection: 'row', alignItems: 'center', gap: space.lg,
    marginTop: space.md, padding: space.lg, borderRadius: radius.lg,
  },
  iconSq: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  bigNum: { fontSize: 38, fontWeight: '800', letterSpacing: -1.2 },
  macroRow: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  macroCard: { flex: 1, padding: space.md, borderRadius: radius.lg, gap: space.xs },
  macroNum: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
  mathCard: { marginTop: space.md, padding: space.lg, borderRadius: radius.lg, gap: space.md },
  mathRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  notice: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg },
  howRow: {
    flexDirection: 'row', alignItems: 'center', gap: space.lg,
    padding: space.lg, borderRadius: radius.lg,
  },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.lg, borderTopWidth: StyleSheet.hairlineWidth },
  cta: { height: 60, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
})
