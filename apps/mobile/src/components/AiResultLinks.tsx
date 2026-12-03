import { router } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { SupportSource } from '../support'
import { NOT_MEDICAL_ADVICE } from '../health-sources'
import { Icon } from './Icon'
import { useTheme } from '../theme/ThemeProvider'
import { space, tap, type } from '../theme/tokens'

/**
 * Under every AI result (App Store 1.2): "Report a wrong result" (publik's
 * support page with a reason, no photo and no meal data: app/report-result.tsx)
 * and "How estimates work" (app/how-estimates-work.tsx). App Store 1.4.1
 * (Dec 2026): also "Sources" (app/sources.tsx, this result's topics first)
 * and the line that the numbers are not medical advice.
 */
export function AiResultLinks({ source }: { source: SupportSource }) {
  const theme = useTheme()
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/report-result?source=${source}` as never)}
        style={tap}
      >
        <Text style={[type.label, { color: theme.protein }]}>Report a wrong result</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={() => router.push('/how-estimates-work' as never)} style={tap}>
        <Text style={[type.label, { color: theme.textMuted }]}>How estimates work</Text>
      </Pressable>
      <Pressable
        testID={`sources-link-${source}`}
        accessibilityRole="link"
        accessibilityLabel="Sources for these numbers"
        onPress={() => router.push(`/sources?for=${source === 'exercise' ? 'exercise' : 'result'}` as never)}
        style={[tap, { flexDirection: 'row', alignItems: 'center', gap: space.xs }]}
      >
        <Icon name="info" size={16} color={theme.protein} />
        <Text style={[type.label, { color: theme.protein }]}>Sources</Text>
      </Pressable>
      <Text style={[type.caption, { color: theme.textMuted, width: '100%' }]}>{NOT_MEDICAL_ADVICE}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space.md, marginTop: space.xl },
})
