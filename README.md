# Come Dine With Me 🍽️

A Hebrew-language social dining app inspired by the TV show. Groups of friends take turns hosting dinner parties, rate each other, and compete for the best score.

**Live:** [comedinewithme-d1fd3.web.app](https://comedinewithme-d1fd3.web.app)

---

## What it does

- Create or join a group with an invite code
- Run a lottery to randomly assign hosting order
- Each host sets a date, uploads a menu, and hosts dinner
- Members rate food, ambiance, and hospitality (1–10)
- Scores are revealed dramatically one by one
- Full group chat and social feed between friends

Supports **couples and triples** as a single competing unit — one event, shared score.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + TypeScript |
| Build tool | Vite |
| Backend / DB | Firebase Firestore (real-time) |
| Auth | Firebase Authentication |
| Hosting | Firebase Hosting |
| Styling | Pure CSS (no UI library) |

---

## Architecture highlights

### Real-time without a backend
All live updates use Firestore `onSnapshot` listeners — no polling, no WebSockets to manage. The app reacts instantly to changes from any user. Listeners are wired in `App.tsx` and cascade down as props.

### No server, no Storage, no Blaze plan
Photos are compressed client-side using the **Canvas API** (crop → 120×120px JPEG → base64) and stored directly in Firestore documents. Avoids Firebase Storage entirely, keeping the project on the free Spark plan.

### Security via Firestore Rules
There's no backend API layer. All authorization logic lives in `firestore.rules` — users can only write to their own documents, group members can only access their group's data.

### Complex data modeling in a NoSQL DB
- Events are stored with composite IDs (`groupId_orderIndex`) for efficient querying
- Couples/triples are stored as flat `string[]` in Firestore and chunked client-side via `getUnitChunks()`
- Denormalized `memberNames` on group documents avoids extra reads when rendering lists

### Hebrew RTL — no library
Full right-to-left layout with `direction: rtl` on `body`. All CSS written from scratch using custom properties (`--accent`, `--gold`, `--bg`, etc.) — no Tailwind, no MUI, no component library.

### Auth pattern
Users register with a username only. Internally stored as `${username}@comedinewithme.local` for Firebase Auth — users never see or type an email address.

### Environment-based config
Firebase credentials are kept out of source control via Vite env vars (`VITE_FIREBASE_*` in `.env.local`). The public repo contains no secrets.

---

## Project structure

```
src/
├── App.tsx                    # Auth gates, Firestore listeners, main shell
├── firebase.ts                # Firebase init (reads from env vars)
├── types.ts                   # All shared types + constants
├── index.css                  # All styles (custom properties + RTL)
├── components/
│   ├── AuthPage.tsx           # Login / register
│   ├── GroupPage.tsx          # 7-tab group view
│   ├── GroupSetup.tsx         # Create group / join by invite code
│   ├── FeedPage.tsx           # Social feed
│   ├── SearchPage.tsx         # User search + open groups
│   ├── ProfilePage.tsx        # User profile
│   └── tabs/
│       ├── OverviewTab.tsx    # Members, lottery, photo upload
│       ├── ScheduleTab.tsx    # Availability calendar + conflict system
│       ├── MenuTab.tsx        # Menu upload + reveal countdown
│       ├── ScoresTab.tsx      # Ratings input + results reveal
│       ├── ChatTab.tsx        # Real-time group chat
│       ├── AdminTab.tsx       # Group management (creator only)
│       └── RulesTab.tsx       # Game rules
scripts/
├── cleanupAll.mjs             # Dev reset — wipes all Firestore + Auth
└── seedSimulation.mjs         # Seeds test data
```

---

## Running locally

```bash
npm install
# Create .env.local with your Firebase config (see .env.local.example if present)
npm run dev          # → localhost:5173
npm run build        # tsc + vite build
firebase deploy      # Deploy to Firebase Hosting
```

---

## Interview talking points

- **Real-time architecture** — how `onSnapshot` works vs REST polling, listener lifecycle and cleanup
- **Client-side image processing** — Canvas API crop/compress pipeline, why base64 in Firestore instead of Storage
- **Firestore data modeling** — denormalization tradeoffs, composite document IDs, flat array storage for variable-size units
- **Security without a backend** — Firestore Rules as the authorization layer
- **Auth UX** — abstracting Firebase's email requirement behind a username-only interface
- **RTL layout** — CSS logical properties, bidirectional text considerations
