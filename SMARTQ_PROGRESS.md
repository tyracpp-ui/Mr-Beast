# SmartQ 2.0 — Architecture & Progress Log

## Backend Architecture: Supabase
SmartQ 2.0 uses **Supabase** as its sole backend for:
- **Authentication** (email/password sessions and role-based access claims)
- **PostgreSQL Database** (relational schema with Row Level Security)
- **Storage** (business branding assets and media)
- **Realtime** (live queue and ticket status updates)

---

## Completed Foundation

### 1. Conditional Supabase Client (`src/lib/supabase.ts`)
- Reads `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (with `VITE_SUPABASE_PUBLISHABLE_KEY` supported as fallback) from Vite environment variables.
- Initializes `supabase` conditionally (`SupabaseClient | null`) and blocks accidental `service_role` / `sb_secret_` frontend keys.
- Runs safely without credentials during initial preview and displays **"Supabase not connected yet"** on the Health/Status page.
- Performs live reachability and key verification against Supabase Auth and REST endpoints without requiring database tables, showing **"Supabase Connected"** when reachable or the sanitized error on failure.
- Never hardcodes credentials and strictly forbids exposing secret keys in frontend code.

### 2. Centralized Service Layer (`src/services/`)
All future backend operations are routed through centralized, strongly typed services:
- `src/services/authService.ts` — Session, user retrieval, sign-in, sign-up, sign-out, and auth state subscriptions.
- `src/services/databaseService.ts` — Typed PostgreSQL query helpers (`selectRows`, `insertRow`, `updateRow`, `deleteRow`) and live `checkBackendHealth()`.
- `src/services/storageService.ts` — File upload, public URL resolution, and file removal.
- `src/services/realtimeService.ts` — PostgreSQL change subscriptions and channel cleanup.
- `src/services/types.ts` — Shared domain interfaces (`UserProfile`, `BusinessRecord`, `QueueRecord`, `QueueTicketRecord`) and `ServiceResult<T>`.
- No mock backend services or fake authentication are included.

### 3. Separated Role Modules & Centralized Routing
- `src/router/AppRouter.tsx` — Centralized public routes (`/`, `/explore`, `/shop/:slug`, `/business-profile/:id`, `/health`, `/auth`) and protected routes (`/account`, `/tokens`, `/orders`, `/business/*`, `/admin/*`), with `/customer/*` redirecting cleanly to `/tokens`.
- `src/router/ProtectedRoute.tsx` — Enforces authentication and role checks (`business_owner` or `admin` for `/business/*`; `admin` only for `/admin/*`).
- `src/modules/landing/` — Public Bhopal discovery homepage with location selector, search, 10 service categories, and live nearby listings.
- `src/modules/explore/` — Public Explore page with 10 categories, Healthcare Hospitals subfilter, progressive Haversine radius filter (`1/3/5/10 km / All`), List/Map toggle, pagination, and SmartQ Hospital Recommendation Ranking.
- `src/modules/businessProfile/` — Public QR-ready business profile (`/shop/:slug`, `/business-profile/:id`, `?source=shop_qr` aware) displaying verified fields, active services, counters, visible reviews, real coordinate map pin, live digital token booking via `book_queue_token`, and an in-stock Product & Menu Catalogue + Cart (`public.products` / `public.orders`) when products are available.
- `src/modules/tokens/` — Customer Live Token Screen (`/tokens`) with active/past tokens, live queue position ahead, dynamic estimated wait time (clearly labeled as an estimate), Now Serving indicator, safe Token QR code (`{ tokenId, businessId, qrSecret }`), self-cancellation via `update_token_status`, Supabase Realtime subscriptions on `queue_tokens` and `businesses`, and browser notifications on `called`/`recalled`.
- `src/modules/orders/` — Customer My Orders & Digital Bills page (`/orders`) with Realtime status updates, payment state visibility (`Pay Later (At Shop)` and `Pay Now (Payment Ready / Sandbox)`), and printable / PDF-downloadable Digital Bills (`DigitalBillModal`).
- `src/modules/business/` — Business Owner Dashboard with sub-routes `/business/queue` (Realtime live queue console, status transition RPCs, expired `no_show_deadline` recovery, QR/manual secret verification), `/business/orders` (product catalogue CRUD + `in_stock` toggle and incoming order fulfillment + payment collection), `/business/setup` (business profile + services + counters CRUD), and `/business/qr` (permanent `/shop/:slug?source=shop_qr` QR code, PNG download, and A4 PDF/print poster).
- `src/modules/admin/` — Role-restricted Admin Governance Dashboard (`/admin/*`) with `/admin/businesses` (Verification Queue approving to `bookable` / rejecting with `public.admin_logs` audit trail), `/admin/import` (Chunked Bulk CSV/JSON Business Importer with sample template, duplicate detection, unique slug generation, dry-run preview table, batched inserts, progress bar, and downloadable failed-rows CSV), and `/admin/analytics` (live Supabase coverage KPIs, locality & ward distribution, and recent `admin_logs`).
- `src/modules/health/` — Backend readiness, client initialization, and live connection verification view.
- `src/modules/auth/` — Mobile-first Email/Password login and signup (`/auth`) supporting Customer or Business Owner registration only.
- `src/modules/account/` — Authenticated Account & Profile page (`/account`) displaying user role from `public.profiles` with Sign Out.

### 4. Discovery, Mapping, Ranking, Queue, Ordering & Import Utilities
- `src/lib/categories.ts` — 10 core service categories and Healthcare/Hospitals matching helpers.
- `src/lib/location.ts` & `src/contexts/LocationContext.tsx` — Permission-based browser GPS, Bhopal locality coordinates, saved `public.profiles` address support, coordinate validation, and Haversine distance calculation.
- `src/lib/ranking.ts` — Deterministic Bayesian review-confidence + distance + service availability + SmartQ booking ranking helper (`SmartQ Recommended` label, never claiming official medical quality).
- `src/lib/queue.ts` — Queue status metadata, ETA calculation (`waiting * duration / activeCounters`), safe QR payload serialization/parsing (`{ tokenId, businessId, qrSecret }` only), `no_show_deadline` helpers, slug generator, and browser notification helper.
- `src/lib/orders.ts` — Order & payment status metadata, currency formatting, and `jsPDF` Digital Bill PDF generation.
- `src/lib/bulkImport.ts` — RFC-4180 CSV & JSON parser, non-blocking chunked validator, duplicate detector (`name + locality`), unique slug allocator, and failed-row CSV report builder.
- `src/lib/i18n.ts` & `src/contexts/LanguageContext.tsx` — Scalable English (`en`) and conversational Hindi (`hi`) dictionary and context (extensible to Marathi and other Indian languages), persisting `preferred_language` in `public.profiles` when authenticated and `localStorage` when logged out.
- `src/lib/voiceAssistant.ts` & `src/components/VoiceAssistantWidget.tsx` — Mobile-friendly SmartQ Voice Assistant drawer using browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition` for `hi-IN` & `en-IN`, plus `speechSynthesis`) with full text-input fallback, connected to real Supabase search, live token lookup, `book_queue_token`, and `update_token_status` with mandatory explicit voice/tap confirmation before mutating queue state.
- `src/components/BhopalServiceMap.tsx`, `src/components/QrCodeImage.tsx`, `src/components/DigitalBillModal.tsx`, `src/components/VoiceAssistantWidget.tsx`.
- `src/services/businessService.ts`, `src/services/queueService.ts`, `src/services/ownerService.ts`, `src/services/orderService.ts`, `src/services/adminService.ts` — Live Supabase queries, RPC calls, and CRUD operations with zero mock data.

### 5. Reusable Responsive Shell & Mobile Bottom Bar (`src/components/`)
- `AppShell.tsx` — Localized mobile-first bottom navigation bar (`Home`, `Explore`, `My Tokens`, `Account`), `English / हिंदी` header language toggle, mobile drawer, desktop sidebar layout, global `VoiceAssistantWidget`, and `print:hidden` navigation chrome for clean Shop QR poster & Digital Bill printing.
- `PageHeader.tsx`, `StatusSurface.tsx`, `LocationSelector.tsx`, `BusinessListCard.tsx`, `QrCodeImage.tsx`, `DigitalBillModal.tsx`, `VoiceAssistantWidget.tsx`, and `ModuleScaffold.tsx`.

---

## Environment Configuration
Add the following variables when connecting to a Supabase project (see `.env.example`):

```env
VITE_SUPABASE_URL="https://your-project-ref.supabase.co"
VITE_SUPABASE_ANON_KEY="your-public-anon-key"
# Optional fallback key format:
# VITE_SUPABASE_PUBLISHABLE_KEY="sb_publishable_..."
```

---

## Phase 10 — Final Mobile-First Visual Polish & UX Refinement (Completed)
- **Blue-Lavender Glassmorphism Design System (`index.html`, `src/index.css`)**: Inter + JetBrains Mono typography, soft cool blue-lavender gradient canvas, translucent frosted-white glass cards (`backdrop-blur`), indigo-violet primary CTAs, and clean A4 print rules (`@media print`).
- **Mobile-First Ergonomics & Zero Overflow**: Minimum `44px` thumb-friendly touch targets across navigation, filters, cards, and action controls; `overflow-x: clip` protection; generous mobile bottom padding (`pb-36`) so page content and CTAs never collide with the fixed bottom nav or floating Voice Assistant launcher.
- **Refined Key Experiences**: Polished Homepage hero ("Find a Shop. Scan a QR. Speak Your Language. Skip the Queue."), 10-category icon cards, "How SmartQ Works" 3-step bilingual visual guide, Digital Boarding Pass Live Token cards with subtle `called`/`recalled` pulse highlight, one-handed mobile Business Queue Console, and A4 print-ready Shop QR Poster.

