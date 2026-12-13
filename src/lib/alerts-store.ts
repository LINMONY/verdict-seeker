import { useStore } from '@nanostores/react'
import {
  AndroidImportance,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications'
import { atom } from 'nanostores'
import { Platform } from 'react-native'
import { createMMKV } from 'react-native-mmkv'
import { DEFAULT_PROXY_URL, formatCompactUsd, formatUsdPrice, verdictApi } from './verdict-api'

const storage = createMMKV({ id: 'verdict-seeker-alerts' })
const ALERTS_KEY = 'verdict:alerts:v1'
const WATCHLIST_KEY = 'verdict:recent-scans:v1'
const PROXY_URL_KEY = 'verdict:proxy-url:v1'

export const $proxyUrl = atom<string>(storage.getString(PROXY_URL_KEY) || DEFAULT_PROXY_URL)

export function useProxyUrl(): string {
  return useStore($proxyUrl)
}

export type AlertMetric = 'price_above' | 'price_below' | 'liquidity_below'

export interface PocketAlertRule {
  id: string
  mint: string
  symbol: string
  name: string
  metric: AlertMetric
  threshold: number
  enabled: boolean
  lastTriggeredAt: string | null
  createdAt: string
}

export interface RecentScanItem {
  mint: string
  symbol: string
  name: string
  imageUrl?: string | null
  verdict: 'CLEAN' | 'CAUTION' | 'HIGH RISK'
  riskScore: number
  priceUsd: number
  isRwa: boolean
  scannedAt: string
}

let notificationsConfigured = false

export async function ensureAndroidNotificationChannel(): Promise<boolean> {
  if (!notificationsConfigured) {
    setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    })
    notificationsConfigured = true
  }

  if (Platform.OS === 'android') {
    await setNotificationChannelAsync('verdict-alerts', {
      name: 'Verdict Price & Liquidity Alerts',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 180, 100, 180],
      lightColor: '#0052FF',
      enableVibrate: true,
    })
  }

  const current = await getPermissionsAsync()
  if (current.granted) return true
  const req = await requestPermissionsAsync()
  return req.granted
}

export function getProxyUrl(): string {
  return $proxyUrl.get()
}

export function setProxyUrl(url: string): string {
  const clean = url.trim().replace(/\/+$/, '') || DEFAULT_PROXY_URL
  storage.set(PROXY_URL_KEY, clean)
  $proxyUrl.set(clean)
  return clean
}

export function loadAlerts(): PocketAlertRule[] {
  try {
    const raw = storage.getString(ALERTS_KEY)
    if (!raw) return defaultStarterAlerts()
    const parsed = JSON.parse(raw) as PocketAlertRule[]
    return Array.isArray(parsed) ? parsed : defaultStarterAlerts()
  } catch {
    return defaultStarterAlerts()
  }
}

export function saveAlerts(rules: PocketAlertRule[]): void {
  storage.set(ALERTS_KEY, JSON.stringify(rules))
}

function defaultStarterAlerts(): PocketAlertRule[] {
  const seeded: PocketAlertRule[] = [
    {
      id: 'seed-sol-above',
      mint: 'So11111111111111111111111111111111111111112',
      symbol: 'SOL',
      name: 'Wrapped SOL',
      metric: 'price_above',
      threshold: 200,
      enabled: true,
      lastTriggeredAt: null,
      createdAt: new Date().toISOString(),
    },
    {
      id: 'seed-jup-liq',
      mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
      symbol: 'JUP',
      name: 'Jupiter',
      metric: 'liquidity_below',
      threshold: 250000,
      enabled: true,
      lastTriggeredAt: null,
      createdAt: new Date().toISOString(),
    },
  ]
  saveAlerts(seeded)
  return seeded
}

export function loadRecentScans(): RecentScanItem[] {
  try {
    const raw = storage.getString(WATCHLIST_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as RecentScanItem[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function recordRecentScan(item: RecentScanItem): RecentScanItem[] {
  const existing = loadRecentScans().filter((r) => r.mint !== item.mint)
  const next = [item, ...existing].slice(0, 12)
  storage.set(WATCHLIST_KEY, JSON.stringify(next))
  return next
}

export function formatAlertCondition(rule: PocketAlertRule): string {
  if (rule.metric === 'price_above') {
    return `Price crosses above ${formatUsdPrice(rule.threshold)}`
  }
  if (rule.metric === 'price_below') {
    return `Price drops below ${formatUsdPrice(rule.threshold)}`
  }
  return `Pool depth drops below ${formatCompactUsd(rule.threshold)}`
}

export async function fireLocalAlertNotification({
  title,
  body,
  mint,
}: {
  title: string
  body: string
  mint: string
}): Promise<void> {
  const granted = await ensureAndroidNotificationChannel()
  if (!granted) {
    throw new Error('Notification permission denied in Android settings.')
  }
  await scheduleNotificationAsync({
    content: {
      title,
      body,
      data: { mint },
      ...(Platform.OS === 'android' ? { channelId: 'verdict-alerts' } : {}),
    },
    trigger: null,
  })
}

export async function evaluateAlertRulesNow(proxyUrl: string): Promise<{
  checkedCount: number
  triggeredCount: number
  updatedRules: PocketAlertRule[]
}> {
  const rules = loadAlerts()
  const active = rules.filter((r) => r.enabled)
  if (active.length === 0) {
    return { checkedCount: 0, triggeredCount: 0, updatedRules: rules }
  }

  const uniqueMints = Array.from(new Set(active.map((r) => r.mint)))
  const valuations = await verdictApi.getPortfolioValuation(proxyUrl, uniqueMints)
  const byMint = new Map(valuations.tokens.map((t) => [t.mint, t]))

  let triggeredCount = 0
  const nextRules = [...rules]

  for (let i = 0; i < nextRules.length; i++) {
    const rule = nextRules[i]
    if (!rule.enabled) continue
    const live = byMint.get(rule.mint)
    if (!live) continue

    const isTriggered =
      (rule.metric === 'price_above' && live.priceUsd >= rule.threshold) ||
      (rule.metric === 'price_below' && live.priceUsd > 0 && live.priceUsd <= rule.threshold) ||
      (rule.metric === 'liquidity_below' && live.reserveUsd > 0 && live.reserveUsd <= rule.threshold)

    if (isTriggered) {
      const lastMs = rule.lastTriggeredAt ? Date.parse(rule.lastTriggeredAt) : 0
      if (Date.now() - lastMs > 15 * 60 * 1000) {
        triggeredCount++
        nextRules[i] = { ...rule, lastTriggeredAt: new Date().toISOString() }
        const bodyText =
          rule.metric === 'liquidity_below'
            ? `${rule.symbol} pool liquidity hit ${formatCompactUsd(live.reserveUsd)}, below ${formatCompactUsd(rule.threshold)}.`
            : `${rule.symbol} reached ${formatUsdPrice(live.priceUsd)}, crossing target ${formatUsdPrice(rule.threshold)}.`

        await fireLocalAlertNotification({
          title: `Verdict Alert: ${rule.symbol}`,
          body: bodyText,
          mint: rule.mint,
        }).catch(() => undefined)
      }
    }
  }

  if (triggeredCount > 0) {
    saveAlerts(nextRules)
  }

  return { checkedCount: active.length, triggeredCount, updatedRules: nextRules }
}
