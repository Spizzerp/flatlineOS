# FLAT LINE - Mobile / Solana Seeker Support

## Overview

The frontend is a PWA (Progressive Web App) with Mobile Wallet Adapter (MWA) v2 support for Solana Seeker devices. The approach is **PWA/TWA** — the existing Next.js web app runs natively on mobile via Trusted Web Activity, avoiding a React Native rewrite.

**Status:** MWA + PWA foundation implemented. TWA build + dApp Store submission pending (manual steps).

---

## Architecture

```
┌─────────────────────────────────────────┐
│  Desktop Browser                        │
│  Phantom / Solflare via wallet-adapter  │
└─────────────────────────────────────────┘

┌─────────────────────────────────────────┐
│  Android / Seeker Device                │
│  MWA adapter → Seed Vault / Phantom /   │
│  Solflare Mobile via deep link          │
│  PWA installable via "Add to Home"      │
│  TWA wraps as native Android app        │
└─────────────────────────────────────────┘
```

- **Desktop**: MWA adapter auto-hides (checks `navigator.userAgent` for `/android/i`)
- **Mobile**: MWA adapter appears in wallet list alongside Phantom/Solflare
- **Seeker**: Seed Vault wallet implements MWA protocol — works transparently

---

## Key Files

| File | Purpose |
|------|---------|
| `flatline-frontend/components/ClientApp.tsx` | MWA adapter instantiation + SW registration |
| `flatline-frontend/lib/pyth-pull.ts` | `BrowserWallet` interface, `signAllTransactions` fallback |
| `flatline-frontend/hooks/useTransaction.ts` | Wallet guard logic (signAllTransactions optional) |
| `flatline-frontend/public/manifest.json` | PWA web app manifest |
| `flatline-frontend/public/sw.js` | Minimal navigation-scoped service worker |
| `flatline-frontend/public/android-chrome-192x192.png` | App icon 192x192 |
| `flatline-frontend/public/android-chrome-512x512.png` | App icon 512x512 (+ maskable) |
| `flatline-frontend/public/.well-known/assetlinks.json` | Digital Asset Links for TWA |
| `flatline-frontend/app/layout.tsx` | Manifest link + viewport themeColor |
| `flatline-frontend/lib/utils.ts` | `getExplorerUrl()` — network-aware explorer links |
| `flatline-frontend/lib/constants.ts` | `NETWORK`, `RPC_ENDPOINT` — single source of truth |
| `flatline-frontend/vitest.config.mts` | Vitest config with `@/` alias |
| `flatline-frontend/lib/__tests__/utils.test.ts` | Tests for `getExplorerUrl()` |
| `flatline-frontend/lib/__tests__/pyth-pull.test.ts` | Tests for signing fallback logic |

---

## MWA Integration

### Adapter Configuration

```typescript
// ClientApp.tsx — wallet list
new SolanaMobileWalletAdapter({
  addressSelector: createDefaultAddressSelector(),
  appIdentity: {
    name: 'FLAT-LINE',
    uri: 'https://flatline.fun',
    icon: '/android-chrome-192x192.png',
  },
  authorizationResultCache: createDefaultAuthorizationResultCache(),
  chain: NETWORK === 'mainnet-beta' ? 'solana:mainnet' : 'solana:devnet',
  onWalletNotFound: createDefaultWalletNotFoundHandler(),
})
```

- Uses MWA v2 `chain` parameter (CAIP-2 identifiers), not deprecated `cluster`
- `appIdentity.icon` is resolved relative to `appIdentity.uri`
- Default handlers used for address selection, auth caching, and wallet-not-found

### signAllTransactions Fallback

MWA v2 supports `signAllTransactions`, but some wallets may not. The `BrowserWallet` interface makes it optional:

```typescript
export interface BrowserWallet {
  publicKey: PublicKey
  signTransaction: (tx: VersionedTransaction) => Promise<VersionedTransaction>
  signAllTransactions?: (txs: VersionedTransaction[]) => Promise<VersionedTransaction[]>
}
```

Fallback in `pyth-pull.ts`:
```typescript
if (wallet.signAllTransactions) {
  signedTransactions = await wallet.signAllTransactions(transactions)
} else {
  for (const tx of transactions) {
    signedTransactions.push(await wallet.signTransaction(tx))
  }
}
```

- Batch path: 1 wallet popup for N transactions
- Fallback path: N individual wallet popups
- `useTransaction.ts` guards only require `publicKey` + `signTransaction` (not `signAllTransactions`)

---

## PWA Configuration

### manifest.json
- `display: "standalone"` — no browser chrome when installed
- `orientation: "portrait"` — locked for trading UI
- `theme_color` / `background_color`: `#101112` (dark theme)
- Icons: 192x192, 512x512, 512x512 maskable

### Service Worker (`sw.js`)
Minimal navigation-scoped — no caching (trading data must be fresh):
```javascript
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(clients.claim()))
self.addEventListener('fetch', (event) => {
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request))
  }
})
```

Registered in `ClientApp.tsx` via `useEffect` on mount.

### Layout Metadata (`app/layout.tsx`)
```typescript
export const metadata: Metadata = { manifest: '/manifest.json' }
export const viewport: Viewport = { themeColor: '#101112' }
```

---

## Deployment Pipeline

The full path from code to dApp Store. **Do not skip steps — each depends on the previous.**

```
1. Local test (desktop + ngrok)
2. Push/merge feature branch
3. Deploy to Vercel
4. Verify live PWA (manifest, SW, icons)
5. Bubblewrap TWA build (generates keystore + APK)
6. Update assetlinks.json with real SHA256
7. Redeploy to Vercel (so asset links go live)
8. Test TWA APK on device
9. dApp Store submission
```

---

## Local Testing

### Desktop Regression
```bash
# Terminal 1: Backend
cd services/backend && npm run dev

# Terminal 2: Frontend
cd flatline-frontend && npm run dev

# Open http://localhost:3000
```
- Connect Phantom/Solflare — verify trading still works
- MWA adapter should NOT appear in wallet list (desktop only)
- Check explorer links go to correct cluster
- Chrome DevTools > Application > Manifest — verify manifest loads
- Chrome DevTools > Application > Service Workers — verify `sw.js` registered

### MWA on Android (via ngrok)

MWA only activates on Android Chrome, so expose localhost to your phone:

```bash
# Terminal 3: Tunnel frontend
ngrok http 3000
# Gives you https://abc123.ngrok-free.app
```

On your Android phone:
1. Open the ngrok URL in **Chrome**
2. MWA adapter should appear in wallet list
3. Tap it — deep-links to Phantom Mobile / Solflare Mobile
4. Test open/close position via MWA signing
5. Three-dot menu > "Add to Home Screen" — verify standalone PWA launch

**Note:** If no MWA-compatible wallet is installed on the phone, the default `onWalletNotFound` handler prompts to install one.

### Android Emulator Alternative
```bash
# Requires Android Studio
emulator -avd <your_avd_name>
# Install Phantom Mobile APK on emulator
# Open ngrok URL in Chrome inside emulator
```

---

## TWA / dApp Store Publishing (Manual Steps)

These steps happen **after** deploying the PWA to Vercel:

### 1. Verify PWA on Vercel
- `https://flatline.fun/manifest.json` accessible
- Chrome DevTools > Application > Manifest shows valid manifest
- Lighthouse PWA audit passes installability

### 2. Bubblewrap TWA Build
```bash
npm install -g @nicolo-ribaudo/bubblewrap
mkdir -p publishing/twa && cd publishing/twa
bubblewrap init --manifest https://flatline.fun/manifest.json
# Configure: package name "fun.flatline.twa", theme #101112
bubblewrap build
# Outputs: app-release-signed.apk + android.keystore
```

### 3. Update Digital Asset Links
```bash
keytool -list -v -keystore android.keystore  # Get SHA256 fingerprint
```
Replace `TODO:REPLACE_WITH_KEYSTORE_SHA256` in `public/.well-known/assetlinks.json` with real fingerprint. Redeploy.

### 4. dApp Store Submission
- Install CLI: `npm install -g @solana-mobile/dapp-store-cli`
- Prepare assets: 512x512 icon, 1200x600 banner, 4+ screenshots (1080px+)
- Publisher portal: [publish.solanamobile.com](https://publish.solanamobile.com)
- Use a **NEW signing key** (not reused from Google Play)
- Review takes 2-5 business days

---

## Testing

### Run Tests
```bash
cd flatline-frontend
npm run test           # vitest run (8 tests)
npm run test:watch     # vitest watch mode
```

### Test Coverage
- `getExplorerUrl()` — devnet, mainnet-beta, testnet URL generation
- `BrowserWallet` — with/without `signAllTransactions`
- Signing fallback — batch vs sequential paths

### Manual Testing Checklist

**Desktop Regression:**
- [ ] Phantom connects and signs
- [ ] Solflare connects and signs
- [ ] MWA adapter does NOT appear on desktop
- [ ] Explorer links use correct network cluster param

**Mobile (Android device/emulator):**
- [ ] MWA wallet appears in wallet selection
- [ ] Connect via MWA to Phantom/Solflare Mobile
- [ ] Wallet approval shows "FLAT-LINE" identity with icon
- [ ] Open/close position works
- [ ] "Add to Home Screen" prompt appears in Chrome
- [ ] Installed PWA launches standalone (no browser chrome)

**TWA (after Bubblewrap build):**
- [ ] `adb install app-release-signed.apk`
- [ ] App launches fullscreen (no Chrome URL bar)
- [ ] `assetlinks.json` returns valid JSON
- [ ] Trading + MWA work from within TWA

---

## Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| `@solana-mobile/wallet-adapter-mobile` | ^2.2.5 | MWA v2 adapter |
| `vitest` | ^4.0.18 | Test runner |

---

## Important Notes

- **MWA is Android-only** — iOS Safari is not supported. The adapter returns `WalletReadyState.Unsupported` on non-Android.
- **Seeker Seed Vault** implements MWA — no special code needed, works transparently.
- **`chain` vs `cluster`** — Always use `chain` with CAIP-2 identifiers (`solana:mainnet`, `solana:devnet`). The `cluster` param is deprecated in MWA v2.
- **Auto-connect** works via cached auth tokens. First-time authorization requires user gesture (popup blocker safe).
- **Icon path** in `appIdentity.icon` is relative to `appIdentity.uri` — use absolute path from web root.
- **Keystore security** — the TWA signing keystore must be kept secure. Losing it prevents dApp Store updates.
