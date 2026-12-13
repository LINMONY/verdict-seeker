# Verdict — Seeker Design System (`DESIGN.md`)

Anchored to Swiss fintech restraint (`Coinbase`, `Revolut`, `Expo`), OLED legibility, and Android Material 3 interaction rules.

## Visual World
- Mode: Operate (mobile preflight & live radar utility)
- Theme: Obsidian OLED Dark (`#09090B`) — zero generic dark-navy purple/cyan slop, zero glassmorphism blurs, zero gradient text
- Accent: Electric Cobalt (`#0052FF`) as single primary interactive voltage; semantic status strictly paired with vector icons & text labels (`CLEAN`, `CAUTION`, `HIGH RISK`)

## Color Tokens
- `bgCanvas`: `#09090B`
- `bgSurface`: `#111318` (1px hairline border `#22252E`, no neon border glow)
- `bgElevated`: `#1A1D24`
- `borderHairline`: `#22252E`
- `borderStrong`: `#323746`
- `textPrimary`: `#F9FAFB`
- `textSecondary`: `#9CA3AF`
- `textMuted`: `#71717A`
- `accent`: `#0052FF` (`accentPressed`: `#003ECC`, `accentTint`: `rgba(0, 82, 255, 0.14)`)
- `semanticSafe`: `#10B981` (`rgba(16, 185, 129, 0.12)`)
- `semanticWarn`: `#F59E0B` (`rgba(245, 158, 11, 0.12)`)
- `semanticDanger`: `#EF4444` (`rgba(239, 68, 68, 0.12)`)

## Typography
- Primary UI: `Inter` (`Inter_400Regular`, `Inter_500Medium`, `Inter_600SemiBold`, `Inter_700Bold`)
- Tabular Data & Addresses: `JetBrains Mono` (`JetBrainsMono_400Regular`, `JetBrainsMono_500Medium`, `JetBrainsMono_600SemiBold`)
- Numeric rules: `fontVariant: ['tabular-nums']` on every price, delta, liquidity figure, and holder share

## Mobile Ergonomics
- Touch targets >= `48dp` x `48dp` with >= `8dp` gap
- 3 top-level destinations in bottom bar (`Scan`, `Radar`, `Wallet`)
- Safe-area top status + bottom navigation insets respected on every screen
- Crisp `lucide-react-native` SVG icons (`1.75px` stroke) — zero emoji icons, zero eyebrow kickers above titles
