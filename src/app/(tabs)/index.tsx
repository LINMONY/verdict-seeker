import { useQuery } from '@tanstack/react-query'
import type { Address } from '@solana/kit'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import { useFocusEffect, useRouter } from 'expo-router'
import {
  ArrowRight,
  CheckCircle2,
  ClipboardPaste,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react-native'
import { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AttributionFooter } from '@/components/AttributionFooter'
import { QrScannerModal } from '@/components/QrScannerModal'
import { TokenAvatar } from '@/components/TokenAvatar'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { ellipsify } from '@/features/wallet/util/ellipsify'
import { loadRecentScans, type RecentScanItem, useProxyUrl } from '@/lib/alerts-store'
import {
  extractSolanaMintFromQrOrText,
  formatCompactUsd,
  formatSignedPct,
  formatUsdPrice,
  type MarketTokenRow,
  QUICK_PRESET_TOKENS,
  verdictApi,
} from '@/lib/verdict-api'
import { VERDICT_COLORS, VERDICT_FONTS } from '@/theme/tokens'

function ConnectedWalletChip({ address, onPress }: { address: Address; onPress: () => void }) {
  const skrDomain = useGetPrimarySkrDomain(address)
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.walletChip,
        styles.walletChipActive,
        pressed && { opacity: 0.78 },
      ]}
    >
      <View style={[styles.statusIndicator, { backgroundColor: VERDICT_COLORS.safe }]} />
      <Text numberOfLines={1} style={styles.walletChipText}>
        {skrDomain.data ? skrDomain.data : ellipsify(address, 4)}
      </Text>
    </Pressable>
  )
}

export default function ScanScreen() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account } = useMobileWallet()
  const { cluster } = useAppCluster()
  const proxyUrl = useProxyUrl()

  const [query, setQuery] = useState('')
  const [scannerOpen, setScannerOpen] = useState(false)
  const [clipboardMint, setClipboardMint] = useState<string | null>(null)
  const [recentScans, setRecentScans] = useState<RecentScanItem[]>([])
  const [searchResults, setSearchResults] = useState<MarketTokenRow[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const rwaQuery = useQuery({
    queryKey: ['market-feed', proxyUrl, 'rwa'],
    queryFn: () => verdictApi.getMarketFeed(proxyUrl, 'rwa'),
    staleTime: 45_000,
  })
  const rwaSpotters = (rwaQuery.data?.rows ?? []).slice(0, 4)

  const inspectClipboard = useCallback(async () => {
    try {
      const text = await Clipboard.getStringAsync()
      const candidate = extractSolanaMintFromQrOrText(text)
      setClipboardMint(candidate)
    } catch {
      setClipboardMint(null)
    }
  }, [])

  useFocusEffect(
    useCallback(() => {
      setRecentScans(loadRecentScans())
      void inspectClipboard()
    }, [inspectClipboard]),
  )

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void inspectClipboard()
      }
    })
    return () => sub.remove()
  }, [inspectClipboard])

  const openMintDossier = (mint: string) => {
    void Haptics.selectionAsync().catch(() => undefined)
    router.push({ pathname: '/token/[mint]', params: { mint } })
  }

  const handleSubmitInput = async () => {
    const directMint = extractSolanaMintFromQrOrText(query)
    if (directMint) {
      openMintDossier(directMint)
      return
    }
    const clean = query.trim()
    if (!clean) return
    setIsSearching(true)
    setSearchError(null)
    try {
      const res = await verdictApi.searchTokens(proxyUrl, clean)
      setSearchResults(res.rows)
      if (res.rows.length === 0) {
        setSearchError('No Solana pools matched that query or mint address.')
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Unable to reach market proxy.')
    } finally {
      setIsSearching(false)
    }
  }

  const handlePasteFromClipboard = async () => {
    const text = await Clipboard.getStringAsync()
    if (!text) return
    void Haptics.selectionAsync().catch(() => undefined)
    const mint = extractSolanaMintFromQrOrText(text)
    if (mint) {
      openMintDossier(mint)
    } else {
      setQuery(text.trim())
    }
  }

  const onRefresh = async () => {
    setRefreshing(true)
    setRecentScans(loadRecentScans())
    await Promise.all([inspectClipboard(), rwaQuery.refetch()])
    setRefreshing(false)
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            colors={[VERDICT_COLORS.accent]}
            onRefresh={() => void onRefresh()}
            refreshing={refreshing}
            tintColor={VERDICT_COLORS.accent}
          />
        }
      >
        {/* Clean single top bar */}
        <View style={styles.topBar}>
          <View style={styles.brandRow}>
            <View style={styles.brandMark}>
              <ShieldCheck color="#FFFFFF" size={16} strokeWidth={2.2} />
            </View>
            <Text style={styles.brandName}>Verdict</Text>
          </View>

          {account ? (
            <ConnectedWalletChip
              address={account.address}
              onPress={() => router.push('/(tabs)/wallet')}
            />
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/(tabs)/wallet')}
              style={({ pressed }) => [styles.walletChip, pressed && { opacity: 0.78 }]}
            >
              <View style={[styles.statusIndicator, { backgroundColor: VERDICT_COLORS.textMuted }]} />
              <Text style={styles.walletChipText}>{cluster.label} · Connect</Text>
            </Pressable>
          )}
        </View>

        {/* Smart Clipboard CA Banner */}
        {clipboardMint ? (
          <View style={styles.clipboardBanner}>
            <Pressable
              accessibilityRole="button"
              onPress={() => openMintDossier(clipboardMint)}
              style={({ pressed }) => [styles.clipboardMain, pressed && { opacity: 0.78 }]}
            >
              <ClipboardPaste color={VERDICT_COLORS.accentText} size={18} />
              <View style={{ flex: 1 }}>
                <Text style={styles.clipboardTitle}>Mint detected in clipboard</Text>
                <Text numberOfLines={1} style={styles.clipboardMint}>
                  {ellipsify(clipboardMint, 8)}
                </Text>
              </View>
              <Text style={styles.clipboardAction}>Inspect</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Dismiss clipboard banner"
              accessibilityRole="button"
              onPress={() => setClipboardMint(null)}
              style={styles.dismissBtn}
            >
              <X color={VERDICT_COLORS.textMuted} size={16} />
            </Pressable>
          </View>
        ) : null}

        {/* Hero Preflight Card */}
        <View style={styles.heroCard}>
          <Text style={styles.heroTitle}>Scan before you sign</Text>
          <Text style={styles.heroSub}>
            Point at any token QR or paste a Solana address to verify Mint/Freeze authorities, pool depth, holder concentration, and RWA spreads.
          </Text>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
              setScannerOpen(true)
            }}
            style={({ pressed }) => [styles.primaryCta, pressed && styles.primaryCtaPressed]}
          >
            <QrCode color="#FFFFFF" size={20} strokeWidth={2} />
            <Text style={styles.primaryCtaLabel}>Open Camera QR</Text>
          </Pressable>

          <View style={styles.searchRow}>
            <View style={styles.inputBox}>
              <Search color={VERDICT_COLORS.textMuted} size={18} />
              <TextInput
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={setQuery}
                onSubmitEditing={() => void handleSubmitInput()}
                placeholder="Paste mint address, URL, or ticker like NVDAx, JUP"
                placeholderTextColor={VERDICT_COLORS.textMuted}
                returnKeyType="search"
                style={styles.textInput}
                value={query}
              />
              {query.length > 0 ? (
                <Pressable
                  accessibilityLabel="Clear query"
                  accessibilityRole="button"
                  hitSlop={8}
                  onPress={() => {
                    setQuery('')
                    setSearchResults([])
                    setSearchError(null)
                  }}
                  style={styles.clearBtn}
                >
                  <X color={VERDICT_COLORS.textSecondary} size={16} />
                </Pressable>
              ) : null}
            </View>

            <Pressable
              accessibilityLabel="Paste from clipboard"
              accessibilityRole="button"
              onPress={() => void handlePasteFromClipboard()}
              style={({ pressed }) => [styles.pasteBtn, pressed && { opacity: 0.7 }]}
            >
              <ClipboardPaste color={VERDICT_COLORS.textPrimary} size={18} />
            </Pressable>
          </View>

          {query.trim().length > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleSubmitInput()}
              style={({ pressed }) => [styles.secondaryBtn, pressed && { opacity: 0.78 }]}
            >
              {isSearching ? (
                <ActivityIndicator color={VERDICT_COLORS.accentText} size="small" />
              ) : (
                <>
                  <Text style={styles.secondaryBtnLabel}>Run Preflight Lookup</Text>
                  <ArrowRight color={VERDICT_COLORS.accentText} size={16} />
                </>
              )}
            </Pressable>
          ) : null}

          {searchError ? <Text style={styles.errorText}>{searchError}</Text> : null}
        </View>

        {/* Live Search Results */}
        {searchResults.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Matching Solana Tokens</Text>
            <View style={styles.listSurface}>
              {searchResults.map((row, idx) => (
                <Pressable
                  key={`${row.mint}-${idx}`}
                  onPress={() => openMintDossier(row.mint)}
                  style={({ pressed }) => [
                    styles.tokenRow,
                    idx > 0 && styles.rowBorder,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <TokenAvatar size={36} symbol={row.symbol} uri={row.imageUrl} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowSymbol}>{row.symbol}</Text>
                    <Text numberOfLines={1} style={styles.rowName}>
                      {row.name}
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    <Text style={styles.rowPrice}>{formatUsdPrice(row.priceUsd)}</Text>
                    <Text style={styles.rowMeta}>Pool {formatCompactUsd(row.reserveUsd)}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {/* Quick Preset Chips */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Instant Preflight</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {QUICK_PRESET_TOKENS.map((item) => (
              <Pressable
                key={item.mint}
                onPress={() => openMintDossier(item.mint)}
                style={({ pressed }) => [styles.presetChip, pressed && styles.rowPressed]}
              >
                <Text style={styles.presetSymbol}>{item.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* Tokenized Stocks / RWA Preview */}
        {rwaSpotters.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Tokenized Stocks on Solana</Text>
              <Pressable
                hitSlop={8}
                onPress={() => router.push('/(tabs)/radar')}
                style={({ pressed }) => [styles.inlineLinkBtn, pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.inlineLink}>Open Radar</Text>
              </Pressable>
            </View>
            <View style={styles.listSurface}>
              {rwaSpotters.map((row, idx) => {
                const up = (row.change24hPct ?? 0) >= 0
                return (
                  <Pressable
                    key={row.mint}
                    onPress={() => openMintDossier(row.mint)}
                    style={({ pressed }) => [
                      styles.tokenRow,
                      idx > 0 && styles.rowBorder,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    <TokenAvatar size={36} symbol={row.symbol} uri={row.imageUrl} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowSymbol}>{row.symbol}</Text>
                      <Text numberOfLines={1} style={styles.rowName}>
                        {row.name} · Liq {formatCompactUsd(row.reserveUsd)}
                      </Text>
                    </View>
                    <View style={styles.rowRight}>
                      <Text style={styles.rowPrice}>{formatUsdPrice(row.priceUsd)}</Text>
                      <Text
                        style={[
                          styles.rowDelta,
                          { color: up ? VERDICT_COLORS.safe : VERDICT_COLORS.danger },
                        ]}
                      >
                        {formatSignedPct(row.change24hPct)}
                      </Text>
                    </View>
                  </Pressable>
                )
              })}
            </View>
          </View>
        ) : rwaQuery.isError ? (
          <View style={styles.proxyNotice}>
            <Text style={styles.proxyNoticeTitle}>Market proxy unreachable</Text>
            <Text style={styles.proxyNoticeBody}>
              Verify your HTTPS proxy URL on the Wallet tab to load live CoinGecko feeds.
            </Text>
          </View>
        ) : null}

        {/* Recent Local Scans */}
        {recentScans.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Recent Scans</Text>
            <View style={styles.listSurface}>
              {recentScans.slice(0, 5).map((item, idx) => {
                const vColor =
                  item.verdict === 'CLEAN'
                    ? VERDICT_COLORS.safe
                    : item.verdict === 'CAUTION'
                      ? VERDICT_COLORS.warn
                      : VERDICT_COLORS.danger
                return (
                  <Pressable
                    key={item.mint}
                    onPress={() => openMintDossier(item.mint)}
                    style={({ pressed }) => [
                      styles.tokenRow,
                      idx > 0 && styles.rowBorder,
                      pressed && styles.rowPressed,
                    ]}
                  >
                    <View style={styles.recentIcon}>
                      {item.verdict === 'CLEAN' ? (
                        <CheckCircle2 color={vColor} size={18} />
                      ) : (
                        <ShieldAlert color={vColor} size={18} />
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowSymbol}>{item.symbol}</Text>
                      <Text numberOfLines={1} style={styles.rowName}>
                        {ellipsify(item.mint, 6)} · Score {item.riskScore}/100
                      </Text>
                    </View>
                    <View style={styles.rowRight}>
                      <Text style={styles.rowPrice}>{formatUsdPrice(item.priceUsd)}</Text>
                      <Text style={[styles.verdictSmall, { color: vColor }]}>{item.verdict}</Text>
                    </View>
                  </Pressable>
                )
              })}
            </View>
          </View>
        ) : null}

        <AttributionFooter />
      </ScrollView>

      <QrScannerModal
        onClose={() => setScannerOpen(false)}
        onScannedMint={(mint) => {
          setScannerOpen(false)
          openMintDossier(mint)
        }}
        visible={scannerOpen}
      />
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
  topBar: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandMark: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: VERDICT_COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    fontFamily: VERDICT_FONTS.sansBold,
    fontSize: 20,
    color: VERDICT_COLORS.textPrimary,
    letterSpacing: -0.4,
  },
  walletChip: {
    minHeight: 42,
    maxWidth: 190,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  walletChipActive: {
    borderColor: VERDICT_COLORS.borderStrong,
  },
  statusIndicator: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  walletChipText: {
    fontFamily: VERDICT_FONTS.monoMedium,
    fontSize: 12,
    color: VERDICT_COLORS.textPrimary,
    flexShrink: 1,
  },
  clipboardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.accentTint,
    borderWidth: 1,
    borderColor: 'rgba(0, 82, 255, 0.38)',
    paddingLeft: 12,
    paddingRight: 4,
  },
  clipboardMain: {
    flex: 1,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
  },
  clipboardTitle: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 13,
    color: VERDICT_COLORS.textPrimary,
  },
  clipboardMint: {
    fontFamily: VERDICT_FONTS.mono,
    fontSize: 12,
    color: VERDICT_COLORS.accentText,
  },
  clipboardAction: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 13,
    color: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: VERDICT_COLORS.accent,
    overflow: 'hidden',
  },
  dismissBtn: {
    minWidth: 44,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    padding: 18,
    gap: 14,
  },
  heroTitle: {
    fontFamily: VERDICT_FONTS.sansBold,
    fontSize: 24,
    color: VERDICT_COLORS.textPrimary,
    letterSpacing: -0.5,
  },
  heroSub: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 14,
    lineHeight: 20,
    color: VERDICT_COLORS.textSecondary,
  },
  primaryCta: {
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  primaryCtaPressed: {
    backgroundColor: VERDICT_COLORS.accentPressed,
    transform: [{ scale: 0.98 }],
  },
  primaryCtaLabel: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 16,
    color: '#FFFFFF',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  inputBox: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.bgInput,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  textInput: {
    flex: 1,
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 14,
    color: VERDICT_COLORS.textPrimary,
    paddingVertical: 10,
  },
  clearBtn: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pasteBtn: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.bgElevated,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.bgElevated,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryBtnLabel: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 14,
    color: VERDICT_COLORS.accentText,
  },
  errorText: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 13,
    color: VERDICT_COLORS.danger,
  },
  section: {
    gap: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 16,
    color: VERDICT_COLORS.textPrimary,
  },
  inlineLinkBtn: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  inlineLink: {
    fontFamily: VERDICT_FONTS.sansMedium,
    fontSize: 13,
    color: VERDICT_COLORS.accentText,
  },
  chipsRow: {
    gap: 8,
  },
  presetChip: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetSymbol: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 14,
    color: VERDICT_COLORS.textPrimary,
  },
  listSurface: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    overflow: 'hidden',
  },
  tokenRow: {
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
  recentIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: VERDICT_COLORS.bgElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowSymbol: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 15,
    color: VERDICT_COLORS.textPrimary,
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
  verdictSmall: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 11,
    marginTop: 2,
  },
  proxyNotice: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderStrong,
    padding: 14,
    gap: 4,
  },
  proxyNoticeTitle: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 14,
    color: VERDICT_COLORS.warn,
  },
  proxyNoticeBody: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 13,
    lineHeight: 18,
    color: VERDICT_COLORS.textSecondary,
  },
})
