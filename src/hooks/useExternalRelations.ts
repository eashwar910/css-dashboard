import { useCallback, useMemo } from 'react';
import { apiFetch } from '@/lib/api';
import { useApiResource } from '@/hooks/useApiResource';
import type { RelationTextField } from '@/lib/relationFields';

// ─────────────────────────────────────────────────────────────────────────────
// useExternalRelations
//
// Sponsors, partners and speakers from GET /api/external-relations (Notion: Team
// Dashboard > External Relations). save() creates or edits a row in Notion,
// update() changes some of its fields, remove() moves one to Notion's trash;
// each re-fetches the list.
// ─────────────────────────────────────────────────────────────────────────────

export type RelationType = 'sponsor' | 'partner' | 'speaker';

/** An event name: a Notion `Project` option, e.g. NottsHack. */
export type Project = string;

/** Outreach columns: contact, email, status, ask for… (see RELATION_TEXT_FIELDS). */
export interface ExternalRelation extends Record<RelationTextField, string | null> {
  id: string;
  name: string;
  /** null when Type of Relation isn't set in Notion yet. */
  type: RelationType | null;
  /** Partners: what they give the society, e.g. AI credits. Speakers: talk details. */
  valueProvided: string | null;
  bountyMyr: number | null;
  opsMyr: number | null;
  sponsorshipFormUrl: string | null;
  proofOfPaymentUrl: string | null;
  /** The flagship event page it belongs to (Notion `Project`), or null. */
  project: Project | null;
  /** The Notion page. */
  url: string;
}

export type ExternalRelationInput = Partial<Omit<ExternalRelation, 'id' | 'url' | 'type'>> & {
  name: string;
  type: RelationType;
  /** Create only: Markdown for the Notion page body. Edits go through /api/event-content. */
  notes?: string;
};

export function useExternalRelations() {
  const { data, isLoading, error, reload } = useApiResource<{ relations: ExternalRelation[]; events: Project[] }>('external-relations');
  const relations = useMemo(() => data?.relations ?? [], [data]);
  const events = useMemo(() => data?.events ?? [], [data]);

  const sponsors = useMemo(() => relations.filter((r) => r.type === 'sponsor'), [relations]);
  const partners = useMemo(() => relations.filter((r) => r.type === 'partner'), [relations]);
  const speakers = useMemo(() => relations.filter((r) => r.type === 'speaker'), [relations]);
  const uncategorised = useMemo(() => relations.filter((r) => r.type === null), [relations]);

  /** Create when id is omitted, otherwise edit that row. */
  const save = useCallback(
    async (input: ExternalRelationInput, id?: string) => {
      await apiFetch(id ? `external-relations?id=${encodeURIComponent(id)}` : 'external-relations', {
        method: id ? 'PATCH' : 'POST',
        body: JSON.stringify(input),
      });
      reload();
    },
    [reload]
  );

  /** Change some fields of one row (e.g. the tier picked in the table), leaving the rest alone. */
  const update = useCallback(
    async (id: string, input: Partial<ExternalRelationInput>) => {
      await apiFetch(`external-relations?id=${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) });
      reload();
    },
    [reload]
  );

  /** Move a row to Notion's trash (restorable there for 30 days). */
  const remove = useCallback(
    async (id: string) => {
      await apiFetch(`external-relations?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      reload();
    },
    [reload]
  );

  /** Add an event (a Notion `Project` option). */
  const addEvent = useCallback(
    async (name: string) => {
      await apiFetch('external-relations', { method: 'PUT', body: JSON.stringify({ name }) });
      reload();
    },
    [reload]
  );

  /**
   * Apply a table edit: creates, edits and deletes run one at a time (Notion
   * allows ~3 requests a second), then the list re-fetches once. Stops at the
   * first failure; everything before it is already saved.
   */
  const applyChanges = useCallback(
    async (changes: { create: ExternalRelationInput[]; update: { id: string; input: Partial<ExternalRelationInput> }[]; remove: string[] }) => {
      try {
        for (const input of changes.create) await apiFetch('external-relations', { method: 'POST', body: JSON.stringify(input) });
        for (const { id, input } of changes.update)
          await apiFetch(`external-relations?id=${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) });
        for (const id of changes.remove) await apiFetch(`external-relations?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      } finally {
        reload();
      }
    },
    [reload]
  );

  return { data: relations, events, addEvent, applyChanges, sponsors, partners, speakers, uncategorised, isLoading, error, save, update, remove };
}
