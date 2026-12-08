# Zolo admin portal

The staff web app: React 19, Vite, Tailwind CSS v4, React Router 7. It talks only to the admin routes of
`../api` and shares design tokens with the shop through `../../packages/design-tokens`.

## Run it

Start the API first (see `../api/README.md`) and create the first admin:

```bash
cd ../api && ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='12+ characters' npm run admin:create
cd ../admin && npm install && npm run dev     # http://localhost:5174
```

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on :5174, `/api` proxied to :3000 |
| `npm run typecheck` / `npm run lint` | TypeScript / oxlint |
| `npm run build` | Type-check and build to `dist/` |

Environment (see `.env.example`): `VITE_API_BASE_URL` for an API on another host, `VITE_SHOP_URL` for where
`/images/...` product photos are served (the shop on :5173 in development).

## Roles

The sidebar shows only what the signed-in role may use. The API enforces the same permissions on every
request, so hiding a link is never the only protection.

| Role | Screens |
|---|---|
| Admin | All, including Staff & roles and Audit log |
| Catalogue manager | Dashboard (stock), Products & stock |
| Order manager | Dashboard, Orders, Quotes, Customers |
| Support | Dashboard, Orders, Quotes, Customers (read-only) |

Customer accounts are refused at sign-in. Staff accounts are created under **Staff & roles**.

## Folder structure

```
src/
├── main.tsx, routes/      providers and lazy screens, each behind its permission
├── lib/                   api client (X-Client: admin), types, formatting, navigation by permission
├── hooks/                 useQuery, usePaged (cursor "Load more")
├── context/               staff session, theme
├── components/
│   ├── ui/                Button, Field, Kit (PageHeader, Card, Table, badges), Sheet, Status
│   ├── layout/            AdminShell (sidebar / mobile drawer), guards
│   └── SkuPicker, SkuForm
└── pages/                 one file per screen
```

The API client, `useQuery` and the base UI pieces are copied from the storefront for now. Moving them into a
shared package is a follow-up once both apps settle.
