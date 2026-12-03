import Svg, { Circle, Defs, LinearGradient, Path, Stop, Line as SvgLine } from 'react-native-svg'
import { StyleSheet, Text, View } from 'react-native'
import { useTheme } from '../../theme/ThemeProvider'
import { ESTIMATE_NOT_PROMISE } from '../../onboarding/goal-copy'
import { radius, space, type } from '../../theme/tokens'

/**
 * The onboarding chart, hand-rolled in react-native-svg.
 *
 * No chart library: a fixed shape with no axes, legends or interaction.
 *
 * Blind test round 1, Nov 14 2026 (B6): it is a projection of weight LOSS, so
 * the plan screen shows it only when the goal is to lose weight, with the
 * label "Estimate, not a promise" (EstimateLabel). The chart of this app
 * against "Without a plan" is removed: it was an ad. App Store 1.4.1 (Dec
 * 2026): the "How weight loss often goes" curve is removed too (no source).
 */

const W = 300
const H = 170

/** The label on every projection: a shape from arithmetic, not a forecast of this person. */
function EstimateLabel() {
  const theme = useTheme()
  return (
    <View style={[styles.pill, { alignSelf: 'flex-start', marginTop: space.xs, backgroundColor: theme.uncertainBg }]}>
      <Text style={[type.micro, { color: theme.uncertain }]}>{ESTIMATE_NOT_PROMISE}</Text>
    </View>
  )
}

/**
 * The plan screen's estimate to the goal weight. Only for a goal to lose
 * weight. A straight line: the plan's arithmetic is one fixed pace (3,500
 * kcal per lb, src/health-sources.ts), so no other shape has a source
 * (App Store 1.4.1, Dec 2026).
 */
export function ProgressChart({ targetLabel, dateLabel }: { targetLabel: string; dateLabel: string }) {
  const theme = useTheme()
  const pts = [{ x: 12, y: 30 }, { x: 270, y: 130 }]
  const d = `M ${pts[0]!.x} ${pts[0]!.y} L ${pts[1]!.x} ${pts[1]!.y}`
  const end = pts[1]!

  return (
    <View style={[styles.card, { backgroundColor: theme.bgSunken }]}>
      <Text style={[type.heading, { color: theme.text }]}>Estimated progress</Text>
      <EstimateLabel />

      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ marginTop: space.md }}>
        <Defs>
          <LinearGradient id="progFill" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={theme.text} stopOpacity="0.12" />
            <Stop offset="1" stopColor={theme.text} stopOpacity="0" />
          </LinearGradient>
        </Defs>

        <SvgLine x1="12" y1="45" x2="285" y2="45" stroke={theme.border} strokeDasharray="3 5" strokeWidth="1" />
        <SvgLine x1="12" y1="100" x2="285" y2="100" stroke={theme.border} strokeDasharray="3 5" strokeWidth="1" />

        <Path d={`${d} L 270 145 L 12 145 Z`} fill="url(#progFill)" />
        <Path d={d} stroke={theme.text} strokeWidth="3.5" fill="none" strokeLinecap="round" />

        <Circle cx={pts[0]!.x} cy={pts[0]!.y} r="6" fill={theme.bg} stroke={theme.text} strokeWidth="3" />
        <Circle cx={end.x} cy={end.y} r="7" fill={theme.bg} stroke={theme.text} strokeWidth="3" />
      </Svg>

      <View style={[styles.callout, { backgroundColor: theme.bgElevated, borderColor: theme.text }]}>
        <Text style={[type.caption, { color: theme.text, fontWeight: '700', textAlign: 'center' }]}>
          Target{'\n'}{targetLabel}
        </Text>
      </View>

      <View style={styles.axisRow}>
        <Text style={[type.caption, { color: theme.text, fontWeight: '700' }]}>Now</Text>
        <Text style={[type.caption, { color: theme.text, fontWeight: '700' }]}>About {dateLabel}</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { padding: space.lg, borderRadius: radius.xl },
  axisRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.sm },
  pill: { paddingHorizontal: space.md, paddingVertical: 4, borderRadius: radius.pill },
  callout: {
    alignSelf: 'flex-end',
    marginTop: -space.xxl,
    marginRight: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: 2,
  },
})
