# Verdict

Native Android preflight scanner, tokenized stock spread tracker, and local alert radar built for **Solana Mobile Seeker** with **CoinGecko API**.

Scan a QR code, tap a copied mint address, or inspect wallet holdings before signing a transaction. Verdict combines live CoinGecko Onchain security telemetry with direct Solana RPC authority checks, touch-scrub OHLCV pool charts, local Android notifications, and Mobile Wallet Adapter on-chain Memo attestations.

## Architecture

- **Mobile app**: `verdict-seeker` built from the official `solana-mobile/templates/mobile/expo-kit-wallet` Expo React Native template
- **Backend proxy**: `verdict-proxy` on Next.js 15 keeping `COINGECKO_API_KEY` strictly server-side, never bundled inside the Android APK

## How CoinGecko API is Used

All requests route through `verdict-proxy` over HTTPS with server-side caching and proper attribution.

| Feature | CoinGecko Endpoint | Purpose |
| --- | --- | --- |
| Token preflight dossier | `/onchain/networks/solana/tokens/{mint}` and `/info` | Price, 24h volume, total pool liquidity, honeypot status, deployer share, and GeckoTerminal trust score |
| Holder concentration | `/onchain/networks/solana/tokens/{mint}/top_holders` | Top wallet distribution and top-10 concentration checks |
| Liquidity venues and order flow | `/onchain/networks/solana/tokens/{mint}/pools` | Deepest Solana DEX pools, pool age, and 24h buy/sell pressure |
| Interactive scrub chart | `/onchain/networks/solana/pools/{pool}/ohlcv/{tf}` | Native touch-scrub 1H, 24H, and 7D price history |
| Tokenized stock parity | `/simple/price` + on-chain pool price | Spread in basis points for xStocks and RWA tokens on Solana |
| Live discovery radar | `/onchain/networks/solana/trending_pools`, `/onchain/search/pools`, `/onchain/networks/solana/tokens/multi/{mints}` | Trending pools, RWA stocks, Solana Core movers, and batch wallet valuation |

## How Solana Mobile is Used

- **Mobile Wallet Adapter**: Connect, disconnect, Sign In With Solana, off-chain message signing, and on-chain Memo preflight attestations via `@wallet-ui/react-native-kit` and `@solana/kit`
- **Seeker Identity**: Resolves primary `.skr` domains with `@solana-mobile/skr-domain` and displays a verified Seeker SGT badge via `@solana-mobile/skr-genesis-token`
- **Native Android Hardware**: Camera QR scanner with flashlight toggle via `expo-camera`, haptic feedback via `expo-haptics`, clipboard mint detection via `expo-clipboard`, and local Android push alerts via `expo-notifications`
- **Devnet and Mainnet ready**: Switch clusters inside the Wallet tab and request a Devnet SOL faucet airdrop to test on-chain Memo signing immediately with Fake Wallet or Seed Vault

## Quick Start

1. Deploy `verdict-proxy` with your `COINGECKO_API_KEY` set in environment variables.
2. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_PROXY_URL` to your deployed proxy URL.

```bash
cp .env.example .env
npm install
npm test
npx tsc --noEmit
npm run lint:check
```

3. Generate Android native project and assemble a release APK:

```bash
npx expo prebuild -p android
cd android
./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64
```

4. Install on an Android phone or Seeker device alongside Fake Wallet or a Solana MWA wallet:

```bash
adb install -r android/app/build/outputs/apk/release/app-release.apk
```

## Security

`COINGECKO_API_KEY` is never read, referenced, or bundled into `verdict-seeker`. You can also switch the proxy URL at runtime from the Wallet tab server icon and run a live health check.

## Attribution

Data provided by [CoinGecko API](https://www.coingecko.com/en/api) & [GeckoTerminal](https://www.geckoterminal.com).
