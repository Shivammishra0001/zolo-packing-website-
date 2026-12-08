# Zolo Packing web app

The new Zolo Packing storefront: React 19, Vite, Tailwind CSS v4, React Router, Motion and lucide-react.
It reads live products and categories from the existing Zolo API in `../server`.

> **Pack Smart. Grow Faster. Recycle Better.**

## Run it

```bash
cd web
npm install
npm run dev        # http://localhost:5173
```

The dev server forwards `/api` to `http://localhost:5001`. Start the API from the repo root with
`npm run server` to see real products. Without it, product sections show a "Can't reach the server" message
with a retry button (by design: a failed request is never shown as an empty catalog).

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Lint with oxlint |

Set `VITE_API_BASE_URL` (see `.env.example`) to point at an API on another host. Empty means `/api/v1` on the same origin.

## Folder structure

```
web/
├── public/                 static files copied as-is (favicon)
└── src/
    ├── main.tsx            entry: mounts the router
    ├── routes/             every URL in the site (routes/index.tsx)
    ├── pages/              one file per page; a page only arranges sections
    ├── components/
    │   ├── layout/         Header, Footer, RootLayout (shared shell)
    │   ├── sections/       page blocks: Hero, PackagingTypes, ProductGrid…
    │   └── ui/             small reusable pieces: Button, Container, Reveal…
    ├── hooks/              data and behaviour hooks: useApi, useProducts…
    ├── lib/                plain functions: API client, types, utils
    ├── data/               static content: nav links, company info, page copy
    ├── assets/images/      images imported by components (optimised .webp)
    └── styles/index.css    Tailwind import and design tokens (@theme)
```

### Conventions

- **Import with `@/`**: `import { Button } from '@/components/ui/Button'`.
- **Content goes in `data/`**, not inside components. Change a phone number or a menu link in one place.
- **Colours come from the tokens** in `styles/index.css`: `brand-*` (orange), `ink-*` (text and dark
  surfaces), `eco-*` (sustainability only).
- **Money from the API is in paise** (`*Minor` fields). Format it with `formatPaise()`, never by hand.
- **No mock data.** Lists come from the API; loading, error and empty states are always handled.
- **Add a page**: create `pages/NewPage.tsx`, add a route in `routes/index.tsx`, and add a link in
  `data/navigation.ts` if it belongs in the menu.
