import { getExplorerUrl, useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Linking from 'expo-linking'
import { useRouter } from 'expo-router'
import { ArrowLeft, ExternalLink } from 'lucide-react-native'
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { useGetTransactionSignatures } from '@/features/wallet/data-access/use-get-transaction-signatures'
import { ellipsify } from '@/features/wallet/util/ellipsify'
import { VERDICT_COLORS, VERDICT_FONTS } from '@/theme/tokens'

export default function WalletActivityScreen() {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account } = useMobileWallet()
  const { cluster } = useAppCluster()

  if (!account) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top }]}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <ArrowLeft color={VERDICT_COLORS.textPrimary} size={20} />
          </Pressable>
          <Text style={styles.title}>Activity</Text>
          <View style={{ width: 48 }} />
        </View>
        <View style={styles.centerBox}>
          <Text style={styles.emptyText}>Connect a wallet on the Wallet tab to view activity.</Text>
        </View>
      </View>
    )
  }

  return <ActivityList address={account.address} cluster={cluster} />
}

function ActivityList({
  address,
  cluster,
}: {
  address: Parameters<typeof useGetTransactionSignatures>[0]
  cluster: ReturnType<typeof useAppCluster>['cluster']
}) {
  const clusterLabel = cluster.label
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const txs = useGetTransactionSignatures(address)
  const list = txs.data ?? []

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <ArrowLeft color={VERDICT_COLORS.textPrimary} size={20} />
        </Pressable>
        <Text style={styles.title}>Activity · {clusterLabel}</Text>
        <View style={{ width: 48 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            colors={[VERDICT_COLORS.accent]}
            onRefresh={() => void txs.refetch()}
            refreshing={txs.isFetching}
            tintColor={VERDICT_COLORS.accent}
          />
        }
      >
        {txs.isLoading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator color={VERDICT_COLORS.accent} size="large" />
          </View>
        ) : list.length === 0 ? (
          <View style={styles.centerBox}>
            <Text style={styles.emptyText}>No recent signatures found for this account on {clusterLabel}.</Text>
          </View>
        ) : (
          <View style={styles.surface}>
            {list.map((tx, idx) => {
              const ok = !tx.err
              return (
                <Pressable
                  key={tx.signature}
                  onPress={() =>
                    void Linking.openURL(
                      getExplorerUrl({
                        network: { id: cluster.id, url: cluster.url },
                        path: `/tx/${tx.signature}`,
                        provider: 'solana',
                      }),
                    )
                  }
                  style={[styles.row, idx > 0 && styles.borderTop]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sig}>{ellipsify(tx.signature, 10)}</Text>
                    <Text style={styles.time}>
                      {tx.blockTime
                        ? new Date(Number(tx.blockTime) * 1000).toLocaleString()
                        : 'Pending timestamp'}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.status,
                      { color: ok ? VERDICT_COLORS.safe : VERDICT_COLORS.danger },
                    ]}
                  >
                    {ok ? 'Confirmed' : 'Failed'}
                  </Text>
                  <ExternalLink color={VERDICT_COLORS.textMuted} size={15} />
                </Pressable>
              )
            })}
          </View>
        )}
      </ScrollView>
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
  backBtn: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: VERDICT_FONTS.sansBold, fontSize: 17, color: VERDICT_COLORS.textPrimary },
  scroll: { padding: 16, paddingBottom: 32 },
  centerBox: { paddingVertical: 60, alignItems: 'center' },
  emptyText: { fontFamily: VERDICT_FONTS.sans, fontSize: 14, color: VERDICT_COLORS.textSecondary, textAlign: 'center' },
  surface: {
    backgroundColor: VERDICT_COLORS.bgSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
    overflow: 'hidden',
  },
  row: {
    minHeight: 62,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  borderTop: { borderTopWidth: 1, borderTopColor: VERDICT_COLORS.borderHairline },
  sig: { fontFamily: VERDICT_FONTS.mono, fontSize: 13, color: VERDICT_COLORS.textPrimary },
  time: { fontFamily: VERDICT_FONTS.sans, fontSize: 12, color: VERDICT_COLORS.textSecondary, marginTop: 2 },
  status: { fontFamily: VERDICT_FONTS.sansSemi, fontSize: 12 },
})
