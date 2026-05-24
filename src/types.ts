export type GroupType = 'singles' | 'couples' | 'triples';
export type GroupStatus = 'forming' | 'active' | 'completed';
export type EventStatus = 'scheduling' | 'date_confirmed' | 'menu_uploaded' | 'completed';
export type DietaryTag = 'gluten_free' | 'lactose_free' | 'vegetarian' | 'vegan' | 'kosher' | 'everything';

export interface UserData {
  uid: string;
  username: string;
  nickname?: string;       // display name shown in groups (falls back to username)
  usernameLower?: string;
  avatar?: string;        // emoji character e.g. "🦊"
  bio?: string;
  foodNotes?: string;
  groups: string[];
  createdAt: number;
  dietary?: DietaryTag[];
  friends?: string[];         // confirmed friend UIDs
  friendRequests?: string[];  // incoming request UIDs
}

export interface GroupData {
  id: string;
  name: string;
  nameLower: string;
  type: GroupType;
  maxParticipants: number;
  createdBy: string;
  createdAt: number;
  isOpen: boolean;
  isLocked: boolean;
  status: GroupStatus;
  members: string[];
  memberNames: Record<string, string>;
  hostingOrder: string[];
  units?: string[];         // flat storage: [uid1a, uid1b, uid2a, uid2b, ...], chunk by type
  unitNames?: Record<string, string>;  // keyed by unit[0] uid, optional display name
  unitPhotos?: Record<string, string>; // keyed by unit[0] uid, Firebase Storage download URL
  rules: string[];
  prize: string;
  inviteCode: string;
  resultsRevealed: boolean;
  revealIndex: number;
  joinRequests?: string[];  // UIDs pending creator approval
  seenLottery?: string[];   // UIDs who watched the reveal animation
  menuEnabled?: boolean;    // admin override: allow menu uploads before lottery
  reorderNote?: string;     // shown when admin manually changed hosting order
  sharedAvailability?: Record<string, string[]>; // uid → ISO dates, shared across all events
}

export function getUnitChunks(groupData: GroupData): string[][] {
  const size = groupData.type === 'couples' ? 2 : groupData.type === 'triples' ? 3 : 1;
  const flat = groupData.units ?? [];
  const result: string[][] = [];
  for (let i = 0; i < flat.length; i += size) result.push(flat.slice(i, i + size));
  return result;
}

export interface MenuItem {
  course: string;
  dish: string;
  description?: string;
}

export interface Rating {
  food: number;
  entertainment: number;
  hosting?: number;  // legacy field, no longer used
  note?: string;
}

export interface Invitation {
  venue?: string;
  time?: string;
  notes?: string;
}

export interface EventData {
  id: string;
  groupId: string;
  hostUid: string;
  hostUnit?: string[];      // full unit for couples/triples hosting
  orderIndex: number;
  status: EventStatus;
  confirmedDate: string | null;
  availability: Record<string, string[]>;
  menu: MenuItem[] | null;
  menuNote: string;
  menuUploadedAt: number | null;
  menuRevealDays?: 0 | 1 | 3 | 7;
  ratings: Record<string, Rating>;
  invitation?: Invitation;
  conflicts?: string[];  // UIDs who flagged they can't make the confirmed date
}

export interface ChatMessage {
  id: string;
  uid: string;
  username: string;
  text: string;
  timestamp: number;
}

export const DIETARY_LABELS: Record<DietaryTag, { emoji: string; label: string }> = {
  everything:    { emoji: '🍽️', label: 'אוכל הכל' },
  vegetarian:    { emoji: '🥗', label: 'צמחוני' },
  vegan:         { emoji: '🌱', label: 'טבעוני' },
  gluten_free:   { emoji: '🌾', label: 'ללא גלוטן' },
  lactose_free:  { emoji: '🥛', label: 'ללא לקטוז' },
  kosher:        { emoji: '✡️', label: 'כשר' },
};

export const ALL_DIETARY_TAGS: DietaryTag[] = [
  'everything', 'vegetarian', 'vegan', 'gluten_free', 'lactose_free', 'kosher',
];

export const UNIT_COLORS = ['#E8871A', '#5AAE6B', '#F0C040', '#64b4dc', '#B84A1A'];

export interface Post {
  id: string;
  uid: string;
  username: string;
  avatar?: string;
  text: string;
  createdAt: number;
}

export const AVATAR_EMOJIS: string[] = [
  '🦊','🐺','🦝','🐻','🦁','🐯','🐸','🦉',
  '🦋','🐙','🦑','🐳','🦈','🦜','🦚','🦩',
  '🦦','🦥','🦔','🐝','🤖','👾','👽','👻',
  '🧟','🧛','🧜','🧙','🦸','🧝',
  '🍄','🌵','🌊','⚡','🔮','🎭','🌈','🌙','☄️','🦄',
];

export const GROUP_LIMITS: Record<GroupType, number> = {
  singles: 7,
  couples: 10,
  triples: 9,
};

export const GROUP_TYPE_LABELS: Record<GroupType, string> = {
  singles: 'יחידים',
  couples: 'זוגות',
  triples: 'שלשות',
};

export const DEFAULT_RULES = [
  'כל משתתף/זוג/שלשה חייב לעלות תפריט יום לפני הארוחה.',
  'ניתן לדרג רק לאחר האירוח.',
  'הציונים מוסתרים עד לחשיפה הסופית.',
  'כל ארוחה חייבת לכלול לפחות מנה ראשונה, עיקרית וקינוח.',
  'המארח אחראי על הכנת כל האוכל בעצמו.',
];

export const HEBREW_MONTHS = [
  'ינואר','פברואר','מרץ','אפריל','מאי','יוני',
  'יולי','אוגוסט','ספטמבר','אוקטובר','נובמבר','דצמבר',
];

export const HEBREW_DAYS_SHORT = ['א','ב','ג','ד','ה','ו','ש'];
