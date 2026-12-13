import { Tabs } from 'expo-router'
import { BellRing, ScanLine, WalletMinimal } from 'lucide-react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { VERDICT_COLORS, VERDICT_FONTS } from '@/theme/tokens'

export default function TabsLayout() {
  const insets = useSafeAreaInsets()

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: VERDICT_COLORS.bgCanvas },
        tabBarActiveTintColor: VERDICT_COLORS.accentText,
        tabBarInactiveTintColor: VERDICT_COLORS.textMuted,
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: {
          fontFamily: VERDICT_FONTS.sansSemi,
          fontSize: 12,
          marginTop: 2,
        },
        tabBarStyle: {
          backgroundColor: VERDICT_COLORS.bgSurface,
          borderTopColor: VERDICT_COLORS.borderHairline,
          borderTopWidth: 1,
          height: 62 + insets.bottom,
          paddingTop: 8,
          paddingBottom: Math.max(8, insets.bottom),
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Scan',
          tabBarIcon: ({ color }) => <ScanLine color={color} size={21} strokeWidth={1.85} />,
        }}
      />
      <Tabs.Screen
        name="radar"
        options={{
          title: 'Radar',
          tabBarIcon: ({ color }) => <BellRing color={color} size={21} strokeWidth={1.85} />,
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          title: 'Wallet',
          tabBarIcon: ({ color }) => <WalletMinimal color={color} size={21} strokeWidth={1.85} />,
        }}
      />
    </Tabs>
  )
}
