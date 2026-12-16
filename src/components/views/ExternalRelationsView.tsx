import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { AlertCircle, ChevronDown, ExternalLink, Gift, Handshake, HelpCircle, Mic, Pencil, Plus, Table2, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PageBody } from '@/components/PageBody';
import { SectionHeader } from '@/components/SectionHeader';
import { RelationsTableDialog } from '@/components/RelationsTableDialog';
import {
  RELATION_TEXT_FIELDS,
  STATUS_CONTROL_CLASS,
  STATUS_DETAIL_CLASS,
  STATUS_ROW_BASE,
  STATUS_TEXT_CLASS,
  statusRowClass,
  statusTone,
  tierOptions,
  type RelationTextField,
} from '@/lib/relationFields';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { formatRM } from '@/lib/money';
import { useExternalRelations, type ExternalRelation, type RelationType } from '@/hooks/useExternalRelations';
import { ExternalRelationDialog } from '@/components/ExternalRelationDialog';

function formatBounty(amount: number | null) {
  return amount === null ? '—' : formatRM(amount);
}

function sum(values: (number | null)[]) {
  return values.reduce<number>((total, v) => total + (v ?? 0), 0);
}

function DocLink({ href, label }: { href: string | null; label: string }) {
  if (!href) return <span className="text-muted-foreground/60">{label}: not added</span>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 transition-colors hover:text-primary">
      <ExternalLink className="h-3 w-3 shrink-0" />
      {label}
    </a>
  );
}

/** "Notes" toggle that opens the relation's Notion page body, read and edit in place. */
function RowNotes({ relation, version }: { relation: ExternalRelation; version: number }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-primary"
      >
        <ChevronDown className={cn('h-3 w-3 transition-transform', !open && '-rotate-90')} />
        Notes
      </button>
      {open && (
        <div className="mt-2 border-l-2 border-border pl-3">
          {/* Remount after the edit dialog closes, so notes saved there show */}
          <PageBody key={version} pageId={relation.id} notionUrl={relation.url} noun="Notes" />
        </div>
      )}
    </div>
  );
}

function RowActions({ relation, onEdit, onDelete }: { relation: ExternalRelation; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <a
        href={relation.url}
        target="_blank"
        rel="noopener noreferrer"
        title="Open in Notion"
        aria-label={`Open ${relation.name} in Notion`}
        className="p-1 text-muted-foreground transition-colors hover:text-primary"
      >
        <ExternalLink className="h-3.5 w-3.5" />
      </a>
      <button
        type="button"
        onClick={onEdit}
        title="Edit"
        aria-label={`Edit ${relation.name}`}
        className="p-1 text-muted-foreground transition-colors hover:text-primary"
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onDelete}
        title="Delete"
        aria-label={`Delete ${relation.name}`}
        className="p-1 text-muted-foreground transition-colors hover:text-destructive"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

const GROUPS: {
  type: RelationType | null;
  title: string;
  icon: typeof Handshake;
}[] = [
  { type: 'sponsor', title: 'Sponsors', icon: Handshake },
  { type: 'partner', title: 'Partners', icon: Gift },
  { type: 'speaker', title: 'Speakers', icon: Mic },
  { type: null, title: 'Needs a type', icon: HelpCircle },
];

/** Columns shown before a row is expanded: Company, then Status, Contacted by and Sponsorship Tier (Notes follows). */
const SUMMARY_FIELDS = RELATION_TEXT_FIELDS.slice(0, 3);
const SUMMARY: {
  key: 'name' | RelationTextField;
  label: string;
  value: (r: ExternalRelation) => string | null;
}[] = [
  { key: 'name', label: 'Company', value: (r) => r.name },
  ...SUMMARY_FIELDS.map((f) => ({ key: f.key, label: f.label, value: (r: ExternalRelation) => r[f.key] })),
];
const SUMMARY_KEYS = new Set<string>(SUMMARY_FIELDS.map((f) => f.key));

// Notes previews load one Notion page body per row; at most 3 at once to stay under Notion's rate limit.
let notesActive = 0;
const notesQueue: (() => void)[] = [];
async function limited<T>(load: () => Promise<T>): Promise<T> {
  if (notesActive >= 3) await new Promise<void>((resolve) => notesQueue.push(resolve));
  notesActive++;
  try {
    return await load();
  } finally {
    notesActive--;
    notesQueue.shift()?.();
  }
}

/** First line of Markdown notes as plain text. */
function firstLine(markdown: string): string {
  const line = markdown.split('\n').find((l) => l.trim() !== '') ?? '';
  return line
    .replace(/^\s*(- \[[ x]\]|#+|[-*+]|\d+\.|>)\s*/i, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`~]/g, '')
    .trim();
}

/** One-line preview of a relation's notes (its Notion page body). */
function NotesPreview({ id, version }: { id: string; version: number }) {
  const [text, setText] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    setText(undefined);
    limited(() => apiFetch<{ editorMarkdown: string }>(`event-content?id=${encodeURIComponent(id)}`))
      .then((c) => !cancelled && setText(firstLine(c.editorMarkdown) || null))
      .catch(() => !cancelled && setText(null));
    return () => {
      cancelled = true;
    };
  }, [id, version]);
  if (text === undefined) return <Skeleton className="h-3 w-24" />;
  if (!text) return <span className="text-muted-foreground/60">—</span>;
  return (
    <span className="line-clamp-1 max-w-[260px] text-muted-foreground" title={text}>
      {text}
    </span>
  );
}

/** A cell value, as a link when it is one. */
function Value({ text }: { text: string | null }) {
  if (!text) return <span className="text-muted-foreground/60">—</span>;
  if (/^https?:\/\/\S+$/.test(text))
    return (
      <a href={text} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="break-all text-primary hover:underline">
        {text.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
      </a>
    );
  if (/^\S+@\S+\.\S+$/.test(text))
    return (
      <a href={`mailto:${text}`} onClick={(e) => e.stopPropagation()} className="break-all hover:text-primary hover:underline">
        {text}
      </a>
    );
  return <span className="whitespace-pre-line">{text}</span>;
}

/** Sponsorship Tier picked right in the summary row; saved to Notion straight away. */
function TierSelect({
  relation,
  usedTiers,
  className,
  onChange,
}: {
  relation: ExternalRelation;
  usedTiers: (string | null)[];
  className?: string;
  onChange: (tier: string | null) => Promise<void>;
}) {
  const { toast } = useToast();
  /** The value just picked, shown while it saves; null when showing the saved value. */
  const [pending, setPending] = useState<string | null>(null);
  const value = pending ?? relation.askFor ?? '';

  // Drop the pending value once the list re-fetches (each fetch makes new row objects)
  useEffect(() => setPending(null), [relation]);

  const handleChange = async (next: string) => {
    setPending(next);
    try {
      await onChange(next || null);
    } catch (err) {
      setPending(null);
      toast({ title: "Couldn't save the tier", description: (err as Error).message, variant: 'destructive' });
    }
  };

  return (
    <select
      value={value}
      onChange={(e) => void handleChange(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      disabled={pending !== null}
      aria-label={`Sponsorship tier for ${relation.name}`}
      className={cn(
        '-my-1 h-7 w-full min-w-[130px] cursor-pointer border border-border/60 bg-transparent px-1.5 text-xs text-foreground hover:border-primary focus:border-primary focus:outline-none disabled:cursor-wait disabled:opacity-60 [&>option]:bg-background [&>option]:text-foreground',
        className,
      )}
    >
      <option value="">—</option>
      {tierOptions(value, usedTiers).map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </select>
  );
}

/** One relation as a summary row; clicking it shows every other field, notes and actions. */
function RelationRow({
  relation: r,
  notesVersion,
  usedTiers,
  onTierChange,
  onEdit,
  onDelete,
}: {
  relation: ExternalRelation;
  notesVersion: number;
  /** Every tier on a loaded row, so the dropdown offers them all. */
  usedTiers: (string | null)[];
  onTierChange: (tier: string | null) => Promise<void>;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  // Rejected rows are tinted red, waiting-for-response rows orange
  const toneKey = statusTone(r.status);
  const tone = statusRowClass(r.status);
  return (
    <>
      <tr
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen((o) => !o))}
        tabIndex={0}
        aria-expanded={open}
        className={cn(
          'cursor-pointer border-b border-border align-top transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none',
          tone,
        )}
      >
        <td className="w-6 py-2.5 pl-1">
          <ChevronDown className={cn('h-3.5 w-3.5 text-muted-foreground transition-transform', !open && '-rotate-90')} />
        </td>
        {SUMMARY.map((c, i) => (
          <td key={c.key} className={cn('px-3 py-2.5', i > 0 && 'border-l border-border/60', c.key === 'name' && 'font-medium')}>
            {c.key === 'askFor' ? (
              <TierSelect relation={r} usedTiers={usedTiers} className={toneKey ? STATUS_CONTROL_CLASS[toneKey] : undefined} onChange={onTierChange} />
            ) : c.key === 'status' && toneKey ? (
              <span className={STATUS_TEXT_CLASS[toneKey]}>{c.value(r)}</span>
            ) : (
              <Value text={c.value(r)} />
            )}
          </td>
        ))}
        <td className="border-l border-border/60 px-3 py-2.5">
          <NotesPreview id={r.id} version={notesVersion} />
        </td>
        <td className="w-8 py-2 pr-1 text-right">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            title="Edit"
            aria-label={`Edit ${r.name}`}
            className="p-1 text-muted-foreground transition-colors hover:text-primary"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        </td>
      </tr>
      {open && (
        <tr className={cn('border-b border-border bg-muted/20', STATUS_ROW_BASE, toneKey && STATUS_DETAIL_CLASS[toneKey])}>
          <td />
          <td colSpan={SUMMARY.length + 2} className="px-2 pb-4 pt-2">
            <div className="flex items-start gap-4">
              <dl className="grid flex-1 gap-x-8 gap-y-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
                {RELATION_TEXT_FIELDS.filter((f) => !SUMMARY_KEYS.has(f.key)).map((f) => (
                  <div key={f.key} className={cn(f.key === 'whyTheyFit' && 'sm:col-span-2 lg:col-span-3')}>
                    <dt className="text-muted-foreground">{f.label}</dt>
                    <dd className="mt-0.5">
                      <Value text={r[f.key]} />
                    </dd>
                  </div>
                ))}
                {r.type === 'sponsor' && (
                  <>
                    <div>
                      <dt className="text-muted-foreground">Bounty</dt>
                      <dd className="mt-0.5">{formatBounty(r.bountyMyr)}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Ops</dt>
                      <dd className="mt-0.5">{r.opsMyr === null ? '—' : formatRM(r.opsMyr)}</dd>
                    </div>
                    <div className="text-muted-foreground">
                      <DocLink href={r.sponsorshipFormUrl} label="Sponsorship form" />
                      {/* Replaced by notes; older rows may still have a link */}
                      {r.proofOfPaymentUrl && <DocLink href={r.proofOfPaymentUrl} label="Proof of payment" />}
                    </div>
                  </>
                )}
                {(r.type === 'partner' || r.type === 'speaker') && (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <dt className="text-muted-foreground">{r.type === 'speaker' ? 'Talk details' : 'Value provided'}</dt>
                    <dd className="mt-0.5">
                      <Value text={r.valueProvided} />
                    </dd>
                  </div>
                )}
              </dl>
              <RowActions relation={r} onEdit={onEdit} onDelete={onDelete} />
            </div>
            <RowNotes relation={r} version={notesVersion} />
          </td>
        </tr>
      )}
    </>
  );
}

function ActionButton({ onClick, icon: Icon, children }: { onClick: () => void; icon: typeof Plus; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-primary">
      <Icon className="h-3 w-3" />
      {children}
    </button>
  );
}

/** Small dialog to add an event (a Notion `Project` option). */
function AddEventDialog({ open, onOpenChange, onAdd }: { open: boolean; onOpenChange: (open: boolean) => void; onAdd: (name: string) => Promise<void> }) {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      await onAdd(name.trim());
      toast({
        title: 'Event added',
        description: `"${name.trim()}" is now an event in External Relations.`,
      });
      setName('');
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Couldn't add event",
        description: (err as Error).message,
        variant: 'destructive',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent style={{ borderRadius: 0 }} className="max-w-sm border-border">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Add event</DialogTitle>
          <DialogDescription className="text-xs">Sponsors, partners and speakers are grouped under events.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Tech Week 2027"
            maxLength={100}
            aria-label="Event name"
            style={{ borderRadius: 0 }}
            className="h-9 text-xs"
          />
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" style={{ borderRadius: 0 }} onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" size="sm" style={{ borderRadius: 0 }} disabled={!name.trim() || saving}>
              {saving ? 'Adding…' : 'Add event'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The whole page, or with `project` just that event's section (embedded in its flagship page). */
export function ExternalRelationsView({ project }: { project?: string } = {}) {
  const { data: relations, events, isLoading, error, save, update, remove, addEvent, applyChanges } = useExternalRelations();
  const usedTiers = relations.map((r) => r.askFor);
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ExternalRelation | null>(null);
  /** Event a new relation is added to ("" = none). */
  const [addingTo, setAddingTo] = useState('');
  /** Event whose table is open ("" = no event), or null. */
  const [tableEvent, setTableEvent] = useState<string | null>(null);
  const [addEventOpen, setAddEventOpen] = useState(false);
  const [deleting, setDeleting] = useState<ExternalRelation | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  const [notesVersion, setNotesVersion] = useState(0);

  const handleDelete = async () => {
    if (!deleting) return;
    setDeletePending(true);
    try {
      await remove(deleting.id);
      toast({
        title: 'Relation deleted',
        description: `"${deleting.name}" was moved to Notion's trash.`,
      });
      setDeleting(null);
    } catch (err) {
      toast({
        title: "Couldn't delete",
        description: (err as Error).message,
        variant: 'destructive',
      });
    } finally {
      setDeletePending(false);
    }
  };

  const rowsFor = (event: string) => relations.filter((r) => (r.project ?? '') === event);
  // Every event, then "No event" when some rows have none
  const sections = project ? [project] : [...events, ...(relations.some((r) => !r.project || !events.includes(r.project)) ? [''] : [])];
  // A row tagged with an event that no longer exists shows under "No event"
  const sectionRows = (event: string) => (event ? rowsFor(event) : relations.filter((r) => !r.project || !events.includes(r.project)));

  const skeleton = (
    <div className="divide-y divide-border">
      {[1, 2].map((i) => (
        <div key={i} className="space-y-2 py-4">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  );

  return (
    <div className="space-y-12">
      {!project && (
      <header className="border-b border-border pb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-serif text-3xl font-semibold leading-tight sm:text-4xl">External Relations</h1>
            <p className="mt-2 max-w-prose text-sm text-muted-foreground">
              Sponsors, partners and speakers by event, from the External Relations database in Notion.
            </p>
          </div>
          <button
            onClick={() => setAddEventOpen(true)}
            style={{ borderRadius: 0 }}
            className="flex w-fit items-center gap-2 border border-border bg-background px-4 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-primary hover:text-primary"
          >
            <Plus className="h-3.5 w-3.5" />
            Add event
          </button>
        </div>
      </header>
      )}

      {error ? (
        <div className="flex items-center gap-2 text-xs text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>Couldn't load external relations — try refreshing.</span>
        </div>
      ) : isLoading ? (
        skeleton
      ) : sections.length === 0 ? (
        <p className="text-xs text-muted-foreground">No events yet. Add one to start adding sponsors, partners and speakers.</p>
      ) : (
        sections.map((event) => {
          const rows = sectionRows(event);
          const sponsors = rows.filter((r) => r.type === 'sponsor');
          return (
            <section key={event || '__none'}>
              <SectionHeader
                title={event || 'No event'}
                meta={`${rows.length} · ${formatBounty(sum(sponsors.map((s) => s.bountyMyr)))} bounty · ${formatRM(sum(sponsors.map((s) => s.opsMyr)))} ops`}
                action={
                  <>
                    <ActionButton
                      icon={Plus}
                      onClick={() => {
                        setEditing(null);
                        setAddingTo(event);
                        setDialogOpen(true);
                      }}
                    >
                      Add relation
                    </ActionButton>
                    <button
                      type="button"
                      onClick={() => setTableEvent(event)}
                      style={{ borderRadius: 0 }}
                      className="flex items-center gap-1.5 border border-primary/60 bg-primary/10 px-3 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
                    >
                      <Table2 className="h-3.5 w-3.5" />
                      Edit as table
                    </button>
                  </>
                }
              />
              {!event && <p className="mb-2 text-xs text-muted-foreground">These rows have no event. Use Edit as table to set the Event column.</p>}
              {rows.length === 0 ? (
                <p className="py-2 text-xs text-muted-foreground">No relations for {event} yet.</p>
              ) : (
                <div className="space-y-6">
                  {GROUPS.map((g) => {
                    const groupRows = rows.filter((r) => r.type === g.type);
                    if (groupRows.length === 0) return null;
                    return (
                      <div key={g.title}>
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          {g.title} <span className="font-normal">· {groupRows.length}</span>
                        </h3>
                        <div className="overflow-x-auto">
                          <table className="mt-2 w-full border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                                <th className="w-6" />
                                {SUMMARY.map((c, i) => (
                                  <th key={c.key} className={cn('px-3 py-2 font-semibold', i > 0 && 'border-l border-border/60')}>
                                    {c.label}
                                  </th>
                                ))}
                                <th className="border-l border-border/60 px-3 py-2 font-semibold">Notes</th>
                                <th className="w-8">
                                  <span className="sr-only">Edit</span>
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {groupRows.map((r) => (
                                <RelationRow
                                  key={r.id}
                                  relation={r}
                                  notesVersion={notesVersion}
                                  usedTiers={usedTiers}
                                  onTierChange={(tier) => update(r.id, { askFor: tier })}
                                  onEdit={() => {
                                    setEditing(r);
                                    setDialogOpen(true);
                                  }}
                                  onDelete={() => setDeleting(r)}
                                />
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })
      )}

      <ExternalRelationDialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) setNotesVersion((v) => v + 1);
        }}
        relation={editing}
        usedTiers={usedTiers}
        // New rows are tagged with the section's event; edits leave the tag alone
        onSave={(input, id) => save(id || !addingTo ? input : { ...input, project: addingTo }, id)}
      />

      <RelationsTableDialog
        open={tableEvent !== null}
        onOpenChange={(open) => !open && setTableEvent(null)}
        event={tableEvent ?? ''}
        relations={tableEvent === null ? [] : sectionRows(tableEvent)}
        usedTiers={usedTiers}
        onApply={applyChanges}
      />

      <AddEventDialog open={addEventOpen} onOpenChange={setAddEventOpen} onAdd={addEvent} />

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && !deletePending && setDeleting(null)}>
        <AlertDialogContent style={{ borderRadius: 0 }} className="border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-serif text-lg font-semibold">Delete relation</AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground">
              &ldquo;{deleting?.name}&rdquo; will be moved to Notion&apos;s trash. It can be restored from the trash in Notion for 30 days.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 gap-2">
            <AlertDialogCancel style={{ borderRadius: 0 }} disabled={deletePending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              style={{ borderRadius: 0 }}
              disabled={deletePending}
              onClick={(e) => {
                // Keep the dialog open until Notion confirms
                e.preventDefault();
                void handleDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletePending ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
