import { useState } from 'react';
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

const GROUPS: { type: RelationType | null; title: string; icon: typeof Handshake }[] = [
  { type: 'sponsor', title: 'Sponsors', icon: Handshake },
  { type: 'partner', title: 'Partners', icon: Gift },
  { type: 'speaker', title: 'Speakers', icon: Mic },
  { type: null, title: 'Needs a type', icon: HelpCircle },
];

/** One relation: its fields by type, notes toggle and actions. */
function RelationRow({ relation: r, notesVersion, onEdit, onDelete }: { relation: ExternalRelation; notesVersion: number; onEdit: () => void; onDelete: () => void }) {
  const Icon = GROUPS.find((g) => g.type === r.type)?.icon ?? HelpCircle;
  return (
    <article className="flex items-start gap-4 py-4">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-medium text-foreground">{r.name}</h3>
        {r.type === 'sponsor' ? (
          <div className="mt-1.5 grid gap-x-8 gap-y-1 text-xs text-muted-foreground sm:grid-cols-2 lg:grid-cols-4">
            <span>
              Bounty: <span className="text-foreground">{formatBounty(r.bountyMyr)}</span>
            </span>
            <span>
              Ops: <span className="text-foreground">{r.opsMyr === null ? '—' : formatRM(r.opsMyr)}</span>
            </span>
            <DocLink href={r.sponsorshipFormUrl} label="Sponsorship form" />
            {/* Replaced by notes; older rows may still have a link */}
            {r.proofOfPaymentUrl && <DocLink href={r.proofOfPaymentUrl} label="Proof of payment" />}
          </div>
        ) : r.type ? (
          <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
            {r.valueProvided ?? (r.type === 'speaker' ? 'Talk details not added yet.' : 'Value provided not added yet.')}
          </p>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">No Sponsor/Partner/Speaker type yet. Edit to choose.</p>
        )}
        <RowNotes relation={r} version={notesVersion} />
      </div>
      <RowActions relation={r} onEdit={onEdit} onDelete={onDelete} />
    </article>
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
      toast({ title: 'Event added', description: `"${name.trim()}" is now an event in External Relations.` });
      setName('');
      onOpenChange(false);
    } catch (err) {
      toast({ title: "Couldn't add event", description: (err as Error).message, variant: 'destructive' });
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

export function ExternalRelationsView() {
  const { data: relations, events, isLoading, error, save, remove, addEvent, applyChanges } = useExternalRelations();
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
      toast({ title: 'Relation deleted', description: `"${deleting.name}" was moved to Notion's trash.` });
      setDeleting(null);
    } catch (err) {
      toast({ title: "Couldn't delete", description: (err as Error).message, variant: 'destructive' });
    } finally {
      setDeletePending(false);
    }
  };

  const rowsFor = (event: string) => relations.filter((r) => (r.project ?? '') === event);
  // Every event, then "No event" when some rows have none
  const sections = [...events, ...(relations.some((r) => !r.project || !events.includes(r.project)) ? [''] : [])];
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
                    <ActionButton icon={Table2} onClick={() => setTableEvent(event)}>
                      Edit as table
                    </ActionButton>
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
                        <div className="divide-y divide-border">
                          {groupRows.map((r) => (
                            <RelationRow
                              key={r.id}
                              relation={r}
                              notesVersion={notesVersion}
                              onEdit={() => {
                                setEditing(r);
                                setDialogOpen(true);
                              }}
                              onDelete={() => setDeleting(r)}
                            />
                          ))}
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
        // New rows are tagged with the section's event; edits leave the tag alone
        onSave={(input, id) => save(id || !addingTo ? input : { ...input, project: addingTo }, id)}
      />

      <RelationsTableDialog
        open={tableEvent !== null}
        onOpenChange={(open) => !open && setTableEvent(null)}
        event={tableEvent ?? ''}
        relations={tableEvent === null ? [] : sectionRows(tableEvent)}
        events={events}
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
