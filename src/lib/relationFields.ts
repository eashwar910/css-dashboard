// Outreach columns on External Relations, in the order of the outreach sheet
// (after Company, which is the relation's name). All are text in Notion.

export const RELATION_TEXT_FIELDS = [
  { key: 'contact', label: 'Contact' },
  { key: 'contactTitle', label: 'Title' },
  { key: 'email', label: 'Email' },
  { key: 'status', label: 'Status' },
  { key: 'whyTheyFit', label: 'Why they fit (evidence)' },
  { key: 'askFor', label: 'Sponsorship Tier' },
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'backupContact', label: 'Backup contact' },
  { key: 'emailCheck', label: 'Email check' },
  { key: 'source', label: 'Source' },
] as const;

export type RelationTextField = (typeof RELATION_TEXT_FIELDS)[number]['key'];

/** Status is picked from these; it's still saved as text in Notion. */
export const RELATION_STATUSES = ['Yet to reach out', 'Reached out, waiting for response', 'Under Discussion', 'Secured'];

/** Dropdown options: the list, plus an older free-text value so editing never wipes it. */
export const statusOptions = (current: string) => (current && !RELATION_STATUSES.includes(current) ? [...RELATION_STATUSES, current] : RELATION_STATUSES);
