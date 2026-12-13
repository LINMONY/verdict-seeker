import * as Haptics from 'expo-haptics'
import { useMemo, useRef, useState } from 'react'
import { type GestureResponderEvent, type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg'
import type { OhlcvCandle } from '@/lib/verdict-api'
import { formatSignedPct, formatUsdPrice } from '@/lib/verdict-api'
import { VERDICT_COLORS, VERDICT_FONTS } from '@/theme/tokens'

interface ChartGeometry {
  pts: { x: number; y: number; candle: OhlcvCandle }[]
  linePath: string
  areaPath: string
  minVal: number
  maxVal: number
  periodChangePct: number
}

export function PriceSparkline({
  candles,
  fallbackPositive,
  height = 152,
}: {
  candles: OhlcvCandle[]
  fallbackPositive: boolean
  height?: number
}) {
  const [width, setWidth] = useState(320)
  const [scrubIndex, setScrubIndex] = useState<number | null>(null)
  const lastHapticIdx = useRef<number | null>(null)

  const geometry = useMemo<ChartGeometry | null>(() => {
    if (!candles || candles.length < 2 || width <= 20) return null
    const padX = 6
    const padY = 14
    const usableW = width - padX * 2
    const usableH = height - padY * 2

    const closes = candles.map((c) => c.close)
    const minVal = Math.min(...closes)
    const maxVal = Math.max(...closes)
    const range = maxVal - minVal || maxVal * 0.01 || 1

    const pts = candles.map((c, idx) => {
      const x = padX + (idx / (candles.length - 1)) * usableW
      const y = padY + (1 - (c.close - minVal) / range) * usableH
      return { x, y, candle: c }
    })

    const linePath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ')
    const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(height - 2).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(height - 2).toFixed(1)} Z`
    const firstClose = closes[0]
    const lastClose = closes[closes.length - 1]
    const periodChangePct = firstClose > 0 ? ((lastClose - firstClose) / firstClose) * 100 : 0

    return { pts, linePath, areaPath, minVal, maxVal, periodChangePct }
  }, [candles, height, width])

  const updateScrub = (evt: GestureResponderEvent) => {
    if (!geometry || geometry.pts.length < 2 || width <= 0) return
    const ratio = Math.max(0, Math.min(1, evt.nativeEvent.locationX / width))
    const idx = Math.round(ratio * (geometry.pts.length - 1))
    setScrubIndex(idx)
    if (lastHapticIdx.current !== idx) {
      lastHapticIdx.current = idx
      void Haptics.selectionAsync().catch(() => undefined)
    }
  }

  const clearScrub = () => {
    lastHapticIdx.current = null
    setScrubIndex(null)
  }

  const handleLayout = (e: LayoutChangeEvent) => {
    const nextW = Math.round(e.nativeEvent.layout.width)
    if (nextW > 0 && nextW !== width) setWidth(nextW)
  }

  if (!geometry) {
    return (
      <View style={[styles.emptyBox, { height }]}>
        <Text style={styles.emptyText}>No OHLCV pool candles returned for this timeframe.</Text>
      </View>
    )
  }

  const isPositive =
    geometry.periodChangePct === 0 ? fallbackPositive : geometry.periodChangePct > 0
  const strokeColor = isPositive ? VERDICT_COLORS.safe : VERDICT_COLORS.danger
  const clampedIdx =
    scrubIndex !== null ? Math.min(scrubIndex, geometry.pts.length - 1) : null
  const activePoint = clampedIdx !== null ? geometry.pts[clampedIdx] : null
  const firstClose = geometry.pts[0]?.candle.close ?? 0
  const scrubDeltaPct =
    activePoint && firstClose > 0
      ? ((activePoint.candle.close - firstClose) / firstClose) * 100
      : geometry.periodChangePct
  const activeTime = activePoint
    ? new Date(activePoint.candle.ts * 1000).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null

  return (
    <View>
      <View style={styles.scrubHeader}>
        {activePoint ? (
          <View style={styles.scrubRow}>
            <View style={styles.scrubLeft}>
              <Text style={styles.scrubPrice}>{formatUsdPrice(activePoint.candle.close)}</Text>
              <Text
                style={[
                  styles.periodDelta,
                  { color: scrubDeltaPct >= 0 ? VERDICT_COLORS.safe : VERDICT_COLORS.danger },
                ]}
              >
                {formatSignedPct(scrubDeltaPct)}
              </Text>
            </View>
            <Text style={styles.scrubTime}>{activeTime}</Text>
          </View>
        ) : (
          <View style={styles.scrubRow}>
            <Text style={styles.rangeLabel}>
              L {formatUsdPrice(geometry.minVal)} · H {formatUsdPrice(geometry.maxVal)}
            </Text>
            <Text style={[styles.periodDelta, { color: strokeColor }]}>
              {formatSignedPct(geometry.periodChangePct)}
            </Text>
          </View>
        )}
      </View>
      <View
        onLayout={handleLayout}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={updateScrub}
        onResponderMove={updateScrub}
        onResponderRelease={clearScrub}
        onResponderTerminate={clearScrub}
        onResponderTerminationRequest={() => false}
        onStartShouldSetResponder={() => true}
        style={{ height }}
      >
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id="chartFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={strokeColor} stopOpacity="0.22" />
              <Stop offset="100%" stopColor={strokeColor} stopOpacity="0.0" />
            </LinearGradient>
          </Defs>
          <Path d={geometry.areaPath} fill="url(#chartFill)" />
          <Path d={geometry.linePath} fill="none" stroke={strokeColor} strokeWidth={2.2} />
          {activePoint ? (
            <>
              <Line
                x1={activePoint.x}
                x2={activePoint.x}
                y1={6}
                y2={height - 6}
                stroke={VERDICT_COLORS.borderStrong}
                strokeDasharray="3,3"
                strokeWidth={1.2}
              />
              <Circle
                cx={activePoint.x}
                cy={activePoint.y}
                r={5}
                fill={strokeColor}
                stroke={VERDICT_COLORS.bgCanvas}
                strokeWidth={2}
              />
            </>
          ) : null}
        </Svg>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: VERDICT_COLORS.bgInput,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    paddingHorizontal: 16,
  },
  emptyText: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 13,
    color: VERDICT_COLORS.textMuted,
    textAlign: 'center',
  },
  scrubHeader: {
    minHeight: 24,
    marginBottom: 4,
    justifyContent: 'center',
  },
  scrubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  scrubLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scrubPrice: {
    fontFamily: VERDICT_FONTS.monoSemi,
    fontSize: 13,
    color: VERDICT_COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  periodDelta: {
    fontFamily: VERDICT_FONTS.monoMedium,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  scrubTime: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 12,
    color: VERDICT_COLORS.textSecondary,
  },
  rangeLabel: {
    fontFamily: VERDICT_FONTS.mono,
    fontSize: 11,
    color: VERDICT_COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
})
