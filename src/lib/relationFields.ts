// Outreach columns on External Relations, in the order of the outreach sheet
// (after Company, which is the relation's name). All are free text.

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
