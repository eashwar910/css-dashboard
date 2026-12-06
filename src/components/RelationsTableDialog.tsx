import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { parseTsv } from '@/lib/tsv';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import type { ExternalRelation, ExternalRelationInput, RelationType } from '@/hooks/useExternalRelations';

// ─────────────────────────────────────────────────────────────────────────────
// Spreadsheet-style editor for one event's relations. Every cell is a text
// input; pasting a block copied from Excel / Google Sheets fills cells from
// the one pasted into, adding rows as needed. Save diffs against the loaded
// rows and sends only creates, changed fields and deletes.
// ─────────────────────────────────────────────────────────────────────────────

const COLUMNS = [
  { key: 'name', label: 'Name', width: 'min-w-[180px]' },
  { key: 'type', label: 'Type', width: 'min-w-[96px]' },
  { key: 'bountyMyr', label: 'Bounty (MYR)', width: 'min-w-[100px]' },
  { key: 'opsMyr', label: 'Ops (MYR)', width: 'min-w-[100px]' },
  { key: 'sponsorshipFormUrl', label: 'Sponsorship form', width: 'min-w-[180px]' },
  { key: 'valueProvided', label: 'Value / talk details', width: 'min-w-[220px]' },
  { key: 'project', label: 'Event', width: 'min-w-[110px]' },
] as const;

type Col = (typeof COLUMNS)[number]['key'];
type Cells = Record<Col, string>;
interface Row {
  key: number;
  /** The Notion page, for loaded rows. */
  id?: string;
  cells: Cells;
}

const TYPE_LABEL: Record<RelationType, string> = { sponsor: 'Sponsor', partner: 'Partner', speaker: 'Speaker' };

function toCells(r: ExternalRelation): Cells {
  return {
    name: r.name,
    type: r.type ? TYPE_LABEL[r.type] : '',
    bountyMyr: r.bountyMyr?.toString() ?? '',
    opsMyr: r.opsMyr?.toString() ?? '',
    sponsorshipFormUrl: r.sponsorshipFormUrl ?? '',
    valueProvided: r.valueProvided ?? '',
    project: r.project ?? '',
  };
}

const blank = (project: string): Cells => ({ name: '', type: '', bountyMyr: '', opsMyr: '', sponsorshipFormUrl: '', valueProvided: '', project });

/** "RM 1,200.50" → 1200.5; "" → null; anything else → NaN. */
function parseAmount(text: string): number | null {
  const cleaned = text.replace(/rm|myr|,|\s/gi, '');
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
}

/** The input for a row, or the columns that are invalid. */
function parseRow(cells: Cells, events: string[]): { input: ExternalRelationInput; bad: Col[] } {
  const bad: Col[] = [];
  const type = (Object.keys(TYPE_LABEL) as RelationType[]).find((t) => t === cells.type.trim().toLowerCase());
  const bountyMyr = parseAmount(cells.bountyMyr);
  const opsMyr = parseAmount(cells.opsMyr);
  const project = cells.project.trim() === '' ? null : events.find((e) => e.toLowerCase() === cells.project.trim().toLowerCase());
  const link = cells.sponsorshipFormUrl.trim();
  if (!cells.name.trim()) bad.push('name');
  if (!type) bad.push('type');
  if (Number.isNaN(bountyMyr)) bad.push('bountyMyr');
  if (Number.isNaN(opsMyr)) bad.push('opsMyr');
  if (link && !/^https?:\/\/\S+$/i.test(link)) bad.push('sponsorshipFormUrl');
  if (project === undefined) bad.push('project');
  return {
    input: {
      name: cells.name.trim(),
      type: type ?? 'sponsor',
      bountyMyr,
      opsMyr,
      sponsorshipFormUrl: link || null,
      valueProvided: cells.valueProvided.trim() || null,
      project: project ?? null,
    },
    bad,
  };
}

/** Nothing typed apart from the prefilled event. */
const isBlank = (cells: Cells) => COLUMNS.every((c) => c.key === 'project' || cells[c.key].trim() === '');

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Event the table shows; "" for relations with no event. New rows start in it. */
  event: string;
  relations: ExternalRelation[];
  events: string[];
  onApply: (changes: { create: ExternalRelationInput[]; update: { id: string; input: Partial<ExternalRelationInput> }[]; remove: string[] }) => Promise<void>;
}

export function RelationsTableDialog({ open, onOpenChange, event, relations, events, onApply }: Props) {
  const { toast } = useToast();
  const [rows, setRows] = useState<Row[]>([]);
  const [badCells, setBadCells] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const nextKey = useRef(0);
  const newRow = (cells: Cells = blank(event)): Row => ({ key: nextKey.current++, cells });

  // Load the rows each time the table opens, plus a blank row to type into
  useEffect(() => {
    if (!open) return;
    setRows([...relations.map((r) => ({ ...newRow(toCells(r)), id: r.id })), newRow()]);
    setBadCells(new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const original = new Map(relations.map((r) => [r.id, toCells(r)]));

  const setCell = (rowIdx: number, col: Col, value: string) =>
    setRows((rs) => rs.map((r, i) => (i === rowIdx ? { ...r, cells: { ...r.cells, [col]: value } } : r)));

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>, rowIdx: number, colIdx: number) => {
    const text = e.clipboardData.getData('text/plain');
    if (!/[\t\n]/.test(text.replace(/\r?\n$/, ''))) return; // one value: normal paste
    e.preventDefault();
    let grid = parseTsv(text);
    // Skip a pasted header row
    if (grid[0]?.[0]?.trim().toLowerCase() === 'name') grid = grid.slice(1);
    setRows((rs) => {
      const next = [...rs];
      grid.forEach((values, r) => {
        const at = rowIdx + r;
        if (!next[at]) next.splice(at, 0, newRow());
        const cells = { ...next[at].cells };
        values.forEach((v, c) => {
          const col = COLUMNS[colIdx + c];
          if (col) cells[col.key] = v.trim();
        });
        next[at] = { ...next[at], cells };
      });
      // Keep a blank row at the end to type into
      if (!isBlank(next[next.length - 1].cells)) next.push(newRow());
      return next;
    });
  };

  const handleSave = async () => {
    const changes = { create: [] as ExternalRelationInput[], update: [] as { id: string; input: Partial<ExternalRelationInput> }[], remove: [] as string[] };
    const bad = new Set<string>();
    rows.forEach((row) => {
      const before = row.id ? original.get(row.id) : undefined;
      if (!before && isBlank(row.cells)) return;
      const changed = COLUMNS.filter((c) => !before || before[c.key] !== row.cells[c.key]).map((c) => c.key);
      if (changed.length === 0) return;
      const { input, bad: badCols } = parseRow(row.cells, events);
      badCols.forEach((c) => bad.add(`${row.key}:${c}`));
      if (badCols.length) return;
      if (!row.id) changes.create.push(input);
      else changes.update.push({ id: row.id, input: Object.fromEntries(changed.map((c) => [c, input[c]])) });
    });
    const kept = new Set(rows.map((r) => r.id));
    changes.remove = relations.filter((r) => !kept.has(r.id)).map((r) => r.id);
    setBadCells(bad);
    if (bad.size) {
      toast({ title: 'Fix the highlighted cells', description: 'Nothing was saved.', variant: 'destructive' });
      return;
    }
    if (!changes.create.length && !changes.update.length && !changes.remove.length) return onOpenChange(false);
    setSaving(true);
    try {
      await onApply(changes);
      toast({ title: 'Table saved', description: `${changes.create.length} added, ${changes.update.length} edited, ${changes.remove.length} deleted in Notion.` });
      onOpenChange(false);
    } catch (err) {
      toast({ title: "Couldn't save everything", description: `${(err as Error).message}. Rows saved before the error were kept; reopen the table to check.`, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const removedCount = relations.filter((r) => !rows.some((row) => row.id === r.id)).length;

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent style={{ borderRadius: 0 }} className="flex max-h-[90vh] max-w-6xl flex-col border-border">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">{event || 'No event'}: edit as table</DialogTitle>
          <DialogDescription className="text-xs">
            Paste cells copied from Excel or Google Sheets into any cell, in the column order below. Type is Sponsor, Partner or Speaker.
            Notes are edited per relation, not here.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-auto border border-border">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-muted">
              <tr>
                <th className="w-8 border-b border-r border-border px-1 py-1.5 text-muted-foreground">#</th>
                {COLUMNS.map((c) => (
                  <th key={c.key} className={cn('border-b border-r border-border px-2 py-1.5 text-left font-semibold', c.width)}>
                    {c.label}
                  </th>
                ))}
                <th className="w-8 border-b border-border">
                  <span className="sr-only">Delete row</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIdx) => (
                <tr key={row.key}>
                  <td className="border-b border-r border-border bg-muted/50 text-center text-muted-foreground">{rowIdx + 1}</td>
                  {COLUMNS.map((c, colIdx) => (
                    <td key={c.key} className="border-b border-r border-border p-0">
                      <input
                        value={row.cells[c.key]}
                        onChange={(e) => setCell(rowIdx, c.key, e.target.value)}
                        onPaste={(e) => handlePaste(e, rowIdx, colIdx)}
                        list={c.key === 'type' ? 'relation-types' : c.key === 'project' ? 'relation-events' : undefined}
                        aria-label={`${c.label}, row ${rowIdx + 1}`}
                        disabled={saving}
                        className={cn(
                          'w-full bg-transparent px-2 py-1.5 outline-none focus:bg-primary/5 focus:ring-1 focus:ring-inset focus:ring-primary',
                          badCells.has(`${row.key}:${c.key}`) && 'bg-destructive/10 ring-1 ring-inset ring-destructive'
                        )}
                      />
                    </td>
                  ))}
                  <td className="border-b border-border text-center">
                    <button
                      type="button"
                      onClick={() => setRows((rs) => rs.filter((_, i) => i !== rowIdx))}
                      disabled={saving}
                      title="Delete row"
                      aria-label={`Delete row ${rowIdx + 1}`}
                      className="p-1 text-muted-foreground transition-colors hover:text-destructive"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <datalist id="relation-types">
            {Object.values(TYPE_LABEL).map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <datalist id="relation-events">
            {events.map((e) => (
              <option key={e} value={e} />
            ))}
          </datalist>
        </div>

        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setRows((rs) => [...rs, newRow()])}
            disabled={saving}
            className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-primary"
          >
            <Plus className="h-3 w-3" />
            Add row
          </button>
          {removedCount > 0 && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <AlertCircle className="h-3.5 w-3.5" />
              {removedCount} deleted row{removedCount === 1 ? '' : 's'} will move to Notion's trash on save.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" style={{ borderRadius: 0 }} onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button type="button" size="sm" style={{ borderRadius: 0 }} onClick={() => void handleSave()} disabled={saving}>
            {saving ? 'Saving…' : 'Save table'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
