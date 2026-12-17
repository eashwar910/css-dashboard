// Outreach columns on External Relations (after Company, which is the relation's
// name). The first three follow Company in the summary row. All are text in Notion.

export const RELATION_TEXT_FIELDS = [
  { key: 'status', label: 'Status' },
  { key: 'contactedBy', label: 'Contacted by' },
  { key: 'askFor', label: 'Sponsorship Tier' },
  { key: 'email', label: 'Email' },
  { key: 'companyType', label: 'Type of company' },
  { key: 'contact', label: 'Contact' },
  { key: 'contactTitle', label: 'Title' },
  { key: 'whyTheyFit', label: 'Why they fit (evidence)' },
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'backupContact', label: 'Backup contact' },
  { key: 'emailCheck', label: 'Email check' },
  { key: 'source', label: 'Source' },
] as const;

export type RelationTextField = (typeof RELATION_TEXT_FIELDS)[number]['key'];

/** Status is picked from these; it's still saved as text in Notion. */
export const RELATION_STATUSES = ['Yet to reach out', 'Reached out, waiting for response', 'Under Discussion', 'Secured', 'Rejected'];

/** Dropdown options: the list, plus an older free-text value so editing never wipes it. */
export const withCurrent = (list: string[], current: string) => (current && !list.includes(current) ? [...list, current] : list);
export const statusOptions = (current: string) => withCurrent(RELATION_STATUSES, current);

/** Sponsorship tiers (the `askFor` field), highest first. Saved as text in Notion. */
export const SPONSORSHIP_TIERS = ['Founding / Diamond', 'Diamond', 'Platinum', 'Gold'];

/**
 * Tier dropdown options: the presets, then every other tier already used on a row
 * (e.g. "Platinum / Gold"), then the current value, so picking never loses data.
 */
export function tierOptions(current: string, used: readonly (string | null)[] = []): string[] {
  const extra = [...new Set(used.map((t) => t?.trim() ?? '').filter((t) => t && !SPONSORSHIP_TIERS.includes(t)))].sort((a, b) => a.localeCompare(b));
  return withCurrent([...SPONSORSHIP_TIERS, ...extra], current);
}

export type StatusTone = 'rejected' | 'waiting' | 'discussion' | 'secured' | null;

/** Which highlight a status gets: case-insensitive, partial match. */
export function statusTone(status: string | null | undefined): StatusTone {
  const s = status?.toLowerCase() ?? '';
  if (s.includes('reject')) return 'rejected';
  if (s.includes('waiting')) return 'waiting';
  if (s.includes('discussion')) return 'discussion';
  if (s.includes('secured')) return 'secured';
  return null;
}

/**
 * Every row's first cell has a 4px left border, transparent by default, so rows
 * line up whether or not they are highlighted.
 */
export const STATUS_ROW_BASE = '[&>td:first-child]:border-l-4 [&>td:first-child]:border-l-transparent';

/**
 * Tint from #FF0000 / #FFA500 / #3B82F6 / #22C55E across the row, a solid left accent, tinted top and
 * bottom dividers. In dark mode the row's main text is white; muted text keeps the
 * theme's light grey. Light mode keeps the normal dark text, which reads on the tint.
 */
export const STATUS_ROW_CLASS: Record<Exclude<StatusTone, null>, string> = {
  rejected:
    'bg-[rgba(255,0,0,0.22)] hover:bg-[rgba(255,0,0,0.30)] focus-visible:bg-[rgba(255,0,0,0.30)] border-y border-y-[rgba(255,0,0,0.35)] dark:text-white [&>td:first-child]:border-l-[#FF0000]',
  waiting:
    'bg-[rgba(255,165,0,0.22)] hover:bg-[rgba(255,165,0,0.30)] focus-visible:bg-[rgba(255,165,0,0.30)] border-y border-y-[rgba(255,165,0,0.35)] dark:text-white [&>td:first-child]:border-l-[#FFA500]',
  discussion:
    'bg-[rgba(59,130,246,0.22)] hover:bg-[rgba(59,130,246,0.30)] focus-visible:bg-[rgba(59,130,246,0.30)] border-y border-y-[rgba(59,130,246,0.35)] dark:text-white [&>td:first-child]:border-l-[#3B82F6]',
  secured:
    'bg-[rgba(34,197,94,0.22)] hover:bg-[rgba(34,197,94,0.30)] focus-visible:bg-[rgba(34,197,94,0.30)] border-y border-y-[rgba(34,197,94,0.35)] dark:text-white [&>td:first-child]:border-l-[#22C55E]',
};

/** The expanded details under a highlighted row: the same tint and accent, without the hover change. */
export const STATUS_DETAIL_CLASS: Record<Exclude<StatusTone, null>, string> = {
  rejected: 'bg-[rgba(255,0,0,0.22)] border-b-[rgba(255,0,0,0.35)] [&>td:first-child]:border-l-[#FF0000]',
  waiting: 'bg-[rgba(255,165,0,0.22)] border-b-[rgba(255,165,0,0.35)] [&>td:first-child]:border-l-[#FFA500]',
  discussion: 'bg-[rgba(59,130,246,0.22)] border-b-[rgba(59,130,246,0.35)] [&>td:first-child]:border-l-[#3B82F6]',
  secured: 'bg-[rgba(34,197,94,0.22)] border-b-[rgba(34,197,94,0.35)] [&>td:first-child]:border-l-[#22C55E]',
};

/** Status text on a highlighted row: #FF8080 / #FFC966 / #93C5FD / #86EFAC in dark mode, deeper shades in light mode. */
export const STATUS_TEXT_CLASS: Record<Exclude<StatusTone, null>, string> = {
  rejected: 'font-semibold text-[#B00000] dark:text-[#FF8080]',
  waiting: 'font-semibold text-[#9A5A00] dark:text-[#FFC966]',
  discussion: 'font-semibold text-[#1D4ED8] dark:text-[#93C5FD]',
  secured: 'font-semibold text-[#15803D] dark:text-[#86EFAC]',
};

/** Dropdowns and inputs on a highlighted row: a translucent dark surface (light in light mode). Open lists keep normal colours. */
export const STATUS_CONTROL_CLASS: Record<Exclude<StatusTone, null>, string> = {
  rejected: 'border-[rgba(255,0,0,0.35)] bg-white/60 dark:bg-[rgba(0,0,0,0.35)] dark:text-white',
  waiting: 'border-[rgba(255,165,0,0.35)] bg-white/60 dark:bg-[rgba(0,0,0,0.35)] dark:text-white',
  discussion: 'border-[rgba(59,130,246,0.35)] bg-white/60 dark:bg-[rgba(0,0,0,0.35)] dark:text-white',
  secured: 'border-[rgba(34,197,94,0.35)] bg-white/60 dark:bg-[rgba(0,0,0,0.35)] dark:text-white',
};

/** Tailwind classes for a row: the aligned left border, plus the highlight for Rejected, waiting, Under Discussion and Secured. */
export function statusRowClass(status: string | null | undefined): string {
  const tone = statusTone(status);
  return tone ? `${STATUS_ROW_BASE} ${STATUS_ROW_CLASS[tone]}` : STATUS_ROW_BASE;
}
