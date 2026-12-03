import { router } from 'expo-router'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { NOT_MEDICAL_ADVICE, type SourceScreen } from '../health-sources'
import { useTheme } from '../theme/ThemeProvider'
import { space, tap, type } from '../theme/tokens'
import { Icon } from './Icon'

/**
 * The "Sources" link beside a health number (App Store 1.4.1, Dec 2026). One
 * tap opens app/sources.tsx with this screen's topics first; each citation
 * there has its link. With `note`, the line also says the numbers are
 * estimates, not medical advice (every screen that gives a target).
 */
export function SourcesLink({ screen, note = true }: { screen: SourceScreen; note?: boolean }) {
  const theme = useTheme()
  return (
    <View style={styles.row}>
      {note ? <Text style={[type.caption, { color: theme.textMuted }]}>{NOT_MEDICAL_ADVICE}</Text> : null}
      <Pressable
        testID={`sources-link-${screen}`}
        accessibilityRole="link"
        accessibilityLabel="Sources for these numbers"
        onPress={() => router.push(`/sources?for=${screen}` as never)}
        style={[tap, styles.link]}
      >
        <Icon name="info" size={16} color={theme.protein} />
        <Text style={[type.label, { color: theme.protein }]}>Sources</Text>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.sm },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
})
