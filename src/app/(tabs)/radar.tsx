import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useFocusEffect, useRouter } from 'expo-router'
import { Bell, BellRing, Check, RefreshCw, Trash2 } from 'lucide-react-native'
import { useCallback, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AttributionFooter } from '@/components/AttributionFooter'
import { TokenAvatar } from '@/components/TokenAvatar'
import {
  evaluateAlertRulesNow,
  fireLocalAlertNotification,
  formatAlertCondition,
  loadAlerts,
  type PocketAlertRule,
  saveAlerts,
  useProxyUrl,
} from '@/lib/alerts-store'
import {
  formatCompactUsd,
  formatSignedPct,
  formatUsdPrice,
  verdictApi,
} from '@/lib/verdict-api'
import { VERDICT_COLORS, VERDICT_FONTS } from '@/theme/tokens'

type FeedTab = 'trending' | 'rwa' | 'ecosystem'

export default function RadarScreen() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const proxyUrl = useProxyUrl()

  const [alerts, setAlerts] = useState<PocketAlertRule[]>([])
  const [feedTab, setFeedTab] = useState<FeedTab>('trending')
  const [checkingAlerts, setCheckingAlerts] = useState(false)
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const feedQuery = useQuery({
    queryKey: ['market-feed', proxyUrl, feedTab],
    queryFn: () => verdictApi.getMarketFeed(proxyUrl, feedTab),
    staleTime: 30_000,
  })
  const rows = feedQuery.data?.rows ?? []

  useFocusEffect(
    useCallback(() => {
      setAlerts(loadAlerts())
    }, []),
  )

  const toggleAlert = (id: string, val: boolean) => {
    void Haptics.selectionAsync().catch(() => undefined)
    const next = alerts.map((a) => (a.id === id ? { ...a, enabled: val } : a))
    setAlerts(next)
    saveAlerts(next)
  }

  const removeAlert = (id: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
    const next = alerts.filter((a) => a.id !== id)
    setAlerts(next)
    saveAlerts(next)
  }

  const handleCheckAlertsNow = async () => {
    setCheckingAlerts(true)
    setAlertFeedback(null)
    try {
      const res = await evaluateAlertRulesNow(proxyUrl)
      setAlerts(res.updatedRules)
      if (res.triggeredCount > 0) {
        const noun = res.triggeredCount === 1 ? 'notification' : 'notifications'
        setAlertFeedback(`Triggered ${res.triggeredCount} Android ${noun}.`)
      } else {
        const noun = res.checkedCount === 1 ? 'rule' : 'rules'
        setAlertFeedback(`Checked ${res.checkedCount} active ${noun} against live CoinGecko pools.`)
      }
    } catch (err) {
      setAlertFeedback(err instanceof Error ? err.message : 'Failed to evaluate rules.')
    } finally {
      setCheckingAlerts(false)
    }
  }

  const handleTestNotification = async () => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
    try {
      await fireLocalAlertNotification({
        title: 'Verdict Alert: SOL',
        body: 'Threshold monitor active on Android. Tap notification to open preflight dossier.',
        mint: 'So11111111111111111111111111111111111111112',
      })
      setAlertFeedback('Sent test notification to your Android status bar.')
    } catch (err) {
      setAlertFeedback(err instanceof Error ? err.message : 'Notification blocked.')
    }
  }

  const onRefresh = async () => {
    setRefreshing(true)
    setAlerts(loadAlerts())
    await feedQuery.refetch()
    setRefreshing(false)
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            colors={[VERDICT_COLORS.accent]}
            onRefresh={() => void onRefresh()}
            refreshing={refreshing}
            tintColor={VERDICT_COLORS.accent}
          />
        }
      >
        <View style={styles.header}>
          <Text style={styles.title}>Threshold Radar</Text>
          <Text style={styles.subtitle}>
            Local Android alerts across 51M+ CoinGecko tokens plus live Solana liquidity movers.
          </Text>
        </View>

        {/* Pocket Alert Rules */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.titleCountRow}>
              <Text style={styles.sectionTitle}>Pocket Alert Rules</Text>
              <View style={styles.countPill}>
                <Text style={styles.countPillText}>{alerts.length}</Text>
              </View>
            </View>
            <View style={styles.actionCluster}>
              <Pressable
                onPress={() => void handleTestNotification()}
                style={({ pressed }) => [styles.smallBtn, pressed && { opacity: 0.7 }]}
              >
                <Bell color={VERDICT_COLORS.accentText} size={15} />
                <Text style={styles.smallBtnText}>Test Push</Text>
              </Pressable>
              <Pressable
                disabled={checkingAlerts}
                onPress={() => void handleCheckAlertsNow()}
                style={({ pressed }) => [styles.smallBtn, pressed && { opacity: 0.7 }]}
              >
                {checkingAlerts ? (
                  <ActivityIndicator color={VERDICT_COLORS.textPrimary} size="small" />
                ) : (
                  <>
                    <RefreshCw color={VERDICT_COLORS.textPrimary} size={14} />
                    <Text style={[styles.smallBtnText, { color: VERDICT_COLORS.textPrimary }]}>
                      Evaluate
                    </Text>
                  </>
                )}
              </Pressable>
            </View>
          </View>

          {alertFeedback ? (
            <View style={styles.feedbackBar}>
              <Check color={VERDICT_COLORS.safe} size={15} />
              <Text style={styles.feedbackText}>{alertFeedback}</Text>
            </View>
          ) : null}

          {alerts.length === 0 ? (
            <View style={styles.emptyCard}>
              <BellRing color={VERDICT_COLORS.textMuted} size={22} />
              <Text style={styles.emptyText}>
                Open any token dossier and tap Set Alert to trigger Android notifications when price or pool liquidity crosses your line.
              </Text>
            </View>
          ) : (
            <View style={styles.listSurface}>
              {alerts.map((rule, idx) => (
                <Pressable
                  key={rule.id}
                  onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: rule.mint } })}
                  style={[styles.alertRow, idx > 0 && styles.rowBorder]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowSymbol}>{rule.symbol}</Text>
                    <Text style={styles.rowName}>{formatAlertCondition(rule)}</Text>
                  </View>
                  <Switch
                    onValueChange={(v) => toggleAlert(rule.id, v)}
                    thumbColor="#FFFFFF"
                    trackColor={{ false: VERDICT_COLORS.borderStrong, true: VERDICT_COLORS.accent }}
                    value={rule.enabled}
                  />
                  <Pressable
                    accessibilityLabel={`Delete alert for ${rule.symbol}`}
                    accessibilityRole="button"
                    onPress={() => removeAlert(rule.id)}
                    style={({ pressed }) => [styles.deleteBtn, pressed && { opacity: 0.65 }]}
                  >
                    <Trash2 color={VERDICT_COLORS.textMuted} size={17} />
                  </Pressable>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {/* Live Market Discovery */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Live Solana Discovery</Text>

          <View style={styles.segmentedRow}>
            {(
              [
                { id: 'trending', label: 'Trending' },
                { id: 'rwa', label: 'RWA Stocks' },
                { id: 'ecosystem', label: 'Solana Core' },
              ] as const
            ).map((tab) => {
              const active = feedTab === tab.id
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined)
                    setFeedTab(tab.id)
                  }}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                >
                  <Text style={[styles.segmentLabel, active && styles.segmentLabelActive]}>
                    {tab.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>

          {feedQuery.isLoading ? (
            <View style={styles.loadingCard}>
              <ActivityIndicator color={VERDICT_COLORS.accent} size="small" />
              <Text style={styles.emptyText}>Loading live CoinGecko pool telemetry...</Text>
            </View>
          ) : feedQuery.isError ? (
            <View style={styles.emptyCard}>
              <Text style={[styles.emptyText, { color: VERDICT_COLORS.danger }]}>
                {feedQuery.error instanceof Error
                  ? feedQuery.error.message
                  : 'Unable to load market feed.'}
              </Text>
              <Pressable
                onPress={() => void feedQuery.refetch()}
                style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.78 }]}
              >
                <Text style={styles.retryLabel}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.listSurface}>
              {rows.map((row, idx) => {
                const up = (row.change24hPct ?? 0) >= 0
                return (
                  <Pressable
                    key={`${row.mint}-${idx}`}
                    onPress={() => {
                      void Haptics.selectionAsync().catch(() => undefined)
                      router.push({ pathname: '/token/[mint]', params: { mint: row.mint } })
                    }}
                    style={({ pressed }) => [
                      styles.marketRow,
                      idx > 0 && styles.rowBorder,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    <TokenAvatar size={36} symbol={row.symbol} uri={row.imageUrl} />
                    <View style={{ flex: 1 }}>
                      <View style={styles.symLine}>
                        <Text style={styles.rowSymbol}>{row.symbol}</Text>
                        <View style={styles.tagPill}>
                          <Text style={styles.tagText}>{row.tag}</Text>
                        </View>
                      </View>
                      <Text numberOfLines={1} style={styles.rowName}>
                        Liq {formatCompactUsd(row.reserveUsd)} · Vol {formatCompactUsd(row.volume24hUsd)}
                      </Text>
                    </View>
                    <View style={styles.rowRight}>
                      <Text style={styles.rowPrice}>{formatUsdPrice(row.priceUsd)}</Text>
                      {row.change24hPct != null ? (
                        <Text
                          style={[
                            styles.rowDelta,
                            { color: up ? VERDICT_COLORS.safe : VERDICT_COLORS.danger },
                          ]}
                        >
                          {formatSignedPct(row.change24hPct)}
                        </Text>
                      ) : (
                        <Text style={styles.rowMeta}>Inspect</Text>
                      )}
                    </View>
                  </Pressable>
                )
              })}
            </View>
          )}
        </View>

        <AttributionFooter />
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: VERDICT_COLORS.bgCanvas,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 28,
    gap: 20,
  },
  header: {
    paddingTop: 10,
    gap: 4,
  },
  title: {
    fontFamily: VERDICT_FONTS.sansBold,
    fontSize: 26,
    color: VERDICT_COLORS.textPrimary,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 14,
    lineHeight: 20,
    color: VERDICT_COLORS.textSecondary,
  },
  section: {
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  titleCountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countPill: {
    minWidth: 24,
    height: 22,
    paddingHorizontal: 7,
    borderRadius: 999,
    backgroundColor: VERDICT_COLORS.bgElevated,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countPillText: {
    fontFamily: VERDICT_FONTS.monoMedium,
    fontSize: 12,
    color: VERDICT_COLORS.textPrimary,
  },
  sectionTitle: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 16,
    color: VERDICT_COLORS.textPrimary,
  },
  actionCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  smallBtn: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  smallBtnText: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 13,
    color: VERDICT_COLORS.accentText,
  },
  feedbackBar: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: VERDICT_COLORS.safeTint,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  feedbackText: {
    fontFamily: VERDICT_FONTS.sansMedium,
    fontSize: 13,
    color: VERDICT_COLORS.textPrimary,
    flex: 1,
  },
  emptyCard: {
    padding: 20,
    borderRadius: 14,
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    alignItems: 'center',
    gap: 10,
  },
  retryBtn: {
    minHeight: 42,
    paddingHorizontal: 18,
    borderRadius: 10,
    backgroundColor: VERDICT_COLORS.accent,
    justifyContent: 'center',
  },
  retryLabel: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 13,
    color: '#FFFFFF',
  },
  loadingCard: {
    padding: 24,
    borderRadius: 14,
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    alignItems: 'center',
    gap: 10,
  },
  emptyText: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 13,
    lineHeight: 19,
    color: VERDICT_COLORS.textSecondary,
    textAlign: 'center',
  },
  listSurface: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    overflow: 'hidden',
  },
  alertRow: {
    minHeight: 62,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  deleteBtn: {
    minWidth: 44,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedRow: {
    flexDirection: 'row',
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: VERDICT_COLORS.accent,
  },
  segmentLabel: {
    fontFamily: VERDICT_FONTS.sansMedium,
    fontSize: 13,
    color: VERDICT_COLORS.textSecondary,
  },
  segmentLabelActive: {
    fontFamily: VERDICT_FONTS.sansSemi,
    color: '#FFFFFF',
  },
  marketRow: {
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowBorder: {
    borderTopWidth: 1,
    borderTopColor: VERDICT_COLORS.borderHairline,
  },
  rowPressed: {
    backgroundColor: VERDICT_COLORS.bgElevated,
  },
  symLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rowSymbol: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 15,
    color: VERDICT_COLORS.textPrimary,
  },
  tagPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: VERDICT_COLORS.bgElevated,
  },
  tagText: {
    fontFamily: VERDICT_FONTS.sansMedium,
    fontSize: 11,
    color: VERDICT_COLORS.textSecondary,
  },
  rowName: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 12,
    color: VERDICT_COLORS.textSecondary,
    marginTop: 2,
  },
  rowRight: {
    alignItems: 'flex-end',
  },
  rowPrice: {
    fontFamily: VERDICT_FONTS.monoMedium,
    fontSize: 14,
    color: VERDICT_COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  rowDelta: {
    fontFamily: VERDICT_FONTS.monoMedium,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  rowMeta: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 12,
    color: VERDICT_COLORS.textMuted,
    marginTop: 2,
  },
})
