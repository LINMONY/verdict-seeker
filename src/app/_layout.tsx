import '../global.css'

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter'
import {
  JetBrainsMono_400Regular,
  JetBrainsMono_500Medium,
  JetBrainsMono_600SemiBold,
} from '@expo-google-fonts/jetbrains-mono'
import * as Notifications from 'expo-notifications'
import * as SplashScreen from 'expo-splash-screen'
import * as SystemUI from 'expo-system-ui'
import { Stack, useRouter } from 'expo-router'
import { useEffect } from 'react'
import { Uniwind } from 'uniwind'
import { AppProviders } from '@/features/core/data-access/app-providers'
import {
  ensureAndroidNotificationChannel,
  evaluateAlertRulesNow,
  getProxyUrl,
} from '@/lib/alerts-store'
import { VERDICT_COLORS } from '@/theme/tokens'

void SplashScreen.preventAutoHideAsync().catch(() => undefined)

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
    JetBrainsMono_600SemiBold,
  })

  useEffect(() => {
    Uniwind.setTheme('dark')
    void SystemUI.setBackgroundColorAsync(VERDICT_COLORS.bgCanvas).catch(() => undefined)
    if (fontsLoaded) {
      void SplashScreen.hideAsync().catch(() => undefined)
    }
  }, [fontsLoaded])

  if (!fontsLoaded) {
    return null
  }

  return (
    <AppProviders>
      <RootNavigator />
    </AppProviders>
  )
}

function RootNavigator() {
  const router = useRouter()

  useEffect(() => {
    void ensureAndroidNotificationChannel().catch(() => undefined)

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const mint = response.notification.request.content.data?.mint
      if (typeof mint === 'string' && mint.length >= 32) {
        router.push({ pathname: '/token/[mint]', params: { mint } })
      }
    })

    const timer = setInterval(() => {
      void evaluateAlertRulesNow(getProxyUrl()).catch(() => undefined)
    }, 60_000)

    return () => {
      sub.remove()
      clearInterval(timer)
    }
  }, [router])

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: VERDICT_COLORS.bgCanvas },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="token/[mint]" options={{ headerShown: false }} />
      <Stack.Screen name="activity" options={{ headerShown: false }} />
    </Stack>
  )
}
