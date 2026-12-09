import {
  Archive,
  ArrowSquareOut,
  ArrowsLeftRight,
  Briefcase,
  CalendarBlank,
  CaretDown,
  CaretRight,
  Check,
  Columns,
  Compass,
  CopySimple,
  CrosshairSimple,
  Cube,
  Diamond,
  DotsSixVertical,
  DotsThree,
  FileText,
  FilmStrip,
  Flag,
  Folders,
  FunnelSimple,
  GearSix,
  GitBranch,
  Graph,
  Hourglass,
  Kanban,
  Link,
  ListChecks,
  MagnifyingGlass,
  Megaphone,
  MinusCircle,
  PencilSimple,
  Plus,
  Pulse,
  PushPin,
  PushPinSlash,
  Scissors,
  SidebarSimple,
  SignOut,
  Stack,
  Table,
  Tag,
  Target,
  TextAlignLeft,
  Trash,
  User,
  Warning,
  Wrench,
  X,
} from "@phosphor-icons/react";
import type { ComponentType } from "react";

export interface RealmIconProps {
  size?: number;
  color?: string;
}

type PhosphorIconComponent = ComponentType<{
  size?: number;
  color?: string;
  weight?: "thin" | "light" | "regular" | "bold" | "fill" | "duotone";
}>;

function makeBoldIcon(
  Icon: PhosphorIconComponent,
  defaultSize = 16,
): ComponentType<RealmIconProps> {
  return function BoldIcon({ size = defaultSize, color }: RealmIconProps) {
    return (
      <Icon
        size={size}
        weight="bold"
        {...(color !== undefined ? { color } : {})}
      />
    );
  };
}

export function PriorityFlagIcon({ size = 16, color }: RealmIconProps) {
  return (
    <Flag
      size={size}
      weight="fill"
      {...(color !== undefined ? { color } : {})}
    />
  );
}

export const FIELD_ICONS = {
  status: makeBoldIcon(Target, 15),
  priority: makeBoldIcon(Flag, 15),
  subtype: makeBoldIcon(Tag, 15),
  dates: makeBoldIcon(CalendarBlank, 15),
  assignee: makeBoldIcon(User, 15),
  estimate: makeBoldIcon(Hourglass, 15),
  context: makeBoldIcon(Folders, 15),
} as const;

export const KIND_ICONS = {
  task: makeBoldIcon(ListChecks, 17),
  asset: makeBoldIcon(Cube, 17),
  context: makeBoldIcon(Folders, 17),
} as const;

export const DOMAIN_ICONS: Record<string, ComponentType<RealmIconProps>> = {
  // 5 Core Lenses
  creative_development: makeBoldIcon(Compass, 18),
  asset_creation: makeBoldIcon(Cube, 18),
  shot_creation: makeBoldIcon(FilmStrip, 18),
  post_production: makeBoldIcon(Scissors, 18),
  rnd: makeBoldIcon(Wrench, 18),
  // Bottom
  ontology: makeBoldIcon(Graph, 18),
  // Extensible / Fallback
  extensible: makeBoldIcon(DotsThree, 18),
  "infra:web_ops": makeBoldIcon(Compass, 18),
  "infra:cluster_ops": makeBoldIcon(GearSix, 18),
  "infra:web": makeBoldIcon(Compass, 18),
  "infra:cluster": makeBoldIcon(GearSix, 18),
  "infra:studio_ops": makeBoldIcon(Wrench, 18),
  // Legacy aliases
  opm: makeBoldIcon(Briefcase, 18),
  discovery: makeBoldIcon(Compass, 18),
  assets: makeBoldIcon(Cube, 18),
  shots: makeBoldIcon(FilmStrip, 18),
  gtm_ops: makeBoldIcon(Megaphone, 18),
  engineering: makeBoldIcon(Wrench, 18),
};

export function getDomainIcon(id: string): ComponentType<RealmIconProps> {
  const icon = DOMAIN_ICONS[id] ?? DOMAIN_ICONS.extensible;
  return icon ?? makeBoldIcon(DotsThree, 18);
}

export const IconAdd = makeBoldIcon(Plus, 14);
export const IconRename = makeBoldIcon(PencilSimple, 14);
export const IconSearch = makeBoldIcon(MagnifyingGlass, 14);
export const IconCopyLink = makeBoldIcon(Link, 14);
export const IconCopyId = makeBoldIcon(CopySimple, 14);
export const IconMove = makeBoldIcon(SignOut, 14);
export const IconFocus = makeBoldIcon(CrosshairSimple, 14);
export const IconActivity = makeBoldIcon(Pulse, 15);
export const IconRelationships = makeBoldIcon(ArrowsLeftRight, 15);
export const IconSidebar = makeBoldIcon(SidebarSimple, 16);
export const IconMore = makeBoldIcon(DotsThree, 16);
export const IconPopOut = makeBoldIcon(ArrowSquareOut, 16);
export const IconClose = makeBoldIcon(X, 16);
export const IconDrag = makeBoldIcon(DotsSixVertical, 14);
export const IconSubtasks = makeBoldIcon(GitBranch, 12);
export const IconGear = makeBoldIcon(GearSix, 14);
export const IconArchive = makeBoldIcon(Archive, 15);
export const IconTrash = makeBoldIcon(Trash, 15);
export const IconMilestone = makeBoldIcon(Diamond, 15);
export const IconServiceTask = makeBoldIcon(GearSix, 15);
export const IconMarkdown = makeBoldIcon(FileText, 15);
export const IconPage = makeBoldIcon(FileText, 15);
export const IconDescription = makeBoldIcon(TextAlignLeft, 15);
export const IconChevronDown = makeBoldIcon(CaretDown, 11);
export function IconCaretRight({ size = 13, color }: RealmIconProps) {
  return (
    <CaretRight
      size={size}
      weight="fill"
      {...(color !== undefined ? { color } : {})}
    />
  );
}
export const IconGrid = makeBoldIcon(Table, 15);
export const IconKanban = makeBoldIcon(Kanban, 15);
export const IconCalendar = makeBoldIcon(CalendarBlank, 15);
export const IconGroup = makeBoldIcon(Stack, 15);
export const IconFilter = makeBoldIcon(FunnelSimple, 15);
export const IconCheck = makeBoldIcon(Check, 13);
export const IconWaitingOn = makeBoldIcon(Warning, 13);
export const IconBlocking = makeBoldIcon(MinusCircle, 13);
export const IconPin = makeBoldIcon(PushPin, 14);
export const IconPinSlash = makeBoldIcon(PushPinSlash, 14);
export const IconColumns = makeBoldIcon(Columns, 14);
