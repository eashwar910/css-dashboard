import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Minus, Plus, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { parseTsv } from '@/lib/tsv';
import { RELATION_TEXT_FIELDS, STATUS_TEXT_CLASS, statusOptions, statusRowClass, statusTone, tierOptions, withCurrent, type RelationTextField } from '@/lib/relationFields';
import { useTeamMembers } from '@/hooks/useTeamMembers';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import type { ExternalRelation, ExternalRelationInput } from '@/hooks/useExternalRelations';

// ─────────────────────────────────────────────────────────────────────────────
// Spreadsheet-style editor for one event's relations. Every cell but Status, Contacted by and Sponsorship Tier is a text
// input; pasting a block copied from Excel / Google Sheets fills cells from
// the one pasted into, adding rows as needed. Save diffs against the loaded
// rows and sends only creates, changed fields and deletes.
// ─────────────────────────────────────────────────────────────────────────────

const COLUMNS = [
  { key: 'name', label: 'Company', width: 'min-w-[160px]' },
  ...RELATION_TEXT_FIELDS.map((f) => ({
    key: f.key,
    label: f.label,
    width: f.key === 'whyTheyFit' ? 'min-w-[260px]' : 'min-w-[130px]',
  })),
] as const satisfies readonly { key: string; label: string; width: string }[];

type Col = 'name' | RelationTextField;
type Cells = Record<Col, string>;
interface Row {
  key: number;
  /** The Notion page, for loaded rows. */
  id?: string;
  cells: Cells;
}

function toCells(r: ExternalRelation): Cells {
  return Object.fromEntries(COLUMNS.map((c) => [c.key, r[c.key] ?? ''])) as Cells;
}

const blank = (): Cells => Object.fromEntries(COLUMNS.map((c) => [c.key, ''])) as Cells;

/** Nothing typed in the row. */
const isBlank = (cells: Cells) => COLUMNS.every((c) => cells[c.key].trim() === '');

/** A header cell's column, matched loosely: "Why they fit" matches "Why they fit (evidence)", "Name" matches Company. */
function headerColumn(text: string): Col | undefined {
  const t = text
    .trim()
    .toLowerCase()
    .replace(/\s*\(.*\)$/, '');
  if (!t) return undefined;
  if (t === 'name') return 'name';
  if (t === 'ask for') return 'askFor'; // the outreach sheet's old header
  return COLUMNS.find((c) => c.label.toLowerCase().replace(/\s*\(.*\)$/, '') === t)?.key;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Event the table shows; "" for relations with no event. New rows are sponsors in it. */
  event: string;
  relations: ExternalRelation[];
  /** Tiers already used on any row, offered in the Sponsorship Tier dropdown. */
  usedTiers?: (string | null)[];
  onApply: (changes: { create: ExternalRelationInput[]; update: { id: string; input: Partial<ExternalRelationInput> }[]; remove: string[] }) => Promise<void>;
}

export function RelationsTableDialog({ open, onOpenChange, event, relations, usedTiers = [], onApply }: Props) {
  const { toast } = useToast();
  const memberNames = useTeamMembers().data.map((m) => m.name);
  const [rows, setRows] = useState<Row[]>([]);
  const [badCells, setBadCells] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const nextKey = useRef(0);
  const newRow = (cells: Cells = blank()): Row => ({
    key: nextKey.current++,
    cells,
  });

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
    // A pasted header row maps columns by name (extra columns such as "#" are skipped); otherwise fill from this cell
    const header = grid[0]?.map(headerColumn) ?? [];
    const byHeader = header.filter(Boolean).length >= 2;
    const columnAt = (c: number): Col | undefined => (byHeader ? header[c] : COLUMNS[colIdx + c]?.key);
    if (byHeader) grid = grid.slice(1);
    setRows((rs) => {
      const next = [...rs];
      grid.forEach((values, r) => {
        const at = rowIdx + r;
        if (!next[at]) next.splice(at, 0, newRow());
        const cells = { ...next[at].cells };
        values.forEach((v, c) => {
          const col = columnAt(c);
          if (col) cells[col] = v.trim();
        });
        next[at] = { ...next[at], cells };
      });
      // Keep a blank row at the end to type into
      if (!isBlank(next[next.length - 1].cells)) next.push(newRow());
      return next;
    });
  };

  const handleSave = async () => {
    const changes = {
      create: [] as ExternalRelationInput[],
      update: [] as { id: string; input: Partial<ExternalRelationInput> }[],
      remove: [] as string[],
    };
    const bad = new Set<string>();
    rows.forEach((row) => {
      const before = row.id ? original.get(row.id) : undefined;
      if (!before && isBlank(row.cells)) return;
      const changed = COLUMNS.filter((c) => !before || before[c.key] !== row.cells[c.key]).map((c) => c.key);
      if (changed.length === 0) return;
      if (!row.cells.name.trim()) {
        bad.add(`${row.key}:name`);
        return;
      }
      const value = (c: Col) => (c === 'name' ? row.cells.name.trim() : row.cells[c].trim() || null);
      if (!row.id)
        changes.create.push({
          type: 'sponsor',
          project: event || null,
          ...Object.fromEntries(COLUMNS.map((c) => [c.key, value(c.key)])),
          name: row.cells.name.trim(),
        });
      else
        changes.update.push({
          id: row.id,
          input: Object.fromEntries(changed.map((c) => [c, value(c)])),
        });
    });
    const kept = new Set(rows.map((r) => r.id));
    changes.remove = relations.filter((r) => !kept.has(r.id)).map((r) => r.id);
    setBadCells(bad);
    if (bad.size) {
      toast({
        title: 'Every row needs a company',
        description: 'Fill in the highlighted cells. Nothing was saved.',
        variant: 'destructive',
      });
      return;
    }
    if (!changes.create.length && !changes.update.length && !changes.remove.length) return onOpenChange(false);
    setSaving(true);
    try {
      await onApply(changes);
      toast({
        title: 'Table saved',
        description: `${changes.create.length} added, ${changes.update.length} edited, ${changes.remove.length} deleted in Notion.`,
      });
      onOpenChange(false);
    } catch (err) {
      toast({
        title: "Couldn't save everything",
        description: `${(err as Error).message}. Rows saved before the error were kept; reopen the table to check.`,
        variant: 'destructive',
      });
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
            Paste cells copied from Excel or Google Sheets into any cell. Copy the header row too and columns are matched by name. New rows are added as
            sponsors. Notes, type and amounts are edited per relation.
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
                <tr key={row.key} className={statusRowClass(row.cells.status)}>
                  <td className={cn('border-b border-r border-border bg-muted/50 text-center text-muted-foreground', statusTone(row.cells.status) && 'bg-transparent')}>
                    {rowIdx + 1}
                  </td>
                  {COLUMNS.map((c, colIdx) => (
                    <td key={c.key} className="border-b border-r border-border p-0">
                      {c.key === 'status' || c.key === 'contactedBy' || c.key === 'askFor' ? (
                        <select
                          value={row.cells[c.key]}
                          onChange={(e) => setCell(rowIdx, c.key, e.target.value)}
                          aria-label={`${c.label}, row ${rowIdx + 1}`}
                          disabled={saving}
                          className={cn(
                            'w-full bg-transparent px-1.5 py-1.5 outline-none focus:bg-primary/5 focus:ring-1 focus:ring-inset focus:ring-primary [&>option]:bg-background [&>option]:font-normal [&>option]:text-foreground',
                            // Status reads in the row's colour
                            c.key === 'status' && statusTone(row.cells.status) && STATUS_TEXT_CLASS[statusTone(row.cells.status)!],
                          )}
                        >
                          <option value="" />
                          {(c.key === 'status'
                            ? statusOptions(row.cells.status)
                            : c.key === 'askFor'
                              ? tierOptions(row.cells.askFor, usedTiers)
                              : withCurrent(memberNames, row.cells.contactedBy)
                          ).map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      ) : (
                      <input
                        value={row.cells[c.key]}
                        onChange={(e) => setCell(rowIdx, c.key, e.target.value)}
                        onPaste={(e) => handlePaste(e, rowIdx, colIdx)}
                        aria-label={`${c.label}, row ${rowIdx + 1}`}
                        disabled={saving}
                        className={cn(
                          'w-full bg-transparent px-2 py-1.5 outline-none focus:bg-primary/5 focus:ring-1 focus:ring-inset focus:ring-primary',
                          badCells.has(`${row.key}:${c.key}`) && 'bg-destructive/10 ring-1 ring-inset ring-destructive',
                        )}
                      />
                      )}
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
        </div>

        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col items-start gap-1">
            <button
              type="button"
              onClick={() => setRows((rs) => [...rs, newRow()])}
              disabled={saving}
              className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-primary"
            >
              <Plus className="h-3 w-3" />
              Add row
            </button>
            <button
              type="button"
              onClick={() => setRows((rs) => rs.slice(0, -1))}
              disabled={saving || rows.length === 0}
              className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-destructive disabled:opacity-50"
            >
              <Minus className="h-3 w-3" />
              Delete row
            </button>
          </div>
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
