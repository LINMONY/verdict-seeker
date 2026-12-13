import { useState } from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { VERDICT_COLORS, VERDICT_FONTS } from '@/theme/tokens'

export function TokenAvatar({
  uri,
  symbol,
  size = 36,
}: {
  uri?: string | null
  symbol: string
  size?: number
}) {
  const [failed, setFailed] = useState(false)
  const radius = Math.round(size * 0.28)
  const initials = (symbol || 'TK').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'TK'

  if (uri && !failed) {
    return (
      <Image
        accessibilityIgnoresInvertColors
        onError={() => setFailed(true)}
        source={{ uri }}
        style={[
          styles.img,
          {
            width: size,
            height: size,
            borderRadius: radius,
          },
        ]}
      />
    )
  }

  return (
    <View
      style={[
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius: radius,
        },
      ]}
    >
      <Text style={[styles.initials, { fontSize: Math.max(10, Math.round(size * 0.32)) }]}>
        {initials}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  img: {
    backgroundColor: VERDICT_COLORS.bgElevated,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderHairline,
  },
  fallback: {
    backgroundColor: VERDICT_COLORS.bgElevated,
    borderWidth: 1,
    borderColor: VERDICT_COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontFamily: VERDICT_FONTS.monoSemi,
    color: VERDICT_COLORS.accentText,
    letterSpacing: -0.3,
  },
})
