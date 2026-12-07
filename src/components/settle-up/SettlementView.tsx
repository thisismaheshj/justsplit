import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Pencil, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';

import { useGroupStore } from '@/store/useGroupStore';
import { useAuthStore } from '@/store/useAuthStore';
import { expenseAccess } from '@/lib/expenseAccess';
import { formatCurrency } from '@/lib/currency';
import { formatLongDate } from '@/lib/date';
import type { Settlement } from '@/types';

/** "9 Nov, 7:45 pm", in the viewer's own time zone. */
function formatEditedAt(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/**
 * A recorded payment shown read-only: for anyone who did not record it, and
 * for the person who did once both edits are used (they can still delete it).
 */
export function SettlementView({ settlement }: { settlement: Settlement }) {
  const navigate = useNavigate();
  const store = useGroupStore();
  const userId = useAuthStore((s) => s.user?.id);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const currency = store.group?.currency ?? 'USD';
  const access = expenseAccess(settlement, userId);
  const from = store.people.find((p) => p.id === settlement.from);
  const to = store.people.find((p) => p.id === settlement.to);
  const recorder = settlement.createdBy ? store.people.find((p) => p.userId === settlement.createdBy) : undefined;
  const recorderName = access.isCreator ? 'you' : (recorder?.name ?? 'someone else');
  const edited = (settlement.editCount ?? 0) > 0;

  return (
    <div className="flex flex-col gap-6">
      <Card className="p-5">
        <div className="flex items-center gap-2">
          {from && <Avatar person={from} size="sm" />}
          <ArrowRight className="size-4 text-muted-foreground" aria-hidden />
          {to && <Avatar person={to} size="sm" />}
          <Badge variant="positive" className="ml-1">
            Settlement
          </Badge>
          {edited && (
            <Badge variant="outline">
              <Pencil aria-hidden />
              Edited
            </Badge>
          )}
        </div>
        <h2 className="mt-3 text-section font-semibold">
          {from?.name ?? 'Someone'} paid {to?.name ?? 'someone'}
        </h2>
        <p className="mt-1 text-page font-semibold tabular">{formatCurrency(settlement.amount, currency)}</p>
        <p className="mt-1 text-body text-muted-foreground">{formatLongDate(settlement.date)}</p>
        {settlement.note && <p className="mt-3 rounded-lg bg-muted p-3 text-body">{settlement.note}</p>}
        <p className="mt-3 text-caption text-muted-foreground">
          Recorded by {recorderName}
          {edited && settlement.editedAt && <> · edited {formatEditedAt(settlement.editedAt)}</>}
        </p>
      </Card>

      {access.isCreator ? (
        <div className="flex flex-col gap-2">
          <Button
            variant="secondary"
            className="text-negative sm:self-start"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 aria-hidden />
            Delete
          </Button>
          <p className="text-caption text-muted-foreground">
            You've used both edits, so this settlement can no longer be changed. You can still delete it.
          </p>
        </div>
      ) : (
        <p className="flex items-start gap-2 text-body text-muted-foreground">
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
          Only {recorder?.name ?? 'the person who recorded it'} can edit or delete this settlement.
        </p>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this settlement?"
        description="The payment will be removed and balances will go back to what they were. This can't be undone."
        confirmLabel="Delete"
        destructive
        onConfirm={() => {
          store.deleteSettlement(settlement.id);
          toast.success('Settlement deleted');
          navigate('/expenses', { replace: true });
        }}
      />
    </div>
  );
}
