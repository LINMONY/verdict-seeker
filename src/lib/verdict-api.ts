export type RiskVerdict = 'CLEAN' | 'CAUTION' | 'HIGH RISK'

export interface RiskCheckItem {
  id: string
  label: string
  detail: string
  status: 'pass' | 'warn' | 'fail' | 'info'
}

export interface TokenPoolSummary {
  address: string
  name: string
  dexName: string
  priceUsd: number
  reserveUsd: number
  volume24hUsd: number
  priceChange24hPct: number | null
  createdAt: string | null
  ageDays: number | null
  buys24h: number
  sells24h: number
}

export interface TokenHolderItem {
  rank: number
  address: string
  label: string | null
  percentage: number
  valueUsd: number | null
}

export interface OhlcvCandle {
  ts: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface TokenPreflightDossier {
  mint: string
  name: string
  symbol: string
  imageUrl: string | null
  coingeckoCoinId: string | null
  isRwa: boolean
  priceUsd: number
  referencePriceUsd: number | null
  rwaSpreadBps: number | null
  fdvUsd: number | null
  marketCapUsd: number | null
  volume24hUsd: number
  totalReserveUsd: number
  priceChange24hPct: number | null
  gtScore: number | null
  gtScoreDetails: Record<string, number> | null
  holdersCount: number | null
  top10Pct: number | null
  devHoldingPct: number | null
  mintAuthority: 'revoked' | 'active' | 'unknown'
  freezeAuthority: 'revoked' | 'active' | 'unknown'
  mintAuthorityAddress: string | null
  freezeAuthorityAddress: string | null
  isHoneypot: boolean | null
  verdict: RiskVerdict
  riskScore: number
  summaryLine: string
  checks: RiskCheckItem[]
  topPool: TokenPoolSummary | null
  pools: TokenPoolSummary[]
  topHolders: TokenHolderItem[]
  candles: OhlcvCandle[]
  websites: string[]
  twitterHandle: string | null
  fetchedAt: string
  attribution: string
}

export interface MarketTokenRow {
  mint: string
  poolAddress: string
  name: string
  symbol: string
  imageUrl: string | null
  priceUsd: number
  referencePriceUsd: number | null
  rwaSpreadBps: number | null
  change24hPct: number | null
  volume24hUsd: number
  reserveUsd: number
  buys24h: number
  sells24h: number
  isRwa: boolean
  tag: string
}

export interface PortfolioTokenValuation {
  mint: string
  name: string
  symbol: string
  imageUrl: string | null
  priceUsd: number
  volume24hUsd: number
  reserveUsd: number
  lowLiquidityFlag: boolean
}

export const DEFAULT_PROXY_URL =
  process.env.EXPO_PUBLIC_PROXY_URL?.trim() || 'https://verdict-seeker.vercel.app'

const SOLANA_MINT_RE = /\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/g

export function isValidSolanaMint(value: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value.trim())
}

/**
 * Extracts a Solana Base58 mint from raw addresses, solana: URIs,
 * or explorer / DEX QR URLs (Solscan, Birdeye, Jupiter, DexScreener, Pump.fun).
 */
export function extractSolanaMintFromQrOrText(rawInput: string): string | null {
  const trimmed = rawInput.trim()
  if (!trimmed) return null

  if (isValidSolanaMint(trimmed)) {
    return trimmed
  }

  // Handle Solana Pay URIs with spl-token parameter (e.g. solana:<recipient>?spl-token=<mint>)
  const splTokenMatch = trimmed.match(/spl-token=([1-9A-HJ-NP-Za-km-z]{32,44})/i)
  if (splTokenMatch?.[1] && isValidSolanaMint(splTokenMatch[1])) {
    return splTokenMatch[1]
  }

  // Handle Jupiter swap pairs (e.g. So111...-JUPyiw...) -> prefer second non-SOL token if present
  const matches = Array.from(trimmed.matchAll(SOLANA_MINT_RE)).map((m) => m[1])
  if (matches.length === 0) return null
  if (matches.length > 1) {
    const nonWrappedSol = matches.find(
      (m) => m !== 'So11111111111111111111111111111111111111112',
    )
    if (nonWrappedSol) return nonWrappedSol
  }
  return matches[0]
}

export function formatUsdPrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00'
  if (price >= 1000) return `$${price.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
  if (price >= 1) return `$${price.toFixed(2)}`
  if (price >= 0.01) return `$${price.toFixed(4)}`
  if (price >= 0.0001) return `$${price.toFixed(6)}`
  return `$${price.toPrecision(3)}`
}

export function formatCompactUsd(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value <= 0) return '$0'
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`
  return `$${value.toFixed(0)}`
}

export function formatSignedPct(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return '0.00%'
  const sign = pct > 0 ? '+' : ''
  return `${sign}${pct.toFixed(2)}%`
}

export const QUICK_PRESET_TOKENS = [
  {
    symbol: 'SOL',
    label: 'SOL',
    mint: 'So11111111111111111111111111111111111111112',
    kind: 'Core',
  },
  {
    symbol: 'JUP',
    label: 'JUP',
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    kind: 'Core',
  },
  {
    symbol: 'SKR',
    label: 'SKR',
    mint: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3',
    kind: 'Seeker',
  },
  {
    symbol: 'NVDAx',
    label: 'NVDAx RWA',
    mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
    kind: 'Stock',
  },
  {
    symbol: 'BONK',
    label: 'BONK',
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    kind: 'Meme',
  },
] as const

export interface ProxyHealthResponse {
  ok: boolean
  service: string
  attribution: string
  hasKeyConfigured: boolean
  timestamp: string
}

async function fetchJson<T>(baseUrl: string, path: string): Promise<T> {
  const cleanBase = baseUrl.replace(/\/+$/, '')
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 12_000)

  try {
    const res = await fetch(`${cleanBase}${path}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string }
      throw new Error(err.error || `Proxy error ${res.status}`)
    }
    return (await res.json()) as T
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Market proxy timed out after 12s. Check connection or proxy URL.')
    }
    throw err
  } finally {
    clearTimeout(timeoutId)
  }
}

export const verdictApi = {
  checkHealth: (baseUrl: string) => fetchJson<ProxyHealthResponse>(baseUrl, '/api/health'),
  getTokenPreflight: (baseUrl: string, mint: string) =>
    fetchJson<TokenPreflightDossier>(baseUrl, `/api/token/${encodeURIComponent(mint.trim())}`),
  getOhlcv: (baseUrl: string, pool: string, tf: 'minute' | 'hour' | 'day') =>
    fetchJson<{ candles: OhlcvCandle[] }>(
      baseUrl,
      `/api/ohlcv/${encodeURIComponent(pool)}?tf=${tf}&limit=48`,
    ),
  getMarketFeed: (baseUrl: string, tab: 'trending' | 'rwa' | 'ecosystem') =>
    fetchJson<{ rows: MarketTokenRow[]; attribution: string }>(baseUrl, `/api/market?tab=${tab}`),
  searchTokens: (baseUrl: string, query: string) =>
    fetchJson<{ rows: MarketTokenRow[]; attribution: string }>(
      baseUrl,
      `/api/search?q=${encodeURIComponent(query.trim())}`,
    ),
  getPortfolioValuation: (baseUrl: string, mints: string[]) =>
    fetchJson<{ tokens: PortfolioTokenValuation[]; attribution: string }>(
      baseUrl,
      `/api/portfolio?mints=${encodeURIComponent(mints.join(','))}`,
    ),
}
