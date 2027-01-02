import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { WebLookupResult } from '@nutai/core-schema'
import type { DisplayTotals } from '@nutai/totals'
import { AiResultLinks } from '../src/components/AiResultLinks'
import { StatusBarScrim } from '../src/components/StatusBarScrim'
import { useKeyboardInset } from '../src/components/useKeyboardInset'
import { estimateRangeSentence } from '../src/scan/estimate-copy'
import { ConfidenceChip, ConfidenceReasons } from '../src/components/ConfidenceChip'
import { Icon, type IconName } from '../src/components/Icon'
import { logMeal } from '../src/data/repo'
import { openPublikLink, usePurchaseLinks } from '../src/inference/publik'
import { waitText } from '../src/inference/own-key-copy'
import { fixScan, leaveScan, lookupOther, retryScan, stopScan } from '../src/scan/orchestrator'
import {
  answerQuestion,
  applyWebOption,
  editGrams,
  removeRow,
  reset,
  useScan,
  type WebLookupState,
} from '../src/scan/store'
import { noteError } from '../src/publik-report'
import { useTheme } from '../src/theme/ThemeProvider'
import { KEYBOARD_DONE_ID, KeyboardDoneBar } from '../src/components/KeyboardDone'
import { MIN_TAP_TARGET, radius, space, tap, tapIcon, type } from '../src/theme/tokens'
import { RESULT_VALUES_LINE } from '../src/health-sources'

/** From these seconds on, the wait for the AI shows its time, and then the way out. */
const SHOW_WAIT_S = 5
const SHOW_STOP_S = 20

/** The time now. It draws the screen again each second while `on`. */
function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!on) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [on])
  return now
}

/** "36 s", "4:05" */
const clock = (s: number): string => (s < 100 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)

/** The call to the AI gave no answer: it says nothing about the photo. */
const NO_ANSWER = ['offline', 'timeout-ambiguous', 'error-retryable', 'stopped']

/**
 * The result screen.
 *
 * SPEC-accuracy-engine.md §8.2, and ruling 2 of PLAN.md §3.3.
 *
 * ONE primary action: `Log it`. There is no `Fix Results` mode.
 *
 * That is not a simplification, it is the fix. A separate "fix mode" structurally
 * forces the interruption cost to be paid even when nothing is worth asking, and
 * it is what makes "re-analysis that deletes the ingredients you already
 * corrected" possible at all. THE REVIEW SCREEN IS THE FIX SCREEN. Every row is
 * editable in place, and every edit recomputes locally, instantly, for free.
 */
export default function Result() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const keyboard = useKeyboardInset()
  const phase = useScan()
  const purchaseLinks = usePurchaseLinks()
  const [expandedBand, setExpandedBand] = useState(false)
  const [logging, setLogging] = useState(false)
  const [fixOpen, setFixOpen] = useState(false)
  const [fixText, setFixText] = useState('')

  // For "Report a Bug": the kind of the failure, not its sentence, because that sentence can name the food.
  const fault = phase.kind === 'failed' ? `A scan failed (${phase.failureKind ?? 'no kind'})` : ''
  useEffect(() => noteError(fault), [fault])

  useEffect(() => leaveScan, [])
  const waiting = phase.kind === 'analyzing' ? phase.waiting : undefined
  const retryAt = phase.kind === 'failed' ? phase.retryAt : undefined
  const now = useNow(waiting != null || retryAt != null)

  if (phase.kind === 'analyzing' || phase.kind === 'captured') {
    const stage = phase.kind === 'analyzing' ? phase.stage : 'preparing'
    const copy =
      stage === 'preparing'
        ? 'Preparing the photo…'
        : stage === 'identifying'
          ? 'Identifying ingredients…'
          : 'Matching the nutrition database…'
    const waited = waiting ? Math.max(0, Math.floor((now - waiting.since) / 1000)) : 0
    const long = waited >= SHOW_STOP_S
    // No photo: "Describe a meal" (the person's words) or a barcode.
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        {phase.photoUri ? <Image source={{ uri: phase.photoUri }} style={styles.photo} /> : null}
        <ActivityIndicator color={theme.textMuted} style={{ marginTop: space.xl }} />
        <Text style={[type.heading, { color: theme.text, marginTop: space.md }]}>{copy}</Text>
        {waiting && waited >= SHOW_WAIT_S ? (
          <Text style={[type.label, { color: theme.textMuted, marginTop: space.sm }]}>
            Waiting for {waiting.company} · {clock(waited)}
          </Text>
        ) : null}
        {waiting && long ? (
          <Text style={[type.caption, { color: theme.textMuted, marginTop: space.sm, textAlign: 'center' }]}>
            This can take up to {waitText(waiting.limitS)}.
          </Text>
        ) : phase.photoUri ? (
          <Text style={[type.caption, { color: theme.textMuted, marginTop: space.sm, textAlign: 'center' }]}>
            Your photo is saved — nothing is lost if this fails.
          </Text>
        ) : null}
        {long ? (
          <Pressable
            accessibilityRole="button"
            onPress={stopScan}
            style={[styles.secondary, { borderColor: theme.border, marginTop: space.xl }]}
          >
            <Text style={[type.bodyStrong, { color: theme.text }]}>Stop</Text>
          </Pressable>
        ) : null}
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={[tap, { marginTop: space.xl }]}>
          <Text style={[type.body, { color: theme.textMuted }]}>Close</Text>
        </Pressable>
      </View>
    )
  }

  if (phase.kind === 'failed') {
    // A plan limit (publik 402, weekly or daily limit): plain words, when it
    // resets (in the message), the storefront rule, and Use my own key.
    const limit = phase.failureKind === 'quota-exhausted'
    const pause = retryAt ? Math.ceil((retryAt - now) / 1000) : 0
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        {phase.photoUri ? <Image source={{ uri: phase.photoUri }} style={[styles.photo, { opacity: 0.5 }]} /> : null}
        <Text style={[type.heading, { color: theme.text, marginTop: space.xl, textAlign: 'center' }]}>
          {limit ? 'Limit reached' : NO_ANSWER.includes(phase.failureKind ?? '') ? 'The scan did not finish' : 'Could not read this meal'}
        </Text>
        <Text style={[type.caption, { color: theme.textMuted, marginTop: space.sm, textAlign: 'center', lineHeight: 19 }]}>
          {phase.message}
        </Text>
        {/* The one link a failure may carry (publik API's top_up_url: Get a
            plan). The URL was origin-checked when the failure was
            classified, and again by openPublikLink, which opens it in the
            in-app browser sheet. None in an App Store build outside the US
            storefront: those publik pages sell plans (usePurchaseLinks). */}
        {phase.action && purchaseLinks ? (
          <Pressable
            onPress={() => void openPublikLink(phase.action!.url)}
            style={[styles.primary, { backgroundColor: theme.text, marginTop: space.xl, paddingHorizontal: space.xl }]}
          >
            <Text style={[type.bodyStrong, { color: theme.bg }]}>{phase.action.label}</Text>
          </Pressable>
        ) : null}
        {limit ? (
          <Pressable
            onPress={() => router.push('/provider-settings' as never)}
            style={[styles.primary, { backgroundColor: theme.text, marginTop: space.xl, paddingHorizontal: space.xl }]}
          >
            <Text style={[type.bodyStrong, { color: theme.bg }]}>{phase.ownKey ? 'Change the AI model' : 'Use my own key'}</Text>
          </Pressable>
        ) : null}
        {phase.canRetry ? (
          <Pressable
            accessibilityRole="button"
            disabled={pause > 0}
            onPress={() => void retryScan()}
            style={
              limit
                ? [styles.secondary, { borderColor: theme.border, marginTop: space.md }]
                : [styles.primary, { backgroundColor: theme.text, marginTop: space.xl, paddingHorizontal: space.xl }, pause > 0 && { opacity: 0.5 }]
            }
          >
            <Text style={[type.bodyStrong, { color: limit ? theme.text : theme.bg }]}>
              {pause > 0 ? `Try again in ${clock(pause)}` : 'Try again'}
            </Text>
          </Pressable>
        ) : null}
        {/* A photo the model could not read: the person can say what it was. */}
        {phase.photoUri && !limit ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => { reset(); router.replace('/describe-meal' as never) }}
            style={[tap, { marginTop: space.lg }]}
          >
            <Text style={[type.label, { color: theme.protein }]}>Describe the meal instead</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={() => { reset(); router.back() }}
          style={[tap, { marginTop: space.sm }]}
        >
          <Text style={[type.body, { color: theme.textMuted }]}>Close</Text>
        </Pressable>
      </View>
    )
  }

  if (phase.kind !== 'ready') {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <Text style={[type.heading, { color: theme.text }]}>Nothing to show yet</Text>
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={[tap, { marginTop: space.xl }]}>
          <Text style={[type.body, { color: theme.textMuted }]}>Close</Text>
        </Pressable>
      </View>
    )
  }

  const { result } = phase
  const highlighted = result.questions.filter((q) => q.state === 'highlighted')
  const preAnswered = result.questions.filter((q) => q.state === 'pre_answered')

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingTop: insets.top + space.lg, paddingBottom: 120 + keyboard }}>
        <Text style={[type.title, { color: theme.text }]}>
          {result.items[0]?.row.displayName ?? 'Your meal'}
        </Text>

        {/* The point estimate leads. The band qualifies it — it never replaces it. */}
        <View style={{ marginTop: space.lg }}>
          <Text style={[type.hero, { color: theme.text }]}>{result.totals.kcal}</Text>
          <Text style={[type.caption, { color: theme.textMuted, marginTop: -space.xs }]}>kcal</Text>
          {/* The same rounded number is saved (blind test round 2, N3), and
              it says plainly that it is an estimate with a range. */}
          {estimateRangeSentence(result.totals.kcal, result.mealBand) ? (
            <Text style={[type.caption, { color: theme.textMuted, marginTop: space.sm, lineHeight: 19 }]}>
              {estimateRangeSentence(result.totals.kcal, result.mealBand)}
            </Text>
          ) : null}

          <View style={{ marginTop: space.md }}>
            <ConfidenceChip
              value={result.totals.kcal}
              band={result.mealBand}
              expanded={expandedBand}
              onPress={() => setExpandedBand((v) => !v)}
            />
            {expandedBand && <ConfidenceReasons band={result.mealBand} />}
          </View>
        </View>

        <StatsPager totals={result.totals} />

        {/* Highlighted questions: at most two, ever. */}
        {highlighted.map((q) => (
          <View key={q.question.id} style={[styles.qCard, { borderColor: theme.uncertain, backgroundColor: theme.uncertainBg }]}>
            <Text style={[type.bodyStrong, { color: theme.text }]}>{q.text}</Text>
            <View style={styles.chipRow}>
              {q.question.options.map((opt) => (
                <Pressable
                  key={opt.value}
                  accessibilityRole="button"
                  onPress={() => answerQuestion(q, opt.value)}
                  style={[styles.chip, { borderColor: theme.uncertain }]}
                >
                  <Text style={[type.label, { color: theme.text }]}>{opt.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}

        {/* Every silent default is shown. None is ever hidden. */}
        {preAnswered.length > 0 && (
          <View style={{ marginTop: space.lg, gap: space.xs }}>
            {preAnswered.map((q) => (
              <Pressable key={q.question.id} accessibilityRole="button" onPress={() => answerQuestion(q, q.appliedDefault ?? '')} style={tap}>
                <Text style={[type.caption, { color: theme.textMuted }]}>
                  {q.disclosure} · <Text style={{ color: theme.uncertain }}>change</Text>
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        <Text style={[type.label, { color: theme.textMuted, marginTop: space.xl }]}>Ingredients</Text>

        {result.meal.ingredients.map((row) => {
          const item = result.items.find((i) => i.row.id === row.id)
          const lookup = phase.webLookups[row.id]
          return (
            <View key={row.id}>
              <View style={[styles.row, { borderColor: theme.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { color: theme.text }]}>{row.displayName}</Text>
                  {row.origin === 'web_lookup' && row.sourceUrl ? (
                    <Text style={[type.micro, { color: theme.textMuted, marginTop: 2 }]}>
                      From {domainOf(row.sourceUrl)}
                    </Text>
                  ) : row.isEstimate ? (
                    <Text style={[type.micro, { color: theme.uncertain, marginTop: 2 }]}>AI ESTIMATE</Text>
                  ) : null}
                  {item && <ConfidenceChip value={(row.nutrientSnapshot.kcal * row.grams) / 100} band={item.band} />}
                </View>

                <TextInput
                  accessibilityLabel={`Grams of ${row.displayName}`}
                  keyboardType="numeric"
                  inputAccessoryViewID={KEYBOARD_DONE_ID}
                  defaultValue={String(Math.round(row.grams))}
                  onChangeText={(t) => editGrams(row.id, Number(t))}
                  style={[styles.gramInput, { color: theme.text, borderColor: theme.border }]}
                />

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${row.displayName}`}
                  onPress={() => removeRow(row.id)}
                  style={styles.remove}
                >
                  <Text style={{ color: theme.textFaint, fontSize: 20 }}>×</Text>
                </Pressable>
              </View>

              {lookup ? <WebLookupCard rowId={row.id} state={lookup} /> : null}
            </View>
          )
        })}

        <Text style={[type.caption, { color: theme.textMuted, marginTop: space.lg, lineHeight: 19 }]}>
          {RESULT_VALUES_LINE}
        </Text>
        <AiResultLinks source="result" />
      </ScrollView>
      <StatusBarScrim />
      <KeyboardDoneBar />

      {/* Above the keyboard while it is open (blind test round 2, N8). */}
      <View
        style={[
          styles.actions,
          {
            bottom: keyboard,
            paddingBottom: keyboard > 0 ? space.md : Math.max(insets.bottom, space.lg),
            backgroundColor: theme.bg,
            borderColor: theme.border,
          },
        ]}
      >
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setFixOpen(true)}
            style={[styles.secondary, { borderColor: theme.border }]}
          >
            <Icon name="pencil" size={16} color={theme.text} />
            <Text style={[type.bodyStrong, { color: theme.text }]}>Fix result</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={logging}
            onPress={() => {
              if (logging) return
              setLogging(true)
              void (async () => {
                try {
                  await logMeal(result, phase.meta, phase.photoUri, Date.now())
                  reset()
                  router.dismissAll()
                } catch {
                  setLogging(false)
                }
              })()
            }}
            style={[styles.primary, { flex: 1, backgroundColor: theme.text }, logging && { opacity: 0.6 }]}
          >
            <Text style={[type.bodyStrong, { color: theme.bg }]}>{logging ? 'Logging…' : 'Log it'}</Text>
          </Pressable>
        </View>
      </View>

      {fixOpen ? (
        <View style={[styles.fixOverlay, { backgroundColor: theme.bg, paddingTop: insets.top + space.xl }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Icon name="pencil" size={20} color={theme.text} />
            <Text style={[type.title, { color: theme.text }]}>Fix result</Text>
          </View>
          <TextInput
            autoFocus
            multiline
            placeholder="Describe what needs to be fixed"
            placeholderTextColor={theme.textFaint}
            value={fixText}
            onChangeText={setFixText}
            style={[styles.fixInput, { color: theme.text, borderColor: theme.border }]}
          />
          <View style={[styles.fixExample, { backgroundColor: theme.bgSunken }]}>
            <Text style={[type.caption, { color: theme.textMuted, lineHeight: 19 }]}>
              <Text style={{ fontWeight: '600' }}>Example:</Text> The wrap is missing the chicken and
              avocado. Only what you mention gets changed — your other edits stay put.
            </Text>
          </View>
          <View style={{ flex: 1 }} />
          <Pressable
            accessibilityRole="button"
            disabled={!fixText.trim()}
            onPress={() => {
              const note = fixText.trim()
              setFixOpen(false)
              setFixText('')
              if (note) void fixScan(note)
            }}
            style={[
              styles.primary,
              { backgroundColor: theme.text, marginBottom: Math.max(insets.bottom, space.lg) },
              !fixText.trim() && { opacity: 0.4 },
            ]}
          >
            <Text style={[type.bodyStrong, { color: theme.bg }]}>Update</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setFixOpen(false)}
            style={[tap, { alignSelf: 'center', marginBottom: Math.max(insets.bottom, space.lg) }]}
          >
            <Text style={[type.body, { color: theme.textMuted }]}>Cancel</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  )
}

function domainOf(url: string): string {
  const m = url.match(/^https?:\/\/(?:www\.)?([^/]+)/i)
  return m?.[1] ?? url
}

/**
 * The web-lookup card under a row the corpus missed.
 *
 * Three states: a quiet "checking" line, a generated multiple-choice question
 * where EVERY option already carries its published nutrition (tapping is a
 * free local swap), and an Other row that runs one more search with whatever
 * the user typed.
 */
function WebLookupCard({ rowId, state }: { rowId: string; state: WebLookupState }) {
  const theme = useTheme()
  const [otherOpen, setOtherOpen] = useState(false)
  const [otherText, setOtherText] = useState('')

  if (state.status === 'running') {
    return (
      <View style={[styles.lookupQuiet, { backgroundColor: theme.bgSunken }]}>
        <ActivityIndicator size="small" color={theme.textFaint} />
        <Text style={[type.caption, { color: theme.textMuted }]}>
          Checking the web for published nutrition…
        </Text>
      </View>
    )
  }
  if (state.status === 'failed') return null

  const result: WebLookupResult = state.result
  // A single auto-applied option needs no card — the row above already shows
  // its source.
  if (result.options.length <= 1 && !result.question) return null

  return (
    <View style={[styles.qCard, { borderColor: theme.uncertain, backgroundColor: theme.uncertainBg, marginTop: space.sm }]}>
      <Text style={[type.bodyStrong, { color: theme.text }]}>
        {result.question ?? 'Which one was it?'}
      </Text>
      {result.source_url ? (
        <Text style={[type.micro, { color: theme.textMuted, marginTop: 2 }]}>
          Menu data from {domainOf(result.source_url)}
        </Text>
      ) : null}

      <View style={{ marginTop: space.md, gap: space.sm }}>
        {result.options.map((opt) => (
          <Pressable
            key={opt.label}
            onPress={() => applyWebOption(rowId, opt, result.source_url)}
            style={[styles.optionRow, { borderColor: theme.uncertain, backgroundColor: theme.bg }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[type.body, { color: theme.text }]}>{opt.label}</Text>
              {opt.serving_desc ? (
                <Text style={[type.micro, { color: theme.textMuted, marginTop: 1 }]}>{opt.serving_desc}</Text>
              ) : null}
            </View>
            <Text style={[type.label, { color: theme.textMuted }]}>{Math.round(opt.calories_kcal)} kcal</Text>
          </Pressable>
        ))}

        {otherOpen ? (
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
            <TextInput
              autoFocus
              placeholder="Type what it was"
              placeholderTextColor={theme.textFaint}
              value={otherText}
              onChangeText={setOtherText}
              onSubmitEditing={() => {
                if (otherText.trim()) void lookupOther(rowId, otherText.trim())
                setOtherOpen(false)
              }}
              returnKeyType="search"
              style={[styles.otherInput, { color: theme.text, borderColor: theme.border, backgroundColor: theme.bg }]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Search"
              onPress={() => {
                if (otherText.trim()) void lookupOther(rowId, otherText.trim())
                setOtherOpen(false)
              }}
              style={tapIcon}
            >
              <Icon name="search" size={18} color={theme.text} />
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={() => setOtherOpen(true)} style={[styles.optionRow, { borderColor: theme.border, backgroundColor: theme.bg }]}>
            <Text style={[type.body, { color: theme.textMuted }]}>Other…</Text>
          </Pressable>
        )}
      </View>
    </View>
  )
}

function Macro({
  label,
  value,
  unit = 'g',
  color,
  icon,
}: {
  label: string
  value: number
  unit?: string
  color: string
  icon: IconName
}) {
  const theme = useTheme()
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 3 }}>
        <Text style={[type.heading, { color: theme.text }]}>{Math.round(value)}</Text>
        <Text style={[type.caption, { color: theme.textFaint }]}>{unit}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: 2 }}>
        <Icon name={icon} size={14} color={color} />
        <Text style={[type.caption, { color: theme.textMuted }]}>{label}</Text>
      </View>
    </View>
  )
}

/**
 * Two swipeable stat pages: macros, then fiber/sugar/sodium. No health score
 * (blind test round 2, Nov 15 2026, N5: "Health score, 5/10" was an
 * unexplained score and a health claim).
 */
type StatsTotals = Pick<DisplayTotals, 'protein_g' | 'carbs_g' | 'fat_g' | 'fiber_g' | 'sugar_g' | 'sodium_mg'>

function StatsPager({ totals }: { totals: StatsTotals }) {
  const theme = useTheme()
  const { width } = useWindowDimensions()
  const pageW = width - space.lg * 2
  const [page, setPage] = useState(0)

  return (
    <View style={{ marginTop: space.xl }}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / pageW))}
      >
        <View style={[styles.statsPage, { width: pageW }]}>
          <Macro label="Protein" value={totals.protein_g} color={theme.protein} icon="protein" />
          <Macro label="Carbs" value={totals.carbs_g} color={theme.carbs} icon="carbs" />
          <Macro label="Fat" value={totals.fat_g} color={theme.fat} icon="fat" />
        </View>

        <View style={{ width: pageW }}>
          <View style={styles.statsPage}>
            <Macro label="Fiber" value={totals.fiber_g} color={theme.carbs} icon="fiber" />
            <Macro label="Sugar" value={totals.sugar_g} color={theme.uncertain} icon="sugar" />
            <Macro label="Sodium" value={totals.sodium_mg} unit="mg" color={theme.fat} icon="sodium" />
          </View>

        </View>
      </ScrollView>

      <View style={styles.dots}>
        {[0, 1].map((i) => (
          <View
            key={i}
            style={[styles.dot, { backgroundColor: i === page ? theme.text : theme.border }]}
          />
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  statsPage: { flexDirection: 'row', gap: space.md },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space.md },
  dot: { width: 6, height: 6, borderRadius: 3 },
  secondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    minHeight: MIN_TAP_TARGET,
  },
  fixOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, padding: space.lg },
  fixInput: {
    marginTop: space.xl,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.md,
    minHeight: 88,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  fixExample: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg },
  qCard: { marginTop: space.lg, padding: space.lg, borderRadius: radius.lg, borderWidth: 1 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    minHeight: MIN_TAP_TARGET,
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  gramInput: {
    width: 64,
    textAlign: 'right',
    paddingVertical: space.sm,
    paddingHorizontal: space.sm,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: MIN_TAP_TARGET,
  },
  photo: { width: 160, height: 160, borderRadius: radius.lg },
  lookupQuiet: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.md,
    marginTop: space.sm,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    minHeight: MIN_TAP_TARGET,
  },
  otherInput: {
    flex: 1,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: MIN_TAP_TARGET,
  },
  remove: { width: MIN_TAP_TARGET, height: MIN_TAP_TARGET, alignItems: 'center', justifyContent: 'center' },
  actions: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: space.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  primary: {
    paddingVertical: space.md,
    borderRadius: radius.pill,
    alignItems: 'center',
    minHeight: MIN_TAP_TARGET,
    justifyContent: 'center',
  },
})
