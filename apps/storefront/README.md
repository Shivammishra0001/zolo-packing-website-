# Zolo Packing storefront

The customer app for web and Android: React 19, Vite, Tailwind CSS v4, React Router 7 and lucide-react,
wrapped for Android with Capacitor. It talks only to the new API in `../api`.

> **Pack Smart. Grow Faster. Recycle Better.**

## Run it

Start the API first (see `../api/README.md`), then:

```bash
npm install
npm run dev        # http://localhost:5173, /api is proxied to http://localhost:3000
```

Without the API, screens show a "Can't reach the server" error with a retry button. A failed request is
never shown as an empty list.

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run typecheck` | TypeScript only |
| `npm run build` | Type-check and build to `dist/` |
| `npm run lint` | Lint with oxlint |
| `npm run preview` | Serve the production build locally |
| `npm run android:sync` | Build and copy `dist/` into the Android project |
| `npm run android:open` | Open the Android project in Android Studio |

## Folder structure

```
src/
├── main.tsx              providers: theme → auth → cart → router
├── routes/index.tsx      every URL, lazy-loaded; private routes wrapped in RequireAuth
├── styles/index.css      design tokens (light + dark) mapped to Tailwind classes
├── lib/                  api client, types, formatting, platform detection — no React
├── hooks/useQuery.ts     GET with loading / error / success states
├── context/              theme, auth session, server cart
├── components/
│   ├── ui/               small reusable pieces: Button, Field, Chip, Sheet, Status, Price…
│   ├── layout/           AppShell (header, desktop nav, floating bottom tabs), RequireAuth
│   └── sections/         product cards and grid, order status, totals, address form
├── pages/                one file per screen
└── data/site.ts          contact details shown in the app
public/images/products/   product photos used by the development seed
android/                  Capacitor Android project (generated, then committed)
```

Rules of thumb: a page composes sections, a section composes ui pieces, and only `lib/api.ts` calls `fetch`.

## Design tokens

Colours come from CSS variables in `src/styles/index.css`, switched by `data-theme` on `<html>`. Use the
semantic classes, never raw hex: `bg-page`, `bg-surface`, `bg-surface-2`, `text-ink`, `text-muted`,
`border-line`, `bg-accent` / `text-on-accent` (lime `#7CED59`), `bg-nav` / `text-on-nav`, `text-error`.
The theme follows the system setting until the user picks one on the Profile screen.

## Accounts

- **Personal or business.** Sign-up asks "I'm buying for myself / a business". Business accounts add a company
  name and an optional GSTIN (format checked here, state code and check character checked by the API), and
  the profile shows the company.
- **Bulk quotes** (`/quotes`): any signed-in buyer can request a quote, also from a product page. When Zolo
  replies, the buyer accepts the latest version, picks an address in the quoted PIN code, and pays like any
  other order.
- **Staff accounts** see a note on their profile pointing to the admin portal (`VITE_ADMIN_URL`).

## Sign-in

- **Web:** the access token lives in memory; the refresh token is an HttpOnly, SameSite=Strict cookie
  scoped to `/api/v1/auth`, so scripts on the page can't read it.
- **Android:** cookies don't cross origins, so the API returns the refresh token in the body. It is kept in
  memory only for now, which means the app asks the user to sign in again after it is closed. Secure
  storage (Android Keystore) is the next step.

## Android

```bash
VITE_API_BASE_URL=https://<api-host>/api/v1 npm run android:sync
npm run android:open      # build and run from Android Studio
```

App id `com.zolopacking.app`, name "Zolo Packing". A signed release APK needs the Android SDK and a
keystore; neither is in this repo, and keystore files are git-ignored. The **Get the app** page only
offers a download once a release is published through the API (`GET /api/v1/releases/android`);
until then it says the app is not available yet.
