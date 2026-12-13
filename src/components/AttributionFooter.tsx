import * as Linking from 'expo-linking'
import { ExternalLink } from 'lucide-react-native'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { VERDICT_COLORS, VERDICT_FONTS } from '@/theme/tokens'

export function AttributionFooter() {
  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="link"
        onPress={() =>
          void Linking.openURL('https://www.coingecko.com/en/api?utm_source=verdict_seeker&utm_medium=referral')
        }
        style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
      >
        <Text style={styles.text}>Data provided by CoinGecko API &amp; GeckoTerminal</Text>
        <ExternalLink color={VERDICT_COLORS.textMuted} size={13} />
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  row: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  text: {
    fontFamily: VERDICT_FONTS.sans,
    fontSize: 12,
    color: VERDICT_COLORS.textMuted,
  },
})
