import { useQuery } from '@tanstack/react-query'
import { getExplorerUrl, useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import * as Linking from 'expo-linking'
import { useLocalSearchParams, useRouter } from 'expo-router'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  BellPlus,
  CheckCircle2,
  Copy,
  ExternalLink,
  Info,
  Share2,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react-native'
import { useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AttributionFooter } from '@/components/AttributionFooter'
import { PriceSparkline } from '@/components/PriceSparkline'
import { TokenAvatar } from '@/components/TokenAvatar'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { ellipsify } from '@/features/wallet/util/ellipsify'
import { executeWalletSignAndSendTransaction } from '@/features/wallet/util/execute-wallet-sign-and-send-transaction'
import { formatError } from '@/features/wallet/util/format-error'
import {
  type AlertMetric,
  fireLocalAlertNotification,
  loadAlerts,
  type PocketAlertRule,
  recordRecentScan,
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

const WRAPPED_SOL_MINT = 'So11111111111111111111111111111111111111112'

export default function TokenDossierScreen() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { mint } = useLocalSearchParams<{ mint: string }>()
  const wallet = useMobileWallet()
  const { client, cluster } = useAppCluster()
  const proxyUrl = useProxyUrl()

  const [tf, setTf] = useState<'minute' | 'hour' | 'day'>('hour')
  const [copiedMint, setCopiedMint] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  // Pocket Alert Sheet
  const [alertSheetOpen, setAlertSheetOpen] = useState(false)
  const [metric, setMetric] = useState<AlertMetric>('price_below')
  const [thresholdInput, setThresholdInput] = useState('')
  const [alertSavedMsg, setAlertSavedMsg] = useState<string | null>(null)

  // On-Chain MWA Attestation Status
  const [attestSig, setAttestSig] = useState<string | null>(null)
  const [attestError, setAttestError] = useState<string | null>(null)
  const [attesting, setAttesting] = useState(false)

  const dossierQuery = useQuery({
    queryKey: ['token-dossier', proxyUrl, mint],
    enabled: Boolean(mint),
    staleTime: 25_000,
    queryFn: async () => {
      const data = await verdictApi.getTokenPreflight(proxyUrl, mint!)
      recordRecentScan({
        mint: data.mint,
        symbol: data.symbol,
        name: data.name,
        imageUrl: data.imageUrl,
        verdict: data.verdict,
        riskScore: data.riskScore,
        priceUsd: data.priceUsd,
        isRwa: data.isRwa,
        scannedAt: data.fetchedAt,
      })
      return data
    },
  })

  const dossier = dossierQuery.data ?? null
  const topPoolAddress = dossier?.topPool?.address ?? null

  const ohlcvQuery = useQuery({
    queryKey: ['token-ohlcv', proxyUrl, topPoolAddress, tf],
    enabled: Boolean(topPoolAddress) && tf !== 'hour',
    staleTime: 30_000,
    queryFn: () => verdictApi.getOhlcv(proxyUrl, topPoolAddress!, tf),
  })

  const candles =
    tf === 'hour' ? (dossier?.candles ?? []) : (ohlcvQuery.data?.candles ?? dossier?.candles ?? [])

  const onRefresh = async () => {
    setRefreshing(true)
    await dossierQuery.refetch()
    if (tf !== 'hour') await ohlcvQuery.refetch()
    setRefreshing(false)
  }

  const handleOpenAlertSheet = () => {
    if (!dossier) return
    setMetric('price_below')
    setAlertSavedMsg(null)
    setThresholdInput(
      dossier.priceUsd > 0 ? String(Number((dossier.priceUsd * 0.95).toPrecision(4))) : '',
    )
    setAlertSheetOpen(true)
  }

  const handleCopyMint = async () => {
    if (!dossier) return
    await Clipboard.setStringAsync(dossier.mint)
    void Haptics.selectionAsync().catch(() => undefined)
    setCopiedMint(true)
    setTimeout(() => setCopiedMint(false), 1600)
  }

  const handleShareSummary = async () => {
    if (!dossier) return
    const lines = [
      `Verdict Preflight: ${dossier.symbol} ${dossier.name}`,
      `Verdict: ${dossier.verdict} ${dossier.riskScore}/100`,
      `Price: ${formatUsdPrice(dossier.priceUsd)} | Liquidity: ${formatCompactUsd(dossier.totalReserveUsd)}`,
      `Mint Authority: ${dossier.mintAuthority} | Freeze Authority: ${dossier.freezeAuthority}`,
      `Mint: ${dossier.mint}`,
      `Data provided by CoinGecko API & GeckoTerminal`,
    ]
    await Share.share({ message: lines.join('\n') })
  }

  const handleOpenJupiter = () => {
    if (!dossier) return
    const jupUrl =
      dossier.mint === WRAPPED_SOL_MINT
        ? 'https://jup.ag/swap/USDC-SOL'
        : `https://jup.ag/swap/SOL-${dossier.mint}`

    if (dossier.verdict === 'HIGH RISK') {
      Alert.alert(
        'High Risk Token Warning',
        `${dossier.symbol} scored ${dossier.riskScore}/100 with critical contract or liquidity flags. Continue to Jupiter anyway?`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Continue', style: 'destructive', onPress: () => void Linking.openURL(jupUrl) },
        ],
      )
      return
    }
    void Haptics.selectionAsync().catch(() => undefined)
    void Linking.openURL(jupUrl)
  }

  const handleSaveAlert = async () => {
    if (!dossier) return
    const numeric = Number(thresholdInput.replace(/[^0-9.]/g, ''))
    if (!Number.isFinite(numeric) || numeric <= 0) return

    const newRule: PocketAlertRule = {
      id: `${dossier.mint}-${metric}-${Date.now()}`,
      mint: dossier.mint,
      symbol: dossier.symbol,
      name: dossier.name,
      metric,
      threshold: numeric,
      enabled: true,
      lastTriggeredAt: null,
      createdAt: new Date().toISOString(),
    }
    const existing = loadAlerts()
    saveAlerts([newRule, ...existing])
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)

    await fireLocalAlertNotification({
      title: `Pocket Alert Armed: ${dossier.symbol}`,
      body:
        metric === 'liquidity_below'
          ? `Monitoring pool liquidity below ${formatCompactUsd(numeric)}.`
          : `Monitoring price ${metric === 'price_above' ? 'above' : 'below'} ${formatUsdPrice(numeric)}.`,
      mint: dossier.mint,
    }).catch(() => undefined)

    setAlertSavedMsg('Saved and armed Android notification channel.')
    setTimeout(() => {
      setAlertSheetOpen(false)
      setAlertSavedMsg(null)
    }, 900)
  }

  const handleAttestOnChain = async () => {
    if (!dossier) return
    setAttestError(null)
    setAttesting(true)
    try {
      let activeAccount = wallet.account
      if (!activeAccount) {
        activeAccount = await wallet.connect()
      }
      if (!activeAccount) {
        throw new Error('Wallet authorization was cancelled.')
      }
      const memoText = `VERDICT|${dossier.symbol}|${dossier.verdict}|${dossier.riskScore}/100|${dossier.mint.slice(0, 8)}`
      const sig = await executeWalletSignAndSendTransaction({
        account: activeAccount,
        client,
        text: memoText,
        getTransactionSigner: wallet.getTransactionSigner,
      })
      setAttestSig(sig)
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
    } catch (err) {
      setAttestError(formatError(err))
    } finally {
      setAttesting(false)
    }
  }

  const verdictColor =
    dossier?.verdict === 'CLEAN'
      ? VERDICT_COLORS.safe
      : dossier?.verdict === 'CAUTION'
        ? VERDICT_COLORS.warn
        : VERDICT_COLORS.danger
  const verdictTint =
    dossier?.verdict === 'CLEAN'
      ? VERDICT_COLORS.safeTint
      : dossier?.verdict === 'CAUTION'
        ? VERDICT_COLORS.warnTint
        : VERDICT_COLORS.dangerTint

  const topPoolBuys = dossier?.topPool?.buys24h ?? 0
  const topPoolSells = dossier?.topPool?.sells24h ?? 0
  const topPoolFlowTotal = topPoolBuys + topPoolSells
  const buyPct = topPoolFlowTotal > 0 ? Math.round((topPoolBuys / topPoolFlowTotal) * 100) : 50

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {/* Sticky Header */}
      <View style={styles.topBar}>
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          onPress={() => router.back()}
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.7 }]}
        >
          <ArrowLeft color={VERDICT_COLORS.textPrimary} size={20} />
        </Pressable>

        <View style={styles.topCenter}>
          <Text numberOfLines={1} style={styles.topSymbol}>
            {dossier ? dossier.symbol : 'Preflight'}
          </Text>
          {dossier ? (
            <Text numberOfLines={1} style={styles.topMint}>
              {ellipsify(dossier.mint, 6)}
            </Text>
          ) : null}
        </View>

        <Pressable
          accessibilityLabel="Share preflight summary"
          accessibilityRole="button"
          disabled={!dossier}
          onPress={() => void handleShareSummary()}
          style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.7 }]}
        >
          <Share2 color={VERDICT_COLORS.textPrimary} size={18} />
        </Pressable>
      </View>

      {dossierQuery.isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={VERDICT_COLORS.accent} size="large" />
          <Text style={styles.loadingLabel}>
            Running CoinGecko security &amp; Solana RPC checks...
          </Text>
        </View>
      ) : dossierQuery.isError || !dossier ? (
        <View style={styles.centerBox}>
          <ShieldAlert color={VERDICT_COLORS.danger} size={36} />
          <Text style={styles.errorTitle}>Preflight lookup failed</Text>
          <Text style={styles.loadingLabel}>
            {dossierQuery.error instanceof Error
              ? dossierQuery.error.message
              : 'Token not found on Solana DEX pools.'}
          </Text>
          <Pressable
            onPress={() => void dossierQuery.refetch()}
            style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.8 }]}
          >
            <Text style={styles.retryBtnText}>Retry Inspection</Text>
          </Pressable>
        </View>
      ) : (
        <>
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
            {/* Verdict Summary Card */}
            <View style={styles.summaryCard}>
              <View style={styles.priceHeadRow}>
                <TokenAvatar size={44} symbol={dossier.symbol} uri={dossier.imageUrl} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={styles.tokenName}>
                    {dossier.name}
                  </Text>
                  <Text style={styles.heroPrice}>{formatUsdPrice(dossier.priceUsd)}</Text>
                </View>

                <View style={[styles.verdictPill, { backgroundColor: verdictTint }]}>
                  {dossier.verdict === 'CLEAN' ? (
                    <ShieldCheck color={verdictColor} size={16} />
                  ) : (
                    <ShieldAlert color={verdictColor} size={16} />
                  )}
                  <Text style={[styles.verdictText, { color: verdictColor }]}>
                    {dossier.verdict} · {dossier.riskScore}
                  </Text>
                </View>
              </View>

              <View style={styles.metaStrip}>
                {dossier.priceChange24hPct != null ? (
                  <Text
                    style={[
                      styles.deltaText,
                      {
                        color:
                          dossier.priceChange24hPct >= 0
                            ? VERDICT_COLORS.safe
                            : VERDICT_COLORS.danger,
                      },
                    ]}
                  >
                    24h {formatSignedPct(dossier.priceChange24hPct)}
                  </Text>
                ) : (
                  <View />
                )}
                <Pressable hitSlop={8} onPress={() => void handleCopyMint()} style={styles.copyRow}>
                  <Copy color={VERDICT_COLORS.textSecondary} size={13} />
                  <Text style={styles.copyText}>
                    {copiedMint ? 'Copied mint' : ellipsify(dossier.mint, 6)}
                  </Text>
                </Pressable>
              </View>

              <Text style={styles.summaryExplain}>{dossier.summaryLine}</Text>
            </View>

            {/* Tokenized Stock / RWA Reference Parity */}
            {dossier.isRwa && dossier.referencePriceUsd != null ? (
              <View style={styles.rwaCard}>
                <Text style={styles.rwaTitle}>RWA Reference Parity</Text>
                <View style={styles.rwaGrid}>
                  <View style={styles.rwaCol}>
                    <Text style={styles.statLabel}>Solana Pool</Text>
                    <Text style={styles.statValue}>{formatUsdPrice(dossier.priceUsd)}</Text>
                  </View>
                  <View style={styles.rwaCol}>
                    <Text style={styles.statLabel}>Reference Spot</Text>
                    <Text style={styles.statValue}>
                      {formatUsdPrice(dossier.referencePriceUsd)}
                    </Text>
                  </View>
                  <View style={styles.rwaCol}>
                    <Text style={styles.statLabel}>Spread</Text>
                    <Text style={[styles.statValue, { color: VERDICT_COLORS.accentText }]}>
                      {dossier.rwaSpreadBps != null
                        ? `${dossier.rwaSpreadBps > 0 ? '+' : ''}${dossier.rwaSpreadBps} bps`
                        : '--'}
                    </Text>
                  </View>
                </View>
              </View>
            ) : null}

            {/* Interactive Scrubbing Chart */}
            <View style={styles.chartCard}>
              <View style={styles.chartTopRow}>
                <Text style={styles.cardHeading}>Pool Price Action</Text>
                <View style={styles.tfRow}>
                  {(['minute', 'hour', 'day'] as const).map((item) => {
                    const active = tf === item
                    const label = item === 'minute' ? '1H' : item === 'hour' ? '24H' : '7D'
                    return (
                      <Pressable
                        key={item}
                        hitSlop={6}
                        onPress={() => {
                          void Haptics.selectionAsync().catch(() => undefined)
                          setTf(item)
                        }}
                        style={[styles.tfChip, active && styles.tfChipActive]}
                      >
                        <Text style={[styles.tfText, active && styles.tfTextActive]}>{label}</Text>
                      </Pressable>
                    )
                  })}
                </View>
              </View>

              {tf !== 'hour' && ohlcvQuery.isLoading ? (
                <View style={{ height: 152, alignItems: 'center', justifyContent: 'center' }}>
                  <ActivityIndicator color={VERDICT_COLORS.accent} size="small" />
                </View>
              ) : (
                <PriceSparkline
                  candles={candles}
                  fallbackPositive={(dossier.priceChange24hPct ?? 0) >= 0}
                />
              )}
            </View>

            {/* Symmetrical 2x2 Telemetry Grid */}
            <View style={styles.statsStack}>
              <View style={styles.statsRow}>
                <View style={styles.statTile}>
                  <Text style={styles.statLabel}>Pool Depth</Text>
                  <Text style={styles.statValue}>{formatCompactUsd(dossier.totalReserveUsd)}</Text>
                </View>
                <View style={styles.statTile}>
                  <Text style={styles.statLabel}>24h Volume</Text>
                  <Text style={styles.statValue}>{formatCompactUsd(dossier.volume24hUsd)}</Text>
                </View>
              </View>
              <View style={styles.statsRow}>
                <View style={styles.statTile}>
                  <Text style={styles.statLabel}>Holders</Text>
                  <Text style={styles.statValue}>
                    {dossier.holdersCount != null ? dossier.holdersCount.toLocaleString() : '--'}
                  </Text>
                </View>
                <View style={styles.statTile}>
                  <Text style={styles.statLabel}>Top 10 Share</Text>
                  <Text style={styles.statValue}>
                    {dossier.top10Pct != null ? `${dossier.top10Pct.toFixed(1)}%` : '--'}
                  </Text>
                </View>
              </View>
            </View>

            {/* 24h Buy / Sell Order Flow Bar */}
            {topPoolFlowTotal > 0 ? (
              <View style={styles.flowCard}>
                <View style={styles.flowHead}>
                  <Text style={styles.flowBuy}>
                    Buys {topPoolBuys.toLocaleString()} · {buyPct}%
                  </Text>
                  <Text style={styles.flowSell}>
                    {100 - buyPct}% · Sells {topPoolSells.toLocaleString()}
                  </Text>
                </View>
                <View style={styles.flowTrack}>
                  <View style={[styles.flowFillBuy, { flex: Math.max(1, buyPct) }]} />
                  <View style={[styles.flowFillSell, { flex: Math.max(1, 100 - buyPct) }]} />
                </View>
              </View>
            ) : null}

            {/* Contract & Liquidity Preflight Checks */}
            <View style={styles.section}>
              <Text style={styles.cardHeading}>Security &amp; On-Chain Checks</Text>
              <View style={styles.listSurface}>
                {dossier.checks.map((chk, idx) => {
                  const iconColor =
                    chk.status === 'pass'
                      ? VERDICT_COLORS.safe
                      : chk.status === 'fail'
                        ? VERDICT_COLORS.danger
                        : chk.status === 'warn'
                          ? VERDICT_COLORS.warn
                          : VERDICT_COLORS.info
                  return (
                    <View key={chk.id} style={[styles.checkRow, idx > 0 && styles.rowBorder]}>
                      <View style={{ paddingTop: 2 }}>
                        {chk.status === 'pass' ? (
                          <CheckCircle2 color={iconColor} size={18} />
                        ) : chk.status === 'fail' ? (
                          <ShieldAlert color={iconColor} size={18} />
                        ) : chk.status === 'warn' ? (
                          <AlertTriangle color={iconColor} size={18} />
                        ) : (
                          <Info color={iconColor} size={18} />
                        )}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.checkLabel}>{chk.label}</Text>
                        <Text style={styles.checkDetail}>{chk.detail}</Text>
                      </View>
                    </View>
                  )
                })}
              </View>
            </View>

            {/* Liquidity Venues */}
            {dossier.pools.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.cardHeading}>Top Solana Liquidity Venues</Text>
                <View style={styles.listSurface}>
                  {dossier.pools.slice(0, 3).map((pool, idx) => (
                    <View
                      key={pool.address || `${pool.dexName}-${idx}`}
                      style={[styles.poolRow, idx > 0 && styles.rowBorder]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={styles.poolName}>
                          {pool.name}
                        </Text>
                        <Text style={styles.poolMeta}>
                          {pool.dexName.toUpperCase()}
                          {pool.ageDays != null ? ` · ${Math.round(pool.ageDays)}d live` : ''}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.poolVal}>{formatCompactUsd(pool.reserveUsd)}</Text>
                        <Text style={styles.poolMeta}>
                          Vol {formatCompactUsd(pool.volume24hUsd)}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {/* Top Holders Breakdown */}
            {dossier.topHolders.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.cardHeading}>Top Wallet Concentration</Text>
                <View style={styles.listSurface}>
                  {dossier.topHolders.slice(0, 5).map((h, idx) => (
                    <View key={h.address} style={[styles.holderRow, idx > 0 && styles.rowBorder]}>
                      <Text style={styles.holderRank}>#{h.rank}</Text>
                      <Text numberOfLines={1} style={styles.holderAddr}>
                        {h.label ?? ellipsify(h.address, 6)}
                      </Text>
                      <Text style={styles.holderPct}>{h.percentage.toFixed(2)}%</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {/* Quick Jupiter Route */}
            <Pressable
              accessibilityRole="button"
              onPress={handleOpenJupiter}
              style={({ pressed }) => [styles.jupiterBtn, pressed && { opacity: 0.78 }]}
            >
              <Text style={styles.jupiterLabel}>Open Swap Route on Jupiter</Text>
              <ArrowUpRight color={VERDICT_COLORS.textPrimary} size={17} />
            </Pressable>

            {/* On-Chain Attestation Confirmation */}
            {attestSig ? (
              <Pressable
                onPress={() =>
                  void Linking.openURL(
                    getExplorerUrl({
                      network: { id: cluster.id, url: cluster.url },
                      path: `/tx/${attestSig}`,
                      provider: 'solana',
                    }),
                  )
                }
                style={styles.attestSuccessCard}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.attestTitle}>Preflight Signed on {cluster.label}</Text>
                  <Text style={styles.attestSig}>{ellipsify(attestSig, 10)}</Text>
                </View>
                <ExternalLink color={VERDICT_COLORS.safe} size={18} />
              </Pressable>
            ) : null}

            {attestError ? (
              <View style={styles.attestErrCard}>
                <Text style={styles.errorText}>{attestError}</Text>
              </View>
            ) : null}

            <AttributionFooter />
          </ScrollView>

          {/* Bottom Hardware Action Bar */}
          <View style={[styles.bottomBar, { paddingBottom: Math.max(12, insets.bottom) }]}>
            <Pressable
              onPress={handleOpenAlertSheet}
              style={({ pressed }) => [styles.alertBtn, pressed && { opacity: 0.78 }]}
            >
              <BellPlus color={VERDICT_COLORS.textPrimary} size={18} />
              <Text style={styles.alertBtnLabel}>Set Alert</Text>
            </Pressable>

            <Pressable
              disabled={attesting}
              onPress={() => void handleAttestOnChain()}
              style={({ pressed }) => [styles.attestBtn, pressed && { opacity: 0.85 }]}
            >
              {attesting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <ShieldCheck color="#FFFFFF" size={18} />
                  <Text style={styles.attestBtnLabel}>
                    {wallet.account ? 'Attest On-Chain' : 'Connect & Attest'}
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        </>
      )}

      {/* Set Pocket Alert Bottom Sheet */}
      <Modal
        animationType="slide"
        onRequestClose={() => setAlertSheetOpen(false)}
        transparent
        visible={alertSheetOpen}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalSheet, { paddingBottom: Math.max(20, insets.bottom) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Set Pocket Alert</Text>
              <Pressable
                accessibilityLabel="Close alert sheet"
                onPress={() => setAlertSheetOpen(false)}
                style={styles.modalClose}
              >
                <X color={VERDICT_COLORS.textPrimary} size={20} />
              </Pressable>
            </View>

            <View style={styles.metricRow}>
              {(
                [
                  { id: 'price_below', label: 'Price Below' },
                  { id: 'price_above', label: 'Price Above' },
                  { id: 'liquidity_below', label: 'Pool Floor' },
                ] as const
              ).map((opt) => {
                const active = metric === opt.id
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => {
                      setMetric(opt.id)
                      if (dossier) {
                        if (opt.id === 'price_above') {
                          setThresholdInput(
                            String(Number((dossier.priceUsd * 1.1).toPrecision(4))),
                          )
                        } else if (opt.id === 'price_below') {
                          setThresholdInput(
                            String(Number((dossier.priceUsd * 0.95).toPrecision(4))),
                          )
                        } else {
                          setThresholdInput(
                            String(Math.round(Math.max(10000, dossier.totalReserveUsd * 0.7))),
                          )
                        }
                      }
                    }}
                    style={[styles.metricChip, active && styles.metricChipActive]}
                  >
                    <Text style={[styles.metricLabel, active && { color: '#FFFFFF' }]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                )
              })}
            </View>

            <View style={styles.modalInputWrap}>
              <Text style={styles.modalCurrency}>$</Text>
              <TextInput
                keyboardType="decimal-pad"
                onChangeText={setThresholdInput}
                placeholder="Threshold USD value"
                placeholderTextColor={VERDICT_COLORS.textMuted}
                style={styles.modalInput}
                value={thresholdInput}
              />
            </View>

            {alertSavedMsg ? <Text style={styles.savedText}>{alertSavedMsg}</Text> : null}

            <Pressable
              onPress={() => void handleSaveAlert()}
              style={({ pressed }) => [styles.saveAlertBtn, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.attestBtnLabel}>Arm Android Notification</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: VERDICT_COLORS.bgCanvas },
  topBar: {
    height: 58,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: VERDICT_COLORS.borderHairline,
  },
  iconBtn: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topCenter: { alignItems: 'center', flex: 1, paddingHorizontal: 10 },
  topSymbol: {
    fontFamily: VERDICT_FONTS.sansBold,
    fontSize: 17,
    color: VERDICT_COLORS.textPrimary,
  },
  topMint: {
    fontFamily: VERDICT_FONTS.mono,
    fontSize: 11,
    color: VERDICT_COLORS.textMuted,
  },
  centerBox: {
    flex: 1,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingLabel: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 14,
    color: VERDICT_COLORS.textSecondary,
    textAlign: 'center',
  },
  errorTitle: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 18,
    color: VERDICT_COLORS.textPrimary,
  },
  retryBtn: {
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.accent,
    justifyContent: 'center',
  },
  retryBtnText: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 14,
    color: '#FFFFFF',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
    gap: 16,
  },
  summaryCard: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    padding: 16,
    gap: 10,
  },
  priceHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  tokenName: {
    fontFamily: VERDICT_FONTS.sansMedium,
    fontSize: 14,
    color: VERDICT_COLORS.textSecondary,
  },
  heroPrice: {
    fontFamily: VERDICT_FONTS.monoSemi,
    fontSize: 26,
    color: VERDICT_COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  verdictPill: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  verdictText: {
    fontFamily: VERDICT_FONTS.sansBold,
    fontSize: 12,
  },
  metaStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  deltaText: {
    fontFamily: VERDICT_FONTS.monoMedium,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  copyRow: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  copyText: {
    fontFamily: VERDICT_FONTS.mono,
    fontSize: 12,
    color: VERDICT_COLORS.textSecondary,
  },
  summaryExplain: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 13,
    lineHeight: 19,
    color: VERDICT_COLORS.textSecondary,
  },
  rwaCard: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderStrong,
    padding: 14,
    gap: 10,
  },
  rwaTitle: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 13,
    color: VERDICT_COLORS.accentText,
  },
  rwaGrid: { flexDirection: 'row', gap: 10 },
  rwaCol: { flex: 1, gap: 2 },
  chartCard: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    padding: 14,
    gap: 10,
  },
  chartTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardHeading: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 15,
    color: VERDICT_COLORS.textPrimary,
  },
  tfRow: { flexDirection: 'row', gap: 6 },
  tfChip: {
    minWidth: 44,
    minHeight: 38,
    borderRadius: 8,
    backgroundColor: VERDICT_COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  tfChipActive: { backgroundColor: VERDICT_COLORS.accent },
  tfText: {
    fontFamily: VERDICT_FONTS.monoMedium,
    fontSize: 12,
    color: VERDICT_COLORS.textSecondary,
  },
  tfTextActive: { color: '#FFFFFF' },
  statsStack: {
    gap: 10,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  statTile: {
    flex: 1,
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    padding: 12,
    gap: 4,
  },
  statLabel: { fontFamily: VERDICT_FONTS.sans, fontSize: 12, color: VERDICT_COLORS.textMuted },
  statValue: {
    fontFamily: VERDICT_FONTS.monoSemi,
    fontSize: 15,
    color: VERDICT_COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  flowCard: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    padding: 12,
    gap: 8,
  },
  flowHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  flowBuy: {
    fontFamily: VERDICT_FONTS.monoMedium,
    fontSize: 12,
    color: VERDICT_COLORS.safe,
    fontVariant: ['tabular-nums'],
  },
  flowSell: {
    fontFamily: VERDICT_FONTS.monoMedium,
    fontSize: 12,
    color: VERDICT_COLORS.danger,
    fontVariant: ['tabular-nums'],
  },
  flowTrack: {
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
    gap: 2,
  },
  flowFillBuy: {
    backgroundColor: VERDICT_COLORS.safe,
    borderRadius: 999,
  },
  flowFillSell: {
    backgroundColor: VERDICT_COLORS.danger,
    borderRadius: 999,
  },
  section: { gap: 10 },
  listSurface: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    overflow: 'hidden',
  },
  checkRow: {
    padding: 14,
    flexDirection: 'row',
    gap: 12,
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: VERDICT_COLORS.borderHairline },
  checkLabel: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 14,
    color: VERDICT_COLORS.textPrimary,
  },
  checkDetail: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 13,
    lineHeight: 18,
    color: VERDICT_COLORS.textSecondary,
    marginTop: 2,
  },
  poolRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  poolName: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 14,
    color: VERDICT_COLORS.textPrimary,
  },
  poolMeta: {
    fontFamily: VERDICT_FONTS.mono,
    fontSize: 11,
    color: VERDICT_COLORS.textMuted,
    marginTop: 2,
  },
  poolVal: {
    fontFamily: VERDICT_FONTS.monoSemi,
    fontSize: 14,
    color: VERDICT_COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  holderRow: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  holderRank: {
    fontFamily: VERDICT_FONTS.monoMedium,
    fontSize: 12,
    color: VERDICT_COLORS.textMuted,
    width: 28,
  },
  holderAddr: {
    fontFamily: VERDICT_FONTS.mono,
    fontSize: 13,
    color: VERDICT_COLORS.textPrimary,
    flex: 1,
  },
  holderPct: {
    fontFamily: VERDICT_FONTS.monoSemi,
    fontSize: 13,
    color: VERDICT_COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  jupiterBtn: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  jupiterLabel: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 14,
    color: VERDICT_COLORS.textPrimary,
  },
  attestSuccessCard: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.safeTint,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  attestTitle: { fontFamily: VERDICT_FONTS.sansSemi, fontSize: 14, color: VERDICT_COLORS.safe },
  attestSig: {
    fontFamily: VERDICT_FONTS.mono,
    fontSize: 12,
    color: VERDICT_COLORS.textPrimary,
    marginTop: 2,
  },
  attestErrCard: {
    padding: 12,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.dangerTint,
  },
  errorText: { fontFamily: VERDICT_FONTS.sans, fontSize: 13, color: VERDICT_COLORS.danger },
  bottomBar: {
    paddingTop: 10,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: VERDICT_COLORS.borderHairline,
    backgroundColor: VERDICT_COLORS.bgSurface,
    flexDirection: 'row',
    gap: 10,
  },
  alertBtn: {
    flex: 1,
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.bgElevated,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  alertBtnLabel: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 14,
    color: VERDICT_COLORS.textPrimary,
  },
  attestBtn: {
    flex: 1.3,
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  attestBtnLabel: { fontFamily: VERDICT_FONTS.sansSemi, fontSize: 14, color: '#FFFFFF' },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  modalSheet: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    padding: 20,
    gap: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontFamily: VERDICT_FONTS.sansBold,
    fontSize: 18,
    color: VERDICT_COLORS.textPrimary,
  },
  modalClose: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  metricRow: { flexDirection: 'row', gap: 8 },
  metricChip: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: VERDICT_COLORS.bgElevated,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricChipActive: { backgroundColor: VERDICT_COLORS.accent, borderColor: VERDICT_COLORS.accent },
  metricLabel: {
    fontFamily: VERDICT_FONTS.sansMedium,
    fontSize: 13,
    color: VERDICT_COLORS.textSecondary,
  },
  modalInputWrap: {
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.bgInput,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderStrong,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modalCurrency: {
    fontFamily: VERDICT_FONTS.monoSemi,
    fontSize: 18,
    color: VERDICT_COLORS.textSecondary,
  },
  modalInput: {
    flex: 1,
    fontFamily: VERDICT_FONTS.monoSemi,
    fontSize: 18,
    color: VERDICT_COLORS.textPrimary,
  },
  savedText: { fontFamily: VERDICT_FONTS.sansMedium, fontSize: 13, color: VERDICT_COLORS.safe },
  saveAlertBtn: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
