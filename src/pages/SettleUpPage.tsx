import { useSearchParams } from 'react-router-dom';
import { SettleUpForm } from '@/components/settle-up/SettleUpForm';
import { SettlementView } from '@/components/settle-up/SettlementView';
import { useGroupStore } from '@/store/useGroupStore';
import { useAuthStore } from '@/store/useAuthStore';
import { expenseAccess } from '@/lib/expenseAccess';

export default function SettleUpPage() {
  const [searchParams] = useSearchParams();
  const editId = searchParams.get('edit');
  const settlement = useGroupStore((s) => s.settlements.find((x) => x.id === editId));
  const userId = useAuthStore((s) => s.user?.id);

  // Only the person who recorded a payment may change it, and only twice
  // (migration 0023); everyone else, and them once both edits are used, see it
  // read-only.
  if (settlement && !expenseAccess(settlement, userId).canEdit) {
    return <SettlementView settlement={settlement} />;
  }
  return <SettleUpForm />;
}
