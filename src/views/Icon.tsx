// Єдиний набір іконок програми: бібліотека Lucide (ISC), одна сітка й товщина ліній.
// Нова функція бере іконку звідси; емодзі та сторонні символи не додаємо. Чого в Lucide немає, намальовано тут за її ж правилами:
// сітка 24, лінія, заокруглені кінці. Павутина — з Lucide Lab (ISC).
import React from 'react';
import {
  Archive, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Blocks, BookMarked, BookOpen, BookText, Building2, CalendarRange, Castle, ChevronsLeft, ChevronsRight, CircleUser, Clock,
  Cloud, CloudAlert, CloudCheck, CloudOff, CloudUpload, Compass, Crown, Database, Download, FileText, Gem, GitBranch, Globe, GripVertical, HardDrive, House, Hourglass, Info, Languages,
  Flame, History, Landmark, Library, LogOut, Map, Menu, Monitor, Music, NotebookPen, Palette, PawPrint, Pencil, Plus, Redo2, RefreshCw, RotateCcw, Save, SaveOff, Scroll, ScrollText, Search, Settings, Shield, Sparkles, Star,
  Server, MessageCircle, UserPlus, Laptop, KeyRound, Copy,
  Handshake, Coins, Scale, ShieldAlert, ShieldCheck, Flag, Zap, Pyramid, Hexagon, Target, Orbit, Armchair, Sun, Moon, Mountain, Waves, Leaf, Skull, Heart, Eye, Snowflake, Wheat, Hammer,
  Maximize, Minimize, Minus, Image, Scan, Shuffle, ArrowLeftRight, Route, Unlink, Vote, Layers, Check,
  Swords, Trash2, TreePine, TriangleAlert, Undo2, Users, Volume2, Waypoints, Wind, X, Link, Atom, Galaxy, Volcano, Beef, Bone, Droplet, Anvil, Candy, createLucideIcon, type LucideIcon,
} from 'lucide-react';

const Mushroom = createLucideIcon('mushroom', [
  ['path', { d: 'M12 3a9 9 0 0 0-9 8.5c0 1 .8 1.5 1.8 1.5h14.4c1 0 1.8-.5 1.8-1.5A9 9 0 0 0 12 3Z', key: 'cap' }],
  ['path', { d: 'M9.5 13c.3 2.5-.2 4.3-1 6a1.4 1.4 0 0 0 1.3 2h4.400a1.4 1.4 0 0 0 1.3-2c-.8-1.7-1.3-3.5-1-6', key: 'stem' }],
  ['path', { d: 'M8 9h.01', key: 'a' }], ['path', { d: 'M12.5 6.500h.01', key: 'b' }], ['path', { d: 'M16 9.500h.01', key: 'c' }],
]);
const Dunes = createLucideIcon('dunes', [
  ['circle', { cx: '17', cy: '6', r: '2.5', key: 'sun' }],
  ['path', { d: 'M2 15c3.5 0 5-5 8-5 2.5 0 3.5 5 12 5', key: 'far' }], ['path', { d: 'M10 10c-.5 2 .5 3.5 2 5', key: 'edge' }],
  ['path', { d: 'M2 20c4 0 5-2 9-2s6 2 11 2', key: 'near' }], ['path', { d: 'M5 6h.01', key: 'a' }], ['path', { d: 'M9 5h.01', key: 'b' }],
]);
const SpiderWeb = createLucideIcon('spider-web', [
  ["path", { d: "M21 17.2V6.8L12 2 3 6.8v10.4l9 4.8Z", key: "1sisf0" }],
  ["path", { d: "M2 17.8 22 6.2", key: "f0ffhb" }],
  ["path", { d: "m2 6.2 20 11.6", key: "13je75" }],
  ["path", { d: "M12 2v20", key: "t6zp3m" }],
  ["path", { d: "M17 14.9V9.1l-5-2.6-5 2.6v5.8l5 2.6Z", key: "1dbhce" }]
]);

const ICONS = {
  // розділи
  state: Castle, dynasty: Crown, org: Building2, people: Shield, place: Map, character: CircleUser, tree: TreePine, dtree: GitBranch,
  god: Sparkles, creature: PawPrint, artifact: Gem, religion: BookMarked, annals: ScrollText, atlas: Hourglass, event: Star, period: CalendarRange, conflict: Swords, chronicle: Scroll,
  term: Languages, lexicon: Library, own: NotebookPen, record: FileText,
  realm: Landmark, persons: Users, myth: Flame, history: History, library: BookOpen,
  // програма
  look: Palette, sound: Volume2, motion: Wind, nav: Compass, data: Database, sync: Cloud, obsidian: BookText, account: CircleUser, update: RefreshCw, system: Monitor, world: Globe, module: Blocks, server: Server, discord: MessageCircle, invite: UserPlus, laptop: Laptop, key: KeyRound, copy: Copy,
  menu: House, gear: Settings, note: Music, search: Search, more: Menu, narrow: ChevronsLeft, widen: ChevronsRight, grip: GripVertical, relation: Waypoints, link: Link,
  // політика й пантеон
  politics: Route, alliance: Handshake, trade: Coins, neutral: Scale, scale: Scale, hostile: Skull, protect: ShieldCheck, truce: Flag, tension: ShieldAlert, nobility: Vote,
  polygon: Hexagon, pyramid: Pyramid, circles: Target, orbits: Orbit, council: Armchair, hierarchy: Layers,
  sun: Sun, moon: Moon, bolt: Zap, waves: Waves, mountain: Mountain, leaf: Leaf, wheat: Wheat, snow: Snowflake, hammer: Hammer, heart: Heart, eye: Eye,
  energy: Atom, space: Galaxy, magma: Volcano, sand: Dunes, flesh: Beef, bone: Bone, blood: Droplet, web: SpiderWeb, mushroom: Mushroom, sugar: Candy, metal: Anvil,
  full: Maximize, unfull: Minimize, minus: Minus, image: Image, fit: Scan, shuffle: Shuffle, swap: ArrowLeftRight, unlink: Unlink, check: Check,
  // стани
  saved: Save, unsaved: SaveOff, disk: HardDrive, cloudOk: CloudCheck, cloudWait: CloudUpload, cloudBad: CloudAlert, cloudOff: CloudOff, warn: TriangleAlert, info: Info, clock: Clock,
  // дії
  add: Plus, remove: Trash2, close: X, edit: Pencil, undo: Undo2, redo: Redo2, reset: RotateCcw, archive: Archive, download: Download, exit: LogOut, up: ArrowUp, down: ArrowDown, left: ArrowLeft, right: ArrowRight,
} satisfies Record<string, LucideIcon>;
export type IconName = keyof typeof ICONS;
/** Іконка, названа в маніфесті доповнення: лише з нашого набору. */
export const iconOr = (name: string): IconName => (Object.prototype.hasOwnProperty.call(ICONS, name) ? (name as IconName) : 'module');

export default function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const I = ICONS[name];
  return <I className="icon" size={size} strokeWidth={1.6} aria-hidden="true" />;
}
