import { router, useLocalSearchParams } from 'expo-router'
import * as WebBrowser from 'expo-web-browser'
import { useEffect, useState } from 'react'
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Icon } from '../src/components/Icon'
import { StatusBarScrim } from '../src/components/StatusBarScrim'
import {
  isCitedUrl,
  SOURCES,
  sourceScreenOf,
  topicsInOrder,
  type HealthTopic,
} from '../src/health-sources'
import { unitSystem } from '../src/data/repo'
import { APP_NAME } from '../src/inference/publik-copy'
import { getAnswers } from '../src/onboarding/store'
import { useTheme } from '../src/theme/ThemeProvider'
import { radius, space, tap, type } from '../src/theme/tokens'
import type { UnitSystem } from '../src/units'

/**
 * Sources (App Store 1.4.1, Dec 2026): every health number and health
 * statement in the app, what it is, and the published source it comes from,
 * with a link. Opened from the "Sources" link beside each health number
 * (`?for=<screen>` puts that screen's topics first) and from Profile →
 * Sources (all topics). The data is src/health-sources.ts.
 */
export default function SourcesScreen() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ for?: string }>()
  const screen = sourceScreenOf(params.for)
  const { first, rest } = topicsInOrder(screen)
  // The set-up opens this page before it writes the choice.
  const [units, setUnits] = useState<UnitSystem>(getAnswers().units)
  useEffect(() => {
    void unitSystem(getAnswers().units).then(setUnits)
  }, [])

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <ScrollView
        testID="sources-screen"
        style={{ backgroundColor: theme.bg }}
        contentContainerStyle={{ padding: space.lg, paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xxl }}
      >
        <View style={styles.head}>
          <Text style={[type.title, { color: theme.text, flex: 1 }]}>Sources</Text>
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={tap}>
            <Text style={[type.body, { color: theme.textMuted }]}>Done</Text>
          </Pressable>
        </View>
        <Text style={[type.body, { color: theme.textMuted, marginTop: space.sm, lineHeight: 23 }]}>
          The health numbers in {APP_NAME} come from these published sources. Tap a source to open it.
        </Text>

        {first.length > 0 ? (
          <>
            <Text style={[type.label, { color: theme.textMuted, marginTop: space.xl }]}>ON THE SCREEN YOU CAME FROM</Text>
            {first.map((t) => (
              <TopicCard key={t.id} topic={t} units={units} />
            ))}
            <Text style={[type.label, { color: theme.textMuted, marginTop: space.xl }]}>ALL OTHER SOURCES</Text>
          </>
        ) : null}
        {rest.map((t) => (
          <TopicCard key={t.id} topic={t} units={units} />
        ))}

        <View style={[styles.card, { backgroundColor: theme.uncertainBg }]}>
          <Text style={[type.bodyStrong, { color: theme.text }]}>Not medical advice</Text>
          <Text style={[type.caption, { color: theme.text, marginTop: space.xs, lineHeight: 19 }]}>
            {APP_NAME} is not a medical device. It does not diagnose, treat, cure or prevent any condition. Its
            numbers are estimates. Talk to a registered dietitian or a doctor before you make medical or diet
            decisions, and if you are pregnant or have a medical condition.
          </Text>
        </View>
      </ScrollView>
      <StatusBarScrim />
    </View>
  )
}

function TopicCard({ topic, units }: { topic: HealthTopic; units: UnitSystem }) {
  const theme = useTheme()
  return (
    <View testID={`sources-topic-${topic.id}`} style={[styles.card, { backgroundColor: theme.bgSunken }]}>
      <Text style={[type.heading, { color: theme.text }]}>{topic.title}</Text>
      <Text style={[type.body, { color: theme.textMuted, marginTop: space.xs, lineHeight: 22 }]}>{(units === 'metric' && topic.metric) || topic.statement}</Text>
      {topic.sources.map((id) => {
        const s = SOURCES[id]
        return (
          <Pressable
            key={id}
            testID={`source-${id}`}
            accessibilityRole="link"
            accessibilityHint="Opens the source in a browser"
            onPress={() => void openSource(s.url)}
            style={[styles.source, { borderTopColor: theme.border }]}
          >
            <View style={{ flex: 1 }}>
              <Text style={[type.caption, { color: theme.text, lineHeight: 19 }]}>{s.citation}</Text>
              <Text style={[type.caption, { color: theme.protein, marginTop: 2 }]} numberOfLines={2}>
                {s.url}
              </Text>
            </View>
            <Icon name="external" size={18} color={theme.protein} />
          </Pressable>
        )
      })}
    </View>
  )
}

/** A cited source opens in the in-app browser sheet; if that fails, in the browser. Only links from SOURCES. */
async function openSource(url: string): Promise<void> {
  if (!isCitedUrl(url)) return
  try {
    await WebBrowser.openBrowserAsync(url, { dismissButtonStyle: 'close', readerMode: false })
  } catch {
    await Linking.openURL(url).catch(() => undefined)
  }
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  card: { marginTop: space.md, padding: space.lg, borderRadius: radius.xl },
  source: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.md,
    paddingTop: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 44,
  },
})
