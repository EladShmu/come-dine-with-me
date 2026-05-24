# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Start Vite dev server → localhost:5173
npm run build        # tsc + vite build → dist/
firebase deploy --only hosting           # Deploy frontend
firebase deploy --only firestore:rules   # Deploy Firestore rules
firebase deploy                          # Deploy everything
node scripts/cleanupAll.mjs             # Wipe ALL Firestore data + Auth users (dev reset)
```

Active Firebase project: `comedinewithme-d1fd3` (set via `firebase use`). No test runner configured.

## Firebase Setup

Config lives in `src/firebase.ts`. Requires:

- **Authentication** — Email/Password provider enabled
- **Firestore** — region `europe-west1`, rules in `firestore.rules`
- **Hosting** — configured in `firebase.json`
- **Storage** — NOT used. Photos stored as base64 strings in Firestore (avoids Blaze plan requirement)

Auth uses `${username}@comedinewithme.local` as the internal email — users only see/type a username.

## Architecture

### App shell & navigation (App.tsx)

Three-layer rendering model:

1. **Auth/setup gates** — evaluated top-to-bottom before the main shell renders:
   - `authLoading` → spinner
   - `!authUser` → `AuthPage`
   - `!userData` → spinner
   - `userData.dietary === undefined` → `ProfileSetupPage` (post-registration; sets avatar, bio, foodNotes, dietary, usernameLower in one shot)
   - `showSetup || inviteCode` → `GroupSetup`

2. **Main shell** — header + `<main className="main-content">` + fixed bottom nav
   - Bottom nav: Feed (`FeedPage`) / Groups (`GroupPage`) / Search (`SearchPage`)
   - Avatar button in header → `ProfilePage` (full page, not overlay; controlled by `showProfile` state)
   - `mainTab: 'feed' | 'groups' | 'search'` state in App.tsx

3. **Firestore listeners** (all in App.tsx via `onSnapshot`):
   - `users/{uid}` — own user doc
   - `groups/{selectedGroupId}` — selected group
   - `events` filtered by `groupId == selectedGroupId`
   - Per-member `users/{uid}` for each group member
   - Chat messages live inside `ChatTab` as a subcollection listener

`inviteCode` is `useState` (not a const) so it can be cleared after joining — prevents re-render loop before Firestore updates `userData.groups`.

### Data model

```text
users/{uid}                        — UserData
groups/{groupId}                   — GroupData
events/{groupId}_{orderIndex}      — EventData (created in batch at lottery)
groups/{groupId}/messages/{msgId}  — ChatMessage subcollection
posts/{postId}                     — Post (global social feed)
```

**UserData** key fields: `username`, `usernameLower` (for prefix search), `avatar` (emoji char), `bio`, `foodNotes`, `dietary: DietaryTag[]`, `friends: string[]`, `friendRequests: string[]`, `groups: string[]`

**GroupData** key fields:

- `inviteCode` (6-char string, not doc ID), `status` (forming/active/completed), `isOpen`, `isLocked`
- `members[]`, `memberNames{}`, `hostingOrder[]`
- `units?: string[]` — **flat array** e.g. `[uid1a, uid1b, uid2a, uid2b]`; use `getUnitChunks(groupData)` from `types.ts` to get `string[][]`
- `unitNames?: Record<string, string>` — keyed by `unit[0]` uid, optional custom group name (e.g. "Team Ronen")
- `unitPhotos?: Record<string, string>` — keyed by `unit[0]` uid, base64 JPEG string (120×120px, ~10KB)
- `sharedAvailability?: Record<string, string[]>` — uid → ISO date array, single shared calendar across all events
- `revealIndex`, `resultsRevealed`, `joinRequests?: string[]`, `seenLottery?: string[]`
- `menuEnabled?: boolean`, `reorderNote?: string`

**EventData** key fields:

- `id = ${groupId}_${orderIndex}`, `hostUid`, `hostUnit?: string[]`
- `status: EventStatus` (`scheduling | date_confirmed | menu_uploaded | completed`)
- `confirmedDate: string | null`, `conflicts?: string[]` — UIDs who flagged they can't make the confirmed date
- `availability: Record<uid, string[]>` — legacy per-event field (group now uses `sharedAvailability`)
- `ratings: Record<uid, Rating>`, `menu: MenuItem[] | null`, `invitation?: Invitation`
- `menuRevealDays?: 0 | 1 | 3 | 7`

### Group lifecycle

```text
forming → (lottery) → active → (all events rated + revealed) → completed
```

Lottery (`OverviewTab`) writes `hostingOrder + status:active + isLocked:true` then batch-creates one `EventData` per host unit. For couples/triples, one event per unit (not per person); `hostUid = unit[0]`, `hostUnit = full unit array`.

**Join paths:**
- Invite code → `GroupSetup.tsx` queries `where('inviteCode', '==', code)`
- Open group discovery → `SearchPage` queries `where('isOpen', '==', true)` → writes to `groupData.joinRequests[]` → creator approves in `OverviewTab`

### Group tab structure (GroupPage.tsx)

7 tabs (Admin visible to creator only):

Overview · Schedule · Menu · Scores · Chat · Rules · **Admin** *(creator only)*

`ScoresTab` is a merged component — renders `RatingsSection` then `ResultsSection` in one scroll.

Results reveal: driven by `revealIndex` (starts at -1, creator increments one at a time). Rankings highest→lowest; reveal order last→first. `resultsRevealed: true` when last increment reaches `totalPlaces - 1`.

**ScheduleTab conflict system:**

- After date confirmed, any member can flag `event.conflicts` (array of UIDs)
- Calendar cell: gold (`cal-confirmed`) → amber (`cal-conflict`) when conflicts exist
- Host sees conflict list + "🔄 שנה תאריך" button → clears `confirmedDate`, resets to `status: 'scheduling'`
- Non-host sees toggle button to flag/unflag their own conflict

### Couples/triples unit model

- `groupData.units: string[]` — flat storage; `getUnitChunks(groupData)` returns `string[][]`
- `myUnit = getUnitChunks(groupData).find(u => u.includes(myUid)) ?? [myUid]`
- `myRatingKey = myUnit[0]` — ratings keyed by unit lead so either partner finds same entry
- Host check always uses `(ev.hostUnit ?? [ev.hostUid]).includes(myUid)`
- Unit display name: `groupData.unitNames?.[unit[0]] || unit.map(u => memberNames[u]).join(' + ')`
- Unit photo: `groupData.unitPhotos?.[unit[0]] ?? null` — base64 string, render as `<img src={...}>`

### Photo upload pattern

No Firebase Storage. `OverviewTab` compresses via Canvas API (crop to square → 120×120px JPEG at 0.75 quality ≈ 8–15KB) then writes base64 directly to `groupData.unitPhotos[unit[0]]` in Firestore.

### Social features

**Feed** (`FeedPage.tsx`) — listener on `posts` collection, ordered by `createdAt desc`, limit 50.

**Search** (`SearchPage.tsx`) — user search via `usernameLower` prefix range query. Open group search via `isOpen == true`.

**Friends** — `friendRequests: string[]` on target's UserData (incoming requester UIDs). Accept: `arrayUnion` both users' `friends[]` + `arrayRemove` from `friendRequests`. Reject: `arrayRemove` only.

### UI conventions

- Hebrew RTL throughout; `direction: rtl` on `body`
- All CSS in `src/index.css` using custom properties (`--accent`, `--gold`, `--bg`, `--text2`, etc.)
- No external UI library — class names defined in `index.css`
- `maxParticipants` = `units × unitMultiplier` (singles ×1, couples ×2, triples ×3)
- `AVATAR_EMOJIS` constant in `types.ts` — the full set of selectable emoji avatars
- `UNIT_COLORS` in `types.ts` — color-codes couple/triple units in OverviewTab member list
