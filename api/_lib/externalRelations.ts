// Team Dashboard > External Relations → sponsors, partners and speakers.
// `Type of Relation` is Sponsor, Partner or Speaker. Sponsors use the money and
// paperwork fields; partners use `Value Provided` (free text, e.g. AI credits),
// and speakers use it for their talk details (topic, organisation, contact).
// `Project` ties a row to an event (e.g. NottsHack); its select options are the
// event list, so "Add event" adds an option.
// Any committee member may add, edit or delete a relation; rows have no owner.

import type { CreatePageParameters, PageObjectResponse } from '@notionhq/client';
import { HttpError } from './http.js';
import { cacheInvalidate, cached, dataSourceId, notion, queryAll, retrievePageIn } from './notion.js';
import { number, richText, select, title, url, write } from './props.js';

export type RelationTypeDto = 'sponsor' | 'partner' | 'speaker';


/** Outreach columns (all Notion rich text), keyed by DTO field. `Name` is the company. */
export const TEXT_FIELDS = {
  contact: 'Contact',
  companyType: 'Company Type',
  /** Committee member's name, picked from a dropdown. */
  contactedBy: 'Contacted By',
  contactTitle: 'Contact Title',
  email: 'Email',
  status: 'Status',
  whyTheyFit: 'Why They Fit',
  askFor: 'Ask For',
  linkedin: 'LinkedIn',
  backupContact: 'Backup Contact',
  emailCheck: 'Email Check',
  source: 'Source',
} as const;
type TextField = keyof typeof TEXT_FIELDS;
const TEXT_KEYS = Object.keys(TEXT_FIELDS) as TextField[];

export interface ExternalRelationDto extends Record<TextField, string | null> {
  id: string;
  name: string;
  /** null when `Type of Relation` is unset. */
  type: RelationTypeDto | null;
  valueProvided: string | null;
  bountyMyr: number | null;
  opsMyr: number | null;
  sponsorshipFormUrl: string | null;
  proofOfPaymentUrl: string | null;
  /** `Project` option name, or null. */
  project: string | null;
  /** The Notion page. */
  url: string;
}

const TYPE_OPTION: Record<RelationTypeDto, string> = { sponsor: 'Sponsor', partner: 'Partner', speaker: 'Speaker' };
const TYPE_BY_OPTION = new Map(Object.entries(TYPE_OPTION).map(([type, option]) => [option, type as RelationTypeDto]));

export function toExternalRelation(page: PageObjectResponse): ExternalRelationDto {
  const type = select(page, 'Type of Relation');
  return {
    id: page.id,
    name: title(page, 'Name') ?? '',
    type: (type ? TYPE_BY_OPTION.get(type) : undefined) ?? null,
    valueProvided: richText(page, 'Value Provided'),
    // The Notion column is still named USDT; the amounts are ringgit.
    bountyMyr: number(page, 'Bounty Amount (USDT)'),
    opsMyr: number(page, 'Ops Amount (MYR)'),
    sponsorshipFormUrl: url(page, 'Sponsorship Form'),
    proofOfPaymentUrl: url(page, 'Proof of Payment'),
    project: select(page, 'Project'),
    ...(Object.fromEntries(TEXT_KEYS.map((k) => [k, richText(page, TEXT_FIELDS[k])])) as Record<TextField, string | null>),
    url: page.url,
  };
}

/** Every row, alphabetical. Cached. */
export async function relationPages(): Promise<PageObjectResponse[]> {
  return cached('externalRelations:pages', () =>
    queryAll(dataSourceId('externalRelations'), { sorts: [{ property: 'Name', direction: 'ascending' }] }),
  );
}

/** Rows with a name, alphabetical. Blank rows (Notion's default empty row) are skipped. */
export async function loadExternalRelations(): Promise<ExternalRelationDto[]> {
  return (await relationPages()).map(toExternalRelation).filter((r) => r.name.trim() !== '');
}

/** The `Project` select options: every event, in Notion's order. Cached. */
export async function loadRelationEvents(): Promise<string[]> {
  return (await projectOptions()).map((o) => o.name);
}

async function projectOptions(): Promise<{ id: string; name: string }[]> {
  return cached('externalRelations:events', async () => {
    const source = await notion().dataSources.retrieve({ data_source_id: dataSourceId('externalRelations') });
    const prop = 'properties' in source ? source.properties.Project : undefined;
    return prop?.type === 'select' ? prop.select.options.map((o) => ({ id: o.id, name: o.name })) : [];
  });
}

/** Add an event (a `Project` option). Returns the updated event list. */
export async function addRelationEvent(value: unknown): Promise<string[]> {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) throw new HttpError(400, 'Event name is required');
  // Notion forbids commas in select options
  if (name.length > 100 || name.includes(',')) throw new HttpError(400, 'Event name must be 100 characters or fewer, with no commas');
  cacheInvalidate('externalRelations:events');
  const options = await projectOptions();
  if (options.some((o) => o.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, `"${name}" already exists`);
  // Sending the full list: options left out would be deleted
  await notion().dataSources.update({
    data_source_id: dataSourceId('externalRelations'),
    properties: { Project: { select: { options: [...options.map((o) => ({ id: o.id })), { name }] } } },
  });
  cacheInvalidate('externalRelations:events');
  return loadRelationEvents();
}

// ── Writes ───────────────────────────────────────────────────────────────────

export interface ExternalRelationInput extends Partial<Record<TextField, unknown>> {
  name?: unknown;
  type?: unknown;
  valueProvided?: unknown;
  bountyMyr?: unknown;
  opsMyr?: unknown;
  sponsorshipFormUrl?: unknown;
  proofOfPaymentUrl?: unknown;
  project?: unknown;
  /** Create only: Markdown for the page body (the notes). Later edits go through /api/event-content. */
  notes?: unknown;
}

function parseName(value: unknown): string {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new HttpError(400, 'Name is required');
  if (text.length > 200) throw new HttpError(400, 'Name must be 200 characters or fewer');
  return text;
}

function parseType(value: unknown): RelationTypeDto {
  if (value === 'sponsor' || value === 'partner' || value === 'speaker') return value;
  throw new HttpError(400, "Type must be 'sponsor', 'partner' or 'speaker'");
}

/** An existing event's exact name (matched case-insensitively), so a typo can't create a new event. */
function parseProject(value: unknown, events: string[]): string | null {
  if (value === null || value === '') return null;
  const match = typeof value === 'string' && events.find((e) => e.toLowerCase() === value.trim().toLowerCase());
  if (match) return match;
  throw new HttpError(400, `Event must be one of: ${events.join(', ')}`);
}

function parseText(value: unknown, label: string): string | null {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 2000) throw new HttpError(400, `${label} must be text of 2000 characters or fewer`);
  return value.trim() || null;
}

function parseAmount(value: unknown, label: string): number | null {
  if (value === null || value === '') return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new HttpError(400, `${label} must be a number of 0 or more`);
  return Math.round(value * 100) / 100;
}

function parseLink(value: unknown, label: string): string | null {
  if (value === null || value === '') return null;
  if (typeof value !== 'string') throw new HttpError(400, `${label} must be a link`);
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    throw new HttpError(400, `${label} must be a full link starting with http:// or https://`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new HttpError(400, `${label} must start with http:// or https://`);
  return parsed.toString();
}

/** Notion properties for the fields present in input. Fields left out are untouched. */
async function toProperties(input: ExternalRelationInput, requireAll: boolean): Promise<NonNullable<CreatePageParameters['properties']>> {
  const props: NonNullable<CreatePageParameters['properties']> = {};
  const has = (key: keyof ExternalRelationInput) => requireAll || key in input;
  if (has('name')) props.Name = write.title(parseName(input.name));
  if (has('type')) props['Type of Relation'] = write.select(TYPE_OPTION[parseType(input.type)]);
  if ('valueProvided' in input) props['Value Provided'] = write.richText(parseText(input.valueProvided, 'Value provided'));
  if ('bountyMyr' in input) props['Bounty Amount (USDT)'] = write.number(parseAmount(input.bountyMyr, 'Bounty amount'));
  if ('opsMyr' in input) props['Ops Amount (MYR)'] = write.number(parseAmount(input.opsMyr, 'Ops amount'));
  if ('sponsorshipFormUrl' in input) props['Sponsorship Form'] = { url: parseLink(input.sponsorshipFormUrl, 'Sponsorship form') };
  if ('proofOfPaymentUrl' in input) props['Proof of Payment'] = { url: parseLink(input.proofOfPaymentUrl, 'Proof of payment') };
  for (const k of TEXT_KEYS) if (k in input) props[TEXT_FIELDS[k]] = write.richText(parseText(input[k], TEXT_FIELDS[k]));
  if ('project' in input) props.Project = write.select(parseProject(input.project, await loadRelationEvents()));
  return props;
}

function parseNotes(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || value.length > 200_000) throw new HttpError(400, 'Notes must be text, and not too long');
  return value.trim() || undefined;
}

export async function createExternalRelation(input: ExternalRelationInput): Promise<ExternalRelationDto> {
  const notes = parseNotes(input.notes);
  const page = await notion().pages.create({
    parent: { type: 'data_source_id', data_source_id: dataSourceId('externalRelations') },
    properties: await toProperties(input, true),
    ...(notes ? { markdown: notes } : {}),
  });
  cacheInvalidate('externalRelations:');
  if (!('properties' in page)) throw new HttpError(502, 'Notion did not return the new relation');
  return toExternalRelation(page);
}

export async function updateExternalRelation(id: string, input: ExternalRelationInput): Promise<ExternalRelationDto> {
  if (!(await retrievePageIn('externalRelations', id))) throw new HttpError(404, 'Relation not found');
  const properties = await toProperties(input, false);
  if (Object.keys(properties).length === 0) throw new HttpError(400, 'Nothing to update');
  const page = await notion().pages.update({
    page_id: id,
    properties,
  });
  cacheInvalidate('externalRelations:');
  if (!('properties' in page)) throw new HttpError(502, 'Notion did not return the updated relation');
  return toExternalRelation(page);
}

/** Move a relation to Notion's trash (restorable there for 30 days). */
export async function deleteExternalRelation(id: string): Promise<void> {
  if (!(await retrievePageIn('externalRelations', id))) throw new HttpError(404, 'Relation not found');
  await notion().pages.update({ page_id: id, in_trash: true });
  cacheInvalidate('externalRelations:');
}
