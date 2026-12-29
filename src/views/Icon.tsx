// Єдиний набір іконок програми: бібліотека Lucide (ISC), одна сітка й товщина ліній.
// Нова функція бере іконку звідси; сторонні символи, емодзі та власні SVG не додаємо.
import React from 'react';
import {
  Archive, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Blocks, BookMarked, BookOpen, BookText, Building2, CalendarRange, Castle, ChevronsLeft, ChevronsRight, CircleUser, Clock,
  Cloud, CloudAlert, CloudCheck, CloudOff, CloudUpload, Compass, Crown, Database, Download, FileText, Gem, GitBranch, Globe, GripVertical, HardDrive, House, Hourglass, Info, Languages,
  Flame, History, Landmark, Library, LogOut, Map, Menu, Monitor, Music, NotebookPen, Palette, PawPrint, Pencil, Plus, Redo2, RefreshCw, RotateCcw, Save, SaveOff, Scroll, ScrollText, Search, Settings, Shield, Sparkles, Star,
  Server, MessageCircle, UserPlus, Laptop, KeyRound, Copy,
  Swords, Trash2, TreePine, TriangleAlert, Undo2, Users, Volume2, Waypoints, Wind, X, Link, type LucideIcon,
} from 'lucide-react';

const ICONS = {
  // розділи
  state: Castle, dynasty: Crown, org: Building2, people: Shield, place: Map, character: CircleUser, tree: TreePine, dtree: GitBranch,
  god: Sparkles, creature: PawPrint, artifact: Gem, religion: BookMarked, annals: ScrollText, atlas: Hourglass, event: Star, period: CalendarRange, conflict: Swords, chronicle: Scroll,
  term: Languages, lexicon: Library, own: NotebookPen, record: FileText,
  realm: Landmark, persons: Users, myth: Flame, history: History, library: BookOpen,
  // програма
  look: Palette, sound: Volume2, motion: Wind, nav: Compass, data: Database, sync: Cloud, obsidian: BookText, account: CircleUser, update: RefreshCw, system: Monitor, world: Globe, module: Blocks, server: Server, discord: MessageCircle, invite: UserPlus, laptop: Laptop, key: KeyRound, copy: Copy,
  menu: House, gear: Settings, note: Music, search: Search, more: Menu, narrow: ChevronsLeft, widen: ChevronsRight, grip: GripVertical, relation: Waypoints, link: Link,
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
