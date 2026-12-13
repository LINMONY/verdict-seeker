import { getBase64Decoder } from '@solana/kit'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type Account, getExplorerUrl, useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import * as Linking from 'expo-linking'
import { useRouter } from 'expo-router'
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Coins,
  Copy,
  ExternalLink,
  History,
  KeyRound,
  LogOut,
  RefreshCw,
  Send,
  Server,
  ShieldCheck,
  WalletMinimal,
  X,
} from 'lucide-react-native'
import { useState } from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import { TokenAvatar } from '@/components/TokenAvatar'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { useGetBalance } from '@/features/wallet/data-access/use-get-balance'
import { useGetPrimarySkrDomain } from '@/features/wallet/data-access/use-get-primary-skr-domain'
import { useHasSeekerGenesisToken } from '@/features/wallet/data-access/use-has-seeker-genesis-token'
import { useWalletSignAndSendTransaction } from '@/features/wallet/data-access/use-wallet-sign-and-send-transaction'
import { useWalletSignIn } from '@/features/wallet/data-access/use-wallet-sign-in'
import { ellipsify } from '@/features/wallet/util/ellipsify'
import { executeWalletSignMessage } from '@/features/wallet/util/execute-wallet-sign-message'
import { formatError } from '@/features/wallet/util/format-error'
import {
  getProxyUrl,
  setProxyUrl as persistProxyUrl,
  useProxyUrl,
} from '@/lib/alerts-store'
import {
  formatCompactUsd,
  formatUsdPrice,
  type PortfolioTokenValuation,
  verdictApi,
} from '@/lib/verdict-api'
import { VERDICT_COLORS, VERDICT_FONTS } from '@/theme/tokens'

const WRAPPED_SOL_MINT = 'So11111111111111111111111111111111111111112'
const TOKEN_PROGRAMS = [
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
]

interface SplHolding {
  mint: string
  uiAmount: number
  valuation?: PortfolioTokenValuation
}

async function fetchSplHoldings(rpcUrl: string, ownerAddress: string): Promise<SplHolding[]> {
  const holdingsMap = new Map<string, number>()

  await Promise.all(
    TOKEN_PROGRAMS.map(async (programId) => {
      try {
        const res = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'getTokenAccountsByOwner',
            params: [ownerAddress, { programId }, { encoding: 'jsonParsed' }],
          }),
        })
        if (!res.ok) return
        const payload = (await res.json()) as {
          result?: {
            value?: {
              account?: {
                data?: {
                  parsed?: {
                    info?: {
                      mint?: string
                      tokenAmount?: { uiAmount?: number | null }
                    }
                  }
                }
              }
            }[]
          }
        }
        for (const row of payload.result?.value ?? []) {
          const mint = row.account?.data?.parsed?.info?.mint
          const amt = row.account?.data?.parsed?.info?.tokenAmount?.uiAmount ?? 0
          if (mint && amt > 0) {
            holdingsMap.set(mint, (holdingsMap.get(mint) ?? 0) + amt)
          }
        }
      } catch {
        // Ignore single RPC failure
      }
    }),
  )

  return Array.from(holdingsMap.entries()).map(([mint, uiAmount]) => ({ mint, uiAmount }))
}

export default function WalletTabScreen() {
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const wallet = useMobileWallet()
  const { cluster, clusters, setCluster } = useAppCluster()
  const [connectError, setConnectError] = useState<string | null>(null)
  const [isConnecting, setIsConnecting] = useState(false)
  const [proxyModalOpen, setProxyModalOpen] = useState(false)
  const [proxyDraft, setProxyDraft] = useState(getProxyUrl())
  const [proxyCheckStatus, setProxyCheckStatus] = useState<{
    ok: boolean
    text: string
  } | null>(null)
  const [checkingProxy, setCheckingProxy] = useState(false)

  const handleConnect = async () => {
    setConnectError(null)
    setIsConnecting(true)
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)
    try {
      await wallet.connect()
    } catch (err) {
      const msg = formatError(err)
      if (!msg.toLowerCase().includes('cancel')) {
        setConnectError(msg)
      }
    } finally {
      setIsConnecting(false)
    }
  }

  const handleCheckProxy = async () => {
    setCheckingProxy(true)
    setProxyCheckStatus(null)
    try {
      const health = await verdictApi.checkHealth(proxyDraft)
      setProxyCheckStatus({
        ok: health.ok,
        text: health.hasKeyConfigured
          ? 'Online · CoinGecko Pro key active on server'
          : 'Online · CoinGecko public fallback mode',
      })
    } catch (err) {
      setProxyCheckStatus({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to reach proxy URL',
      })
    } finally {
      setCheckingProxy(false)
    }
  }

  const handleSaveProxy = () => {
    persistProxyUrl(proxyDraft)
    setProxyCheckStatus(null)
    setProxyModalOpen(false)
    void queryClient.invalidateQueries()
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      {wallet.account ? (
        <ConnectedWalletConsole
          account={wallet.account}
          clusterUrl={cluster.url}
          clusters={clusters}
          onOpenProxy={() => {
            setProxyDraft(getProxyUrl())
            setProxyCheckStatus(null)
            setProxyModalOpen(true)
          }}
          setCluster={setCluster}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.disconnectedScroll}>
          <View style={styles.topRow}>
            <Text style={styles.title}>Seeker Wallet</Text>
            <Pressable
              accessibilityLabel="Configure proxy endpoint"
              onPress={() => {
                setProxyDraft(getProxyUrl())
                setProxyCheckStatus(null)
                setProxyModalOpen(true)
              }}
              style={({ pressed }) => [styles.smallIconBtn, pressed && { opacity: 0.7 }]}
            >
              <Server color={VERDICT_COLORS.textSecondary} size={18} />
            </Pressable>
          </View>

          <View style={styles.connectHero}>
            <View style={styles.connectIconWrap}>
              <WalletMinimal color={VERDICT_COLORS.accentText} size={28} strokeWidth={1.8} />
            </View>
            <Text style={styles.heroHeading}>Connect Mobile Wallet Adapter</Text>
            <Text style={styles.heroBody}>
              Authorize with Seeker Seed Vault, Fake Wallet, Phantom, or Solflare to audit wallet holdings, resolve .skr domains, and sign preflight proofs on-chain.
            </Text>

            <View style={styles.clusterRow}>
              {clusters
                .filter((c) => c.id === 'solana:devnet' || c.id === 'solana:mainnet')
                .map((item) => {
                  const active = cluster.id === item.id
                  return (
                    <Pressable
                      key={item.id}
                      onPress={() => {
                        void Haptics.selectionAsync().catch(() => undefined)
                        setCluster(item.id)
                      }}
                      style={[styles.clusterPill, active && styles.clusterPillActive]}
                    >
                      <Text style={[styles.clusterText, active && styles.clusterTextActive]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  )
                })}
            </View>

            <Pressable
              disabled={isConnecting}
              onPress={() => void handleConnect()}
              style={({ pressed }) => [styles.primaryBtn, pressed && styles.primaryBtnPressed]}
            >
              {isConnecting ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <ShieldCheck color="#FFFFFF" size={20} />
                  <Text style={styles.primaryBtnText}>Connect Wallet via MWA</Text>
                </>
              )}
            </Pressable>

            {connectError ? <Text style={styles.errText}>{connectError}</Text> : null}
          </View>

          <AttributionFooter />
        </ScrollView>
      )}

      {/* Proxy Endpoint Configuration Modal */}
      <Modal
        animationType="slide"
        onRequestClose={() => setProxyModalOpen(false)}
        transparent
        visible={proxyModalOpen}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, { paddingBottom: Math.max(20, insets.bottom) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Backend Proxy URL</Text>
              <Pressable
                accessibilityLabel="Close proxy settings"
                onPress={() => setProxyModalOpen(false)}
                style={styles.closeBtn}
              >
                <X color={VERDICT_COLORS.textPrimary} size={20} />
              </Pressable>
            </View>
            <Text style={styles.modalHelp}>
              No CoinGecko API key is bundled in this APK. All token lookups route through this HTTPS proxy.
            </Text>
            <TextInput
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setProxyDraft}
              placeholder="https://verdict-seeker.vercel.app"
              placeholderTextColor={VERDICT_COLORS.textMuted}
              style={styles.modalInput}
              value={proxyDraft}
            />

            {proxyCheckStatus ? (
              <Text
                style={[
                  styles.proxyStatusText,
                  { color: proxyCheckStatus.ok ? VERDICT_COLORS.safe : VERDICT_COLORS.danger },
                ]}
              >
                {proxyCheckStatus.text}
              </Text>
            ) : null}

            <View style={styles.modalBtnRow}>
              <Pressable
                disabled={checkingProxy}
                onPress={() => void handleCheckProxy()}
                style={({ pressed }) => [styles.secondaryModalBtn, pressed && { opacity: 0.78 }]}
              >
                {checkingProxy ? (
                  <ActivityIndicator color={VERDICT_COLORS.accentText} size="small" />
                ) : (
                  <Text style={styles.secondaryModalText}>Test Proxy</Text>
                )}
              </Pressable>
              <Pressable
                onPress={handleSaveProxy}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  { flex: 1.3 },
                  pressed && styles.primaryBtnPressed,
                ]}
              >
                <Text style={styles.primaryBtnText}>Save Endpoint</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

function ConnectedWalletConsole({
  account,
  clusterUrl,
  clusters,
  onOpenProxy,
  setCluster,
}: {
  account: Account
  clusterUrl: string
  clusters: ReturnType<typeof useAppCluster>['clusters']
  onOpenProxy: () => void
  setCluster: ReturnType<typeof useAppCluster>['setCluster']
}) {
  const router = useRouter()
  const wallet = useMobileWallet()
  const { client, cluster } = useAppCluster()
  const proxyUrl = useProxyUrl()

  const balanceQuery = useGetBalance(account.address)
  const skrDomainQuery = useGetPrimarySkrDomain(account.address)
  const sgtQuery = useHasSeekerGenesisToken(account.address)
  const signInMutation = useWalletSignIn({
    account,
    cluster: cluster.id,
    signIn: wallet.signIn,
  })
  const memoMutation = useWalletSignAndSendTransaction({
    account,
    client,
    getTransactionSigner: wallet.getTransactionSigner,
  })

  const portfolioQuery = useQuery({
    queryKey: ['wallet-portfolio', proxyUrl, clusterUrl, account.address.toString()],
    staleTime: 30_000,
    queryFn: async () => {
      const [solValuationRes, splList] = await Promise.all([
        verdictApi.getPortfolioValuation(proxyUrl, [WRAPPED_SOL_MINT]).catch(() => ({ tokens: [] })),
        fetchSplHoldings(clusterUrl, account.address.toString()),
      ])

      const solVal = solValuationRes.tokens.find((t) => t.mint === WRAPPED_SOL_MINT)
      const solUsdPrice = solVal?.priceUsd ?? 0

      if (splList.length === 0) {
        return { solUsdPrice, holdings: [] as SplHolding[] }
      }

      const mints = splList.map((s) => s.mint)
      const valRes = await verdictApi
        .getPortfolioValuation(proxyUrl, mints)
        .catch(() => ({ tokens: [] }))
      const valMap = new Map(valRes.tokens.map((t) => [t.mint, t]))
      const holdings = splList
        .map((item) => ({
          ...item,
          valuation: valMap.get(item.mint),
        }))
        .sort((a, b) => {
          const valA = a.valuation ? a.uiAmount * a.valuation.priceUsd : 0
          const valB = b.valuation ? b.uiAmount * b.valuation.priceUsd : 0
          return valB - valA
        })

      return { solUsdPrice, holdings }
    },
  })

  const [copiedAddr, setCopiedAddr] = useState(false)
  const [airdropping, setAirdropping] = useState(false)
  const [actionResult, setActionResult] = useState<{
    title: string
    detail: string
    txSig?: string
    isError?: boolean
  } | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const solUsdPrice = portfolioQuery.data?.solUsdPrice ?? 0
  const holdings = portfolioQuery.data?.holdings ?? []
  const lamportsVal = balanceQuery.data?.value ?? 0n
  const solBalance = Number(lamportsVal) / 1e9
  const solUsdTotal = solBalance * solUsdPrice
  const splUsdTotal = holdings.reduce(
    (sum, h) => sum + (h.valuation ? h.uiAmount * h.valuation.priceUsd : 0),
    0,
  )
  const combinedUsd = solUsdTotal + splUsdTotal
  const thinPoolCount = holdings.filter((h) => h.valuation?.lowLiquidityFlag).length

  const onRefresh = async () => {
    setRefreshing(true)
    await Promise.all([balanceQuery.refetch(), portfolioQuery.refetch()])
    setRefreshing(false)
  }

  const handleCopyAddress = async () => {
    await Clipboard.setStringAsync(account.address.toString())
    void Haptics.selectionAsync().catch(() => undefined)
    setCopiedAddr(true)
    setTimeout(() => setCopiedAddr(false), 1500)
  }

  const handleRequestAirdrop = async () => {
    if (cluster.id !== 'solana:devnet') return
    setAirdropping(true)
    setActionResult(null)
    try {
      const res = await fetch(cluster.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'requestAirdrop',
          params: [account.address.toString(), 1_000_000_000],
        }),
      })
      const payload = (await res.json()) as { result?: string; error?: { message?: string } }
      if (payload.error) throw new Error(payload.error.message || 'Devnet faucet rate limited')
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
      setActionResult({
        title: 'Devnet Airdrop Requested',
        detail: 'Requested 1.00 SOL to cover MWA memo transaction fees.',
        txSig: payload.result,
      })
      setTimeout(() => void balanceQuery.refetch(), 2500)
    } catch (err) {
      setActionResult({
        title: 'Airdrop Unavailable',
        detail: err instanceof Error ? err.message : 'Faucet limit reached on Devnet.',
        isError: true,
      })
    } finally {
      setAirdropping(false)
    }
  }

  const handleSignIn = async () => {
    setActionResult(null)
    try {
      const res = await signInMutation.mutateAsync(
        'Sign in to Verdict Seeker to unlock hardware preflight attestations.',
      )
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
      setActionResult({
        title: 'SIWS Session Verified',
        detail: `Sig ${getBase64Decoder().decode(res.signature).slice(0, 28)}...`,
      })
    } catch (err) {
      setActionResult({ title: 'Sign-In Cancelled', detail: formatError(err), isError: true })
    }
  }

  const handleSignMessage = async () => {
    setActionResult(null)
    try {
      const sig = await executeWalletSignMessage({
        text: `VERDICT_SEEKER_SESSION|${account.address.toString()}|${new Date().toISOString()}`,
        signMessages: wallet.signMessages,
      })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
      setActionResult({
        title: 'Message Signed via MWA',
        detail: `Payload signature: ${sig.slice(0, 32)}...`,
      })
    } catch (err) {
      setActionResult({ title: 'Sign Message Failed', detail: formatError(err), isError: true })
    }
  }

  const handleSendMemo = async () => {
    setActionResult(null)
    try {
      const sig = await memoMutation.mutateAsync(
        `VERDICT|SEEKER_TEST|SOL=${solBalance.toFixed(2)}|TS=${Math.floor(Date.now() / 1000)}`,
      )
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined)
      setActionResult({
        title: 'On-Chain Memo Confirmed',
        detail: ellipsify(sig, 10),
        txSig: sig,
      })
      void balanceQuery.refetch()
    } catch (err) {
      setActionResult({ title: 'Memo Transaction Error', detail: formatError(err), isError: true })
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.connectedScroll}
      refreshControl={
        <RefreshControl
          colors={[VERDICT_COLORS.accent]}
          onRefresh={() => void onRefresh()}
          refreshing={refreshing}
          tintColor={VERDICT_COLORS.accent}
        />
      }
    >
      {/* Top Bar */}
      <View style={styles.topRow}>
        <Text style={styles.title}>Seeker Wallet</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            accessibilityLabel="Configure proxy endpoint"
            onPress={onOpenProxy}
            style={({ pressed }) => [styles.smallIconBtn, pressed && { opacity: 0.7 }]}
          >
            <Server color={VERDICT_COLORS.textSecondary} size={18} />
          </Pressable>
          <Pressable
            accessibilityLabel="Disconnect wallet"
            onPress={() => void wallet.disconnect()}
            style={({ pressed }) => [styles.smallIconBtn, pressed && { opacity: 0.7 }]}
          >
            <LogOut color={VERDICT_COLORS.danger} size={18} />
          </Pressable>
        </View>
      </View>

      {/* Account Identity + Seeker Status */}
      <View style={styles.card}>
        <View style={styles.accountTop}>
          <View style={{ flex: 1 }}>
            <Text style={styles.walletLabel}>{account.label ?? 'MWA Wallet'}</Text>
            <Pressable hitSlop={6} onPress={() => void handleCopyAddress()} style={styles.addrRow}>
              <Text style={styles.addrText}>
                {skrDomainQuery.data
                  ? `${skrDomainQuery.data} · ${ellipsify(account.address, 5)}`
                  : ellipsify(account.address, 6)}
              </Text>
              <Copy color={VERDICT_COLORS.textMuted} size={13} />
            </Pressable>
            {copiedAddr ? <Text style={styles.copiedLabel}>Copied address</Text> : null}
          </View>

          {sgtQuery.data ? (
            <View style={styles.seekerBadge}>
              <Award color={VERDICT_COLORS.safe} size={14} />
              <Text style={styles.seekerBadgeText}>Seeker SGT</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.balanceBlock}>
          <Text style={styles.balanceSol}>{solBalance.toFixed(4)} SOL</Text>
          <Text style={styles.balanceUsd}>
            {solUsdPrice > 0
              ? `Portfolio ${formatUsdPrice(combinedUsd)} via CoinGecko`
              : 'Fetching live CoinGecko rates'}
          </Text>
        </View>

        {/* Cluster Switcher */}
        <View style={styles.clusterRow}>
          {clusters
            .filter((c) => c.id === 'solana:devnet' || c.id === 'solana:mainnet')
            .map((item) => {
              const active = cluster.id === item.id
              return (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    void Haptics.selectionAsync().catch(() => undefined)
                    setCluster(item.id)
                  }}
                  style={[styles.clusterPill, active && styles.clusterPillActive]}
                >
                  <Text style={[styles.clusterText, active && styles.clusterTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              )
            })}
        </View>

        {cluster.id === 'solana:devnet' ? (
          <Pressable
            disabled={airdropping}
            onPress={() => void handleRequestAirdrop()}
            style={({ pressed }) => [styles.airdropBtn, pressed && { opacity: 0.78 }]}
          >
            {airdropping ? (
              <ActivityIndicator color={VERDICT_COLORS.accentText} size="small" />
            ) : (
              <>
                <Coins color={VERDICT_COLORS.accentText} size={16} />
                <Text style={styles.airdropText}>Request +1 Devnet SOL Faucet</Text>
              </>
            )}
          </Pressable>
        ) : null}
      </View>

      {/* Holdings Risk Audit */}
      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>SPL Holdings Risk Scan</Text>
            {thinPoolCount > 0 ? (
              <View style={styles.warnBadge}>
                <Text style={styles.warnBadgeText}>{thinPoolCount} thin pool</Text>
              </View>
            ) : null}
          </View>
          <Pressable
            accessibilityLabel="Refresh holdings"
            onPress={() => void portfolioQuery.refetch()}
            style={({ pressed }) => [styles.refreshMini, pressed && { opacity: 0.7 }]}
          >
            <RefreshCw color={VERDICT_COLORS.textSecondary} size={15} />
          </Pressable>
        </View>

        {portfolioQuery.isLoading ? (
          <View style={styles.emptySurface}>
            <ActivityIndicator color={VERDICT_COLORS.accent} size="small" />
            <Text style={styles.emptySub}>Scanning connected SPL mints against CoinGecko pools...</Text>
          </View>
        ) : holdings.length === 0 ? (
          <View style={styles.emptySurface}>
            <Text style={styles.emptySub}>
              No SPL token balances held on {cluster.label}. Switch to Mainnet or scan any token from the Scan tab.
            </Text>
          </View>
        ) : (
          <View style={styles.listSurface}>
            {holdings.map((h, idx) => {
              const val = h.valuation
              const usdVal = val ? h.uiAmount * val.priceUsd : 0
              return (
                <Pressable
                  key={h.mint}
                  onPress={() => router.push({ pathname: '/token/[mint]', params: { mint: h.mint } })}
                  style={[styles.holdingRow, idx > 0 && styles.rowBorder]}
                >
                  <TokenAvatar
                    size={34}
                    symbol={val?.symbol ?? h.mint.slice(0, 3)}
                    uri={val?.imageUrl}
                  />
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.holdingSym}>{val?.symbol ?? ellipsify(h.mint, 4)}</Text>
                      {val?.lowLiquidityFlag ? (
                        <AlertTriangle color={VERDICT_COLORS.warn} size={14} />
                      ) : null}
                    </View>
                    <Text style={styles.holdingAmt}>
                      {h.uiAmount.toLocaleString('en-US', { maximumFractionDigits: 4 })} tokens ·{' '}
                      {val ? `Pool ${formatCompactUsd(val.reserveUsd)}` : 'Tap to audit'}
                    </Text>
                  </View>
                  <Text style={styles.holdingUsd}>
                    {val && val.priceUsd > 0 ? formatUsdPrice(usdVal) : '--'}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        )}
      </View>

      {/* Mobile Wallet Adapter Signing Flow */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>MWA Signing &amp; Memo Proofs</Text>

        {actionResult ? (
          <View
            style={[
              styles.feedbackCard,
              {
                backgroundColor: actionResult.isError
                  ? VERDICT_COLORS.dangerTint
                  : VERDICT_COLORS.safeTint,
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {actionResult.isError ? (
                <AlertTriangle color={VERDICT_COLORS.danger} size={16} />
              ) : (
                <CheckCircle2 color={VERDICT_COLORS.safe} size={16} />
              )}
              <Text style={styles.feedbackTitle}>{actionResult.title}</Text>
            </View>
            <Text style={styles.feedbackDetail}>{actionResult.detail}</Text>
            {actionResult.txSig ? (
              <Pressable
                onPress={() =>
                  void Linking.openURL(
                    getExplorerUrl({
                      network: { id: cluster.id, url: cluster.url },
                      path: `/tx/${actionResult.txSig!}`,
                      provider: 'solana',
                    }),
                  )
                }
                style={styles.explorerLink}
              >
                <Text style={styles.explorerText}>Open in Solana Explorer</Text>
                <ExternalLink color={VERDICT_COLORS.accentText} size={13} />
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <View style={styles.listSurface}>
          <Pressable
            disabled={signInMutation.isPending}
            onPress={() => void handleSignIn()}
            style={({ pressed }) => [styles.actionRow, pressed && styles.rowPressed]}
          >
            <KeyRound color={VERDICT_COLORS.accentText} size={19} />
            <View style={{ flex: 1 }}>
              <Text style={styles.actionTitle}>Sign In With Solana</Text>
              <Text style={styles.actionSub}>Hardware authorize + verify session via MWA</Text>
            </View>
            {signInMutation.isPending ? (
              <ActivityIndicator color={VERDICT_COLORS.accent} size="small" />
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => void handleSignMessage()}
            style={({ pressed }) => [styles.actionRow, styles.rowBorder, pressed && styles.rowPressed]}
          >
            <ShieldCheck color={VERDICT_COLORS.safe} size={19} />
            <View style={{ flex: 1 }}>
              <Text style={styles.actionTitle}>Sign Preflight Payload</Text>
              <Text style={styles.actionSub}>Sign human-readable attestation off-chain</Text>
            </View>
          </Pressable>

          <Pressable
            disabled={memoMutation.isPending}
            onPress={() => void handleSendMemo()}
            style={({ pressed }) => [styles.actionRow, styles.rowBorder, pressed && styles.rowPressed]}
          >
            <Send color={VERDICT_COLORS.warn} size={19} />
            <View style={{ flex: 1 }}>
              <Text style={styles.actionTitle}>Send On-Chain Memo Transaction</Text>
              <Text style={styles.actionSub}>Submit verifiable Memo tx on {cluster.label}</Text>
            </View>
            {memoMutation.isPending ? (
              <ActivityIndicator color={VERDICT_COLORS.warn} size="small" />
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => router.push('/activity')}
            style={({ pressed }) => [styles.actionRow, styles.rowBorder, pressed && styles.rowPressed]}
          >
            <History color={VERDICT_COLORS.textSecondary} size={19} />
            <View style={{ flex: 1 }}>
              <Text style={styles.actionTitle}>Recent Wallet Activity</Text>
              <Text style={styles.actionSub}>Inspect confirmed signatures on {cluster.label}</Text>
            </View>
          </Pressable>
        </View>
      </View>

      <AttributionFooter />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: VERDICT_COLORS.bgCanvas },
  disconnectedScroll: { padding: 16, gap: 20, paddingBottom: 32 },
  connectedScroll: { padding: 16, gap: 20, paddingBottom: 32 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
  },
  title: {
    fontFamily: VERDICT_FONTS.sansBold,
    fontSize: 26,
    color: VERDICT_COLORS.textPrimary,
    letterSpacing: -0.5,
  },
  smallIconBtn: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectHero: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    padding: 20,
    gap: 14,
  },
  connectIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: VERDICT_COLORS.accentTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroHeading: {
    fontFamily: VERDICT_FONTS.sansBold,
    fontSize: 21,
    color: VERDICT_COLORS.textPrimary,
  },
  heroBody: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 14,
    lineHeight: 20,
    color: VERDICT_COLORS.textSecondary,
  },
  clusterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  clusterPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: VERDICT_COLORS.bgElevated,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clusterPillActive: {
    backgroundColor: VERDICT_COLORS.accentTint,
    borderColor: VERDICT_COLORS.accent,
  },
  clusterText: {
    fontFamily: VERDICT_FONTS.sansMedium,
    fontSize: 13,
    color: VERDICT_COLORS.textSecondary,
  },
  clusterTextActive: {
    fontFamily: VERDICT_FONTS.sansSemi,
    color: VERDICT_COLORS.accentText,
  },
  primaryBtn: {
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  primaryBtnPressed: {
    backgroundColor: VERDICT_COLORS.accentPressed,
    transform: [{ scale: 0.98 }],
  },
  primaryBtnText: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 15,
    color: '#FFFFFF',
  },
  errText: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 13,
    color: VERDICT_COLORS.danger,
  },
  card: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    padding: 18,
    gap: 14,
  },
  accountTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  walletLabel: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 16,
    color: VERDICT_COLORS.textPrimary,
  },
  addrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    minHeight: 32,
  },
  addrText: {
    fontFamily: VERDICT_FONTS.mono,
    fontSize: 13,
    color: VERDICT_COLORS.textSecondary,
  },
  copiedLabel: {
    fontFamily: VERDICT_FONTS.sansMedium,
    fontSize: 12,
    color: VERDICT_COLORS.safe,
    marginTop: 2,
  },
  seekerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: VERDICT_COLORS.safeTint,
  },
  seekerBadgeText: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 12,
    color: VERDICT_COLORS.safe,
  },
  balanceBlock: {
    gap: 2,
  },
  balanceSol: {
    fontFamily: VERDICT_FONTS.monoSemi,
    fontSize: 30,
    color: VERDICT_COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  balanceUsd: {
    fontFamily: VERDICT_FONTS.mono,
    fontSize: 13,
    color: VERDICT_COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  airdropBtn: {
    minHeight: 46,
    borderRadius: 10,
    backgroundColor: VERDICT_COLORS.bgElevated,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  airdropText: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 13,
    color: VERDICT_COLORS.accentText,
  },
  section: { gap: 10 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 16,
    color: VERDICT_COLORS.textPrimary,
  },
  warnBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: VERDICT_COLORS.warnTint,
  },
  warnBadgeText: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 11,
    color: VERDICT_COLORS.warn,
  },
  refreshMini: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptySurface: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    padding: 18,
    alignItems: 'center',
    gap: 8,
  },
  emptySub: {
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
  holdingRow: {
    minHeight: 62,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  holdingSym: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 15,
    color: VERDICT_COLORS.textPrimary,
  },
  holdingAmt: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 12,
    color: VERDICT_COLORS.textSecondary,
    marginTop: 2,
  },
  holdingUsd: {
    fontFamily: VERDICT_FONTS.monoMedium,
    fontSize: 14,
    color: VERDICT_COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  feedbackCard: {
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  feedbackTitle: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 14,
    color: VERDICT_COLORS.textPrimary,
  },
  feedbackDetail: {
    fontFamily: VERDICT_FONTS.mono,
    fontSize: 12,
    color: VERDICT_COLORS.textSecondary,
  },
  explorerLink: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  explorerText: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 13,
    color: VERDICT_COLORS.accentText,
  },
  actionRow: {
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
  actionTitle: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 14,
    color: VERDICT_COLORS.textPrimary,
  },
  actionSub: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 12,
    color: VERDICT_COLORS.textSecondary,
    marginTop: 2,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  modalCard: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    padding: 20,
    gap: 14,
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
  closeBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHelp: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 13,
    lineHeight: 19,
    color: VERDICT_COLORS.textSecondary,
  },
  modalInput: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.bgInput,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderStrong,
    paddingHorizontal: 14,
    fontFamily: VERDICT_FONTS.mono,
    fontSize: 14,
    color: VERDICT_COLORS.textPrimary,
  },
  proxyStatusText: {
    fontFamily: VERDICT_FONTS.sansMedium,
    fontSize: 13,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryModalBtn: {
    flex: 1,
    minHeight: 52,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.bgElevated,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryModalText: {
    fontFamily: VERDICT_FONTS.sansSemi,
    fontSize: 14,
    color: VERDICT_COLORS.accentText,
  },
})
