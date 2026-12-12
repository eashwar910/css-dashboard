// Outreach columns on External Relations (after Company, which is the relation's
// name). The first three follow Company in the summary row. All are text in Notion.

export const RELATION_TEXT_FIELDS = [
  { key: 'contactedBy', label: 'Contacted by' },
  { key: 'askFor', label: 'Sponsorship Tier' },
  { key: 'status', label: 'Status' },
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
