import Constants from 'expo-constants'
import { router, useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Alert, Linking } from 'react-native'
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { MAX_EATS_IN_CHARS, type ProviderId } from '@nutai/prompt'
import { HEALTHKIT_IN_BUILD } from '../../src/health/build'
import { availability, requestPermissions } from '../../src/health/healthkit'
import { exportAndShareBackup, finishRestore, importBackup, pickBackupFile } from '../../src/data/backup'
import { currentGoal, putUnitSystem, resetEverything, setting, unitSystem, type CurrentGoal } from '../../src/data/repo'
import { loadCredential, maskCredential } from '../../src/inference/credentials'
import { PUBLIK_GATE_MODE } from '../../src/build-flags'
import { putWhereYouEat, whereYouEat } from '../../src/eats-in'
import {
  countAppUse,
  deletePublikAccount,
  ensurePublikWallet,
  loadPublikInstall,
  loadPublikWallet,
  onPublikWallet,
  openPublikLink,
  publikConnected,
  publikSignedIn,
  refreshPublikWallet,
  requestPublikSignIn,
  setCountAppUse,
  signOutOfPublik,
} from '../../src/inference/publik'
import { planStatus, publikClaimState, type PlanStatus } from '../../src/inference/publik-core'
import { APP_NAME, appVersionLine, planStatusLine, PRIVACY_URL } from '../../src/inference/publik-copy'
import { PROVIDER_NAME } from '../../src/components/CredentialForm'
import { PlanUseBar } from '../../src/components/PublikDisclosure'
import { Segmented } from '../../src/components/onboarding/Controls'
import { StatusBarScrim } from '../../src/components/StatusBarScrim'
import { useKeyboardInset } from '../../src/components/useKeyboardInset'
import { supportUrl } from '../../src/support'
import { CANCEL_PLAN_NOTE, CANCEL_PLAN_URL, cancelPlanStep, NO_PLAN_BODY, NO_PLAN_TITLE } from '../../src/cancel-plan'
import { SourcesLink } from '../../src/components/SourcesLink'
import { Icon } from '../../src/components/Icon'
import { BugButton } from '../../src/publik-report'
import { UpdateCard, UpdateSwitch, useUpdates } from '../../src/publik-update'
import { useTheme } from '../../src/theme/ThemeProvider'
import { MIN_TAP_TARGET, radius, space, tap, type } from '../../src/theme/tokens'
import type { UnitSystem } from '../../src/units'

/**
 * Profile.
 *
 * A plain settings list, without anything that only exists to extract money
 * or attention:
 *
 *   NO "Refer a friend and earn $10" — a referral bounty is a growth mechanic,
 *   and there is no money here to pay it with.
 *   NO "Upgrade to Family Plan", no Premium crown. There is no paid tier.
 *   publik account: Sign in with publik (optional builds), Sign out, Delete
 *     account (the publik account is deleted on publikhq.com, in the in-app
 *     browser; the food log on this phone is kept or deleted, as the person
 *     says) and Count app use. The food log itself has no account: it is only
 *     on this phone, and "Start over" deletes it.
 *   NO Follow Us. A settings screen is not a marketing surface.
 *   Apple Health: only when HealthKit is in the build (src/health/build.ts).
 *   Help and support: publik's in-app support page, in the in-app sheet.
 *   Privacy policy: publik's in-app privacy page, in the in-app sheet.
 *   AI provider: with publik, the TRUE plan state under the row (a plan, a
 *     prepaid balance, or none) and its use as a percent with a bar, never
 *     money (blind test round 1, Nov 14 2026, B3/B5). "Linked" is read
 *     once, the same way as the AI provider screen (publikClaimState), so
 *     the two screens cannot disagree after a reinstall (B11).
 */
export default function Profile() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()

  const [goal, setGoal] = useState<CurrentGoal | null>(null)
  const [healthAvail, setHealthAvail] = useState<'available' | 'not-ios' | 'unavailable' | 'checking'>('checking')
  const [healthBusy, setHealthBusy] = useState(false)
  const [diet, setDiet] = useState('')
  const [units, setUnits] = useState<UnitSystem | null>(null)
  const [place, setPlace] = useState('')
  const [providerLabel, setProviderLabel] = useState('—')
  // The publik plan under the AI provider row; null: not publik, or not linked.
  const [plan, setPlan] = useState<{ line: string; status: PlanStatus | null } | null>(null)
  const [dataBusy, setDataBusy] = useState(false)
  const [signedIn, setSignedIn] = useState(false)
  const [countUse, setCountUse] = useState(true)
  const [accountBusy, setAccountBusy] = useState(false)
  const [round, setRound] = useState(0)
  const updates = useUpdates()
  // The keys of the phone cover the lower half of the page, where "Where you eat" stands.
  const keyboard = useKeyboardInset()
  const scroll = useRef<ScrollView>(null)
  const aiSectionY = useRef(0)

  useFocusEffect(
    useCallback(() => {
      let alive = true
      void (async () => {
        const [g, avail, d, p, u, eats] = await Promise.all([
          currentGoal(),
          HEALTHKIT_IN_BUILD ? availability() : Promise.resolve('unavailable' as const),
          setting('diet.style', 'balanced'),
          setting('provider'),
          unitSystem(),
          whereYouEat(),
        ])
        if (!alive) return
        setGoal(g)
        setDiet(d)
        setUnits(u)
        setPlace(eats)
        const [inNow, counting] = await Promise.all([
          publikSignedIn().catch(() => false),
          countAppUse().catch(() => true),
        ])
        if (!alive) return
        setSignedIn(inNow)
        setCountUse(counting)
        setHealthAvail(avail === 'available' ? 'available' : avail === 'not-ios' ? 'not-ios' : 'unavailable')
        setPlan(null)
        if (!p || p === 'none') {
          setProviderLabel('Not connected')
        } else if (p === 'publik') {
          const [connected, install, stored] = await Promise.all([
            publikConnected().catch(() => false),
            loadPublikInstall(),
            loadPublikWallet(),
          ])
          if (!alive) return
          // After a reinstall the sign-in survives (Keychain) but the stored
          // plan does not: keep the sign-in and read the plan again.
          const wallet = stored ?? (connected ? await ensurePublikWallet().catch(() => null) : null)
          if (!alive) return
          const linked = connected && publikClaimState(install, wallet) === 'claimed'
          setProviderLabel(!connected ? 'publik API · disconnected' : linked ? 'publik API' : 'publik API · not linked')
          if (linked) {
            // A percent of the plan, never money (founder rule, Nov 14 2026).
            const status = wallet ? planStatus(wallet) : null
            setPlan({
              line: status ? planStatusLine(status) : 'Your plan shows when this phone is online.',
              status,
            })
            // Then the plan as publik has it now (blind test round 2, N2).
            const fresh = await refreshPublikWallet().catch(() => null)
            if (alive && fresh && fresh.claimState === 'claimed') {
              const now = planStatus(fresh)
              setPlan({ line: planStatusLine(now), status: now })
            }
          }
        } else {
          const cred = await loadCredential(p as ProviderId)
          if (!alive) return
          setProviderLabel(
            cred
              ? `${PROVIDER_NAME[p as ProviderId]} · ${maskCredential(cred.value)}`
              : `${PROVIDER_NAME[p as ProviderId]} · key missing`,
          )
        }
      })()
      return () => {
        alive = false
      }
    }, [round]),
  )

  // A wallet read after an AI call updates the plan line at once.
  useEffect(
    () =>
      onPublikWallet((w) => {
        if (w.claimState !== 'claimed') return
        const now = planStatus(w)
        setPlan((prev) => (prev ? { line: planStatusLine(now), status: now } : prev))
      }),
    [],
  )

  const optional = PUBLIK_GATE_MODE === 'optional'

  function signOut() {
    Alert.alert(
      'Sign out of publik?',
      optional
        ? 'This phone forgets its publik key. Your food log stays on this phone.'
        : `This phone forgets its publik key. Sign in again to use ${APP_NAME}. Your food log stays on this phone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out',
          style: 'destructive',
          onPress: () => {
            setAccountBusy(true)
            void signOutOfPublik()
              .catch(() => undefined)
              .finally(() => {
                setAccountBusy(false)
                setRound((n) => n + 1)
              })
          },
        },
      ],
    )
  }

  function deleteAccount() {
    if (accountBusy) return
    Alert.alert(
      'Delete your publik account?',
      `Your publik account is one account for all publik apps, not only ${APP_NAME}. You delete it on publikhq.com, on the page that opens next. First, this phone signs out of publik.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue', style: 'destructive', onPress: askFoodLog },
      ],
    )
  }

  function askFoodLog() {
    Alert.alert(
      'Also delete your food log?',
      'Your meals, weights, goals and saved API keys are only on this phone. publik does not have them. You can keep them or delete them.',
      [
        { text: 'Keep food log', onPress: () => void finishDelete(false) },
        { text: 'Delete food log', style: 'destructive', onPress: () => void finishDelete(true) },
      ],
    )
  }

  async function finishDelete(wipe: boolean) {
    setAccountBusy(true)
    try {
      // The food log first: the publik sign-in can show again when the
      // account page closes (deletePublikAccount), and nothing may delete a
      // key that a new sign-in made.
      if (wipe) await resetEverything().catch(() => undefined)
      await deletePublikAccount().catch(() => undefined)
    } finally {
      setAccountBusy(false)
    }
    if (wipe && optional) router.replace('/onboarding')
    else setRound((n) => n + 1)
  }

  /**
   * "Cancel plan": Stripe's cancel screen for the publik plan, in the in-app
   * sheet (2 taps in all), only when the wallet says there is a plan
   * (src/cancel-plan.ts).
   */
  function cancelPlan() {
    if (accountBusy) return
    void (async () => {
      const fresh = await refreshPublikWallet().catch(() => null)
      const wallet = fresh ?? (await loadPublikWallet().catch(() => null))
      if (cancelPlanStep(wallet) === 'no-plan') {
        Alert.alert(NO_PLAN_TITLE, NO_PLAN_BODY)
        return
      }
      await openPublikLink(CANCEL_PLAN_URL)
      setRound((n) => n + 1)
    })()
  }

  function changeCountUse(on: boolean) {
    setCountUse(on)
    void setCountAppUse(on).catch(() => setCountUse(!on))
  }

  function connectHealth() {
    if (healthBusy) return
    setHealthBusy(true)
    void (async () => {
      const res = await requestPermissions()
      setHealthBusy(false)
      // iOS never reports whether READ access was granted — claiming success
      // here would be a lie. Say what actually happened and point at Settings.
      if (res.prompted) {
        Alert.alert('Done', 'If you allowed access, steps and workouts will appear as they sync.')
      } else {
        Alert.alert(
          'Health did not respond',
          'Manage access under Settings → Privacy & Security → Health, or from the button below.',
        )
      }
    })()
  }

  function exportData() {
    if (dataBusy) return
    setDataBusy(true)
    void (async () => {
      try {
        const res = await exportAndShareBackup()
        if (!res.shared) Alert.alert('Exported', `Saved to ${res.name}. Sharing is unavailable on this device.`)
      } catch {
        Alert.alert('Export failed', 'Could not write the backup file. Try again.')
      } finally {
        setDataBusy(false)
      }
    })()
  }

  function importData() {
    if (dataBusy) return
    void (async () => {
      const picked = await pickBackupFile()
      if (!picked.ok) {
        if (picked.reason !== 'cancelled') {
          Alert.alert('Not a backup', `That doesn't look like a ${APP_NAME} backup file.`)
        }
        return
      }
      Alert.alert(
        'Restore this backup?',
        'This replaces ALL data currently on this device and cannot be undone.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Restore',
            style: 'destructive',
            onPress: () => {
              setDataBusy(true)
              void (async () => {
                try {
                  const outcome = await importBackup(picked.payload)
                  if (!outcome.ok) {
                    Alert.alert('Cannot restore', `This backup is from a newer version of ${APP_NAME} — update the app first.`)
                    return
                  }
                  await finishRestore()
                  router.replace('/(tabs)' as never)
                } catch (e) {
                  // A restore that fails must SAY SO — the transaction rolled
                  // back, nothing was lost, and silence here cost us a real
                  // debugging session once already.
                  Alert.alert('Restore failed', `Nothing was changed. ${String((e as Error)?.message ?? e)}`)
                } finally {
                  setDataBusy(false)
                }
              })()
            },
          },
        ],
      )
    })()
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView
        ref={scroll}
        style={{ backgroundColor: theme.bg }}
        contentContainerStyle={{ padding: space.lg, paddingTop: insets.top + space.lg, paddingBottom: 150 + keyboard }}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.titleRow}>
          <Text style={[type.title, { color: theme.text }]}>Profile</Text>
          <BugButton />
        </View>

        <View style={[styles.hero, { backgroundColor: theme.bgSunken }]}>
          <Text style={[type.bodyStrong, { color: theme.text }]}>Your food log stays on this phone</Text>
          <Text style={[type.caption, { color: theme.textMuted, marginTop: space.xs, lineHeight: 19 }]}>
            Meals, weights and goals are stored only on this device, and we keep no copy. A meal photo
            or a meal description goes to the AI provider you choose, with the place where you eat, so
            that it can estimate the food.
          </Text>
        </View>

        <Section title="Goals & tracking">
          {/* App Store 1.4.1 (Dec 2026): every health source, with its link. */}
          <Row label="Sources" value="Health info" onPress={() => router.push('/sources' as never)} testID="profile-sources" />
          <Row
            label="Daily target"
            value={goal ? `${Math.round(goal.targetKcal)} kcal` : '—'}
            onPress={() => router.push('/edit-goals' as never)}
          />
          <Row
            label="Protein / Carbs / Fat"
            value={goal ? `${Math.round(goal.protein_g)} / ${Math.round(goal.carbs_g)} / ${Math.round(goal.fat_g)} g` : '—'}
            onPress={() => router.push('/edit-goals' as never)}
          />
          {units ? (
            <View style={[styles.row, { borderBottomColor: theme.border, paddingVertical: space.sm }]}>
              <Text style={[type.body, { color: theme.text, flex: 1 }]}>Units</Text>
              <Segmented
                options={[
                  { value: 'imperial', label: 'lbs, ft' },
                  { value: 'metric', label: 'kg, cm' },
                ]}
                value={units}
                onChange={(u) => {
                  setUnits(u)
                  void putUnitSystem(u)
                }}
              />
            </View>
          ) : null}
          <Row label="Log weight" value="" onPress={() => router.push('/log-weight' as never)} />
          <Row label="Diet style" value={diet} />
          <Row
            label="Adaptive target"
            value={goal ? (goal.adaptive ? 'On' : 'Off — set by hand') : '—'}
          />
        </Section>

        <View onLayout={(e) => { aiSectionY.current = e.nativeEvent.layout.y }}>
        <Section title="AI provider">
          <Row label="Provider & key" value={providerLabel} onPress={() => router.push('/provider-settings' as never)} />
          {plan ? (
            <View style={{ padding: space.lg, paddingTop: space.md }}>
              <Text style={[type.bodyStrong, { color: theme.text }]}>{plan.line}</Text>
              <PlanUseBar status={plan.status} />
            </View>
          ) : null}
          <View style={[styles.row, { borderBottomColor: theme.border, paddingVertical: space.sm }]}>
            <Text style={[type.body, { color: theme.text }]}>Where you eat</Text>
            <TextInput
              accessibilityLabel="Where you eat"
              placeholder="Country or city"
              placeholderTextColor={theme.textFaint}
              maxLength={MAX_EATS_IN_CHARS}
              returnKeyType="done"
              value={place}
              onFocus={() => scroll.current?.scrollTo({ y: aiSectionY.current })}
              onChangeText={(t) => {
                setPlace(t)
                void putWhereYouEat(t)
              }}
              style={[type.body, styles.place, { color: theme.text }]}
            />
          </View>
          <Text style={[type.caption, { color: theme.textFaint, padding: space.lg, paddingTop: space.sm, lineHeight: 18 }]}>
            The AI thinks of the food there first. It gets this line with each photo and meal
            description. Empty the line to send nothing.
          </Text>
        </Section>
        </View>

        <Section title="publik account">
          {optional && !signedIn ? (
            <Row label="Sign in with publik" value="" onPress={() => router.push('/publik-sign-in' as never)} />
          ) : null}
          {!optional || signedIn ? (
            <Row label={accountBusy ? 'Working…' : 'Sign out'} value="" onPress={accountBusy ? undefined : signOut} />
          ) : null}
          {!optional || signedIn ? (
            <>
              <Row label="Cancel plan" value="" onPress={accountBusy ? undefined : cancelPlan} testID="profile-cancel-plan" />
              <Text style={[type.caption, { color: theme.textFaint, paddingHorizontal: space.lg, paddingTop: space.sm, lineHeight: 18 }]}>
                {CANCEL_PLAN_NOTE}
              </Text>
            </>
          ) : null}
          <Row label="Delete account" value="" onPress={accountBusy ? undefined : deleteAccount} />
          <View style={[styles.row, { borderBottomColor: theme.border }]}>
            <Text style={[type.body, { color: theme.text, flex: 1 }]}>Count app use</Text>
            <Switch accessibilityLabel="Count app use" value={countUse} onValueChange={changeCountUse} />
          </View>
          <Text style={[type.caption, { color: theme.textFaint, padding: space.lg, paddingTop: space.xs, lineHeight: 18 }]}>
            When this is on, publik counts when {APP_NAME} opens and how long it stays open. The count
            has no food data and no photos.{optional ? ' Nothing is counted before you sign in.' : ''}
          </Text>
        </Section>

        {HEALTHKIT_IN_BUILD ? (
          <Section title="Apple Health">
            {healthAvail === 'available' ? (
              <>
                <Row
                  label={healthBusy ? 'Connecting…' : 'Connect / Reconnect'}
                  value=""
                  onPress={connectHealth}
                />
                <Pressable
                  accessibilityRole="link"
                  onPress={() => void Linking.openSettings()}
                  style={[tap, { paddingHorizontal: space.lg, paddingBottom: space.sm }]}
                >
                  <Text style={[type.caption, { color: theme.textMuted }]}>
                    Already answered the prompt? <Text style={{ color: theme.protein }}>Manage access in Settings</Text>
                  </Text>
                </Pressable>
              </>
            ) : (
              <Row label="Apple Health" value={healthAvail === 'not-ios' ? 'iOS only' : 'Unavailable on this device'} />
            )}
          </Section>
        ) : null}

        <Section title="Your data">
          <Row label={dataBusy ? 'Working…' : 'Export data'} value="" onPress={exportData} />
          <Row label="Import data" value="" onPress={importData} />
          <Text style={[type.caption, { color: theme.textFaint, padding: space.lg, paddingTop: space.xs, lineHeight: 18 }]}>
            One JSON file with everything: meals, weights, goals, settings. Your API key never
            travels in it — re-enter that once after restoring on a new phone.
          </Text>
        </Section>

        <Section title="How your numbers work">
          {goal ? (
            <View style={{ padding: space.lg, gap: space.sm }}>
              {/* Plain words, not "BMR" and "TDEE" (blind test round 2, N7). */}
              <Line label="Calories your body uses at rest" value={`${Math.round(goal.bmr)} kcal`} />
              <Line label="Calories you use in a normal day" value={`${Math.round(goal.tdee)} kcal`} />
              <Line label="Your target" value={`${Math.round(goal.targetKcal)} kcal`} />
              {goal.floorApplied ? (
                <Text style={[type.caption, { color: theme.uncertain, marginTop: space.xs }]}>
                  Raised to the lowest target {APP_NAME} sets. Your inputs alone gave {Math.round(goal.targetRawKcal)} kcal.
                </Text>
              ) : null}
              <SourcesLink screen="profile" />
            </View>
          ) : null}
        </Section>

        <Section title="Start over">
          <Row
            label="Redo onboarding"
            value=""
            onPress={() => {
              Alert.alert(
                'Erase everything and start over?',
                'Deletes your profile, goals, weight history, logged meals and saved API keys from this device, and signs this phone out of publik. You cannot undo it. We keep no copy of your food log, so export it first if you want to keep it.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Erase and restart',
                    style: 'destructive',
                    onPress: () => {
                      // Required mode: the key is gone, so Sign in with publik
                      // shows again; after it, the onboarding gate opens
                      // onboarding. Optional mode has no wall: onboarding now.
                      void resetEverything()
                        .catch(() => undefined)
                        .then(() => {
                          requestPublikSignIn()
                          if (optional) router.replace('/onboarding')
                        })
                    },
                  },
                ],
              )
            }}
          />
        </Section>

        {updates.offered ? (
          <Section title="Updates">
            <Row label="Check for updates" value="" onPress={updates.check} />
            <Text accessibilityLiveRegion="polite" style={[type.caption, { color: theme.textMuted, padding: space.lg, paddingBottom: 0 }]}>
              {updates.line}
            </Text>
            <UpdateCard always style={{ marginHorizontal: space.lg, backgroundColor: theme.bgElevated }} />
            <UpdateSwitch style={styles.row} />
          </Section>
        ) : null}

        <Section title="Help">
          <Row label="Help and support" value="" onPress={() => void openPublikLink(supportUrl({ source: 'profile' }))} />
          <Row label="How estimates work" value="" onPress={() => router.push('/how-estimates-work' as never)} />
          <Row label="Sources" value="" onPress={() => router.push('/sources' as never)} />
        </Section>

        <Section title="About">
          <Row label="Privacy policy" value="" onPress={() => void openPublikLink(PRIVACY_URL)} />
          <Row label="License" value="AGPL-3.0" />
          <Row label="Nutrition data" value="USDA, CC0" />
          {/* The version and build of this app (blind test round 2, N12). */}
          <Text testID="profile-version" style={[type.caption, { color: theme.textMuted, padding: space.lg }]}>
            {appVersionLine(
              Constants.expoConfig?.version,
              Platform.OS === 'ios' ? Constants.expoConfig?.ios?.buildNumber : Constants.expoConfig?.android?.versionCode,
            )}
          </Text>
        </Section>

        <Text style={[type.caption, { color: theme.textFaint, marginTop: space.xl, lineHeight: 19 }]}>
          {APP_NAME}'s estimates are AI-generated approximations and may not be accurate. It is not a
          medical device and does not diagnose, treat, cure or prevent any condition. Consult a
          registered dietitian or healthcare provider before making medical decisions.
        </Text>
      </ScrollView>
      <StatusBarScrim />
    </View>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const theme = useTheme()
  return (
    <View style={{ marginTop: space.xl }}>
      <Text style={[type.label, { color: theme.textMuted, marginBottom: space.sm }]}>{title}</Text>
      <View style={[styles.group, { backgroundColor: theme.bgSunken }]}>{children}</View>
    </View>
  )
}

function Row({ label, value, onPress, testID }: { label: string; value: string; onPress?: () => void; testID?: string }) {
  const theme = useTheme()
  const body = (
    <View style={[styles.row, { borderBottomColor: theme.border }]}>
      <Text style={[type.body, { color: theme.text, flex: 1 }]}>{label}</Text>
      {value ? <Text style={[type.body, { color: theme.textMuted }]}>{value}</Text> : null}
      {onPress ? (
        <View style={{ marginLeft: space.sm }}>
          <Icon name="chevron" size={16} color={theme.textFaint} />
        </View>
      ) : null}
    </View>
  )
  return onPress ? (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress}>
      {body}
    </Pressable>
  ) : (
    body
  )
}

function Line({ label, value }: { label: string; value: string }) {
  const theme = useTheme()
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={[type.caption, { color: theme.textMuted }]}>{label}</Text>
      <Text style={[type.caption, { color: theme.text, fontWeight: '600' }]}>{value}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  hero: { marginTop: space.lg, padding: space.lg, borderRadius: radius.xl },
  group: { borderRadius: radius.xl, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 56,
  },
  place: { flex: 1, marginLeft: space.lg, textAlign: 'right', minHeight: MIN_TAP_TARGET },
})
