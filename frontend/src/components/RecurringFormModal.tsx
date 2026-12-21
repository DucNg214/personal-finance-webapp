import { X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { recurringApi } from '../api/services';
import { useToast } from '../context/toastContextStore';
import type {
  RecurringFrequency,
  RecurringTransaction,
  TransactionType,
  Wallet,
} from '../types';
import { extractErrorMessage, getTodayVN } from '../utils/format';
import ModalFrame from './ModalFrame';

interface FlatCategory {
  id: number;
  label: string;
  type: TransactionType;
}

interface RecurringFormModalProps {
  editingRecurring: RecurringTransaction | null;
  wallets: Wallet[];
  flatCategories: FlatCategory[];
  onDismiss: () => void;
  onSaved: () => Promise<void>;
}

export default function RecurringFormModal({
  editingRecurring,
  wallets,
  flatCategories,
  onDismiss,
  onSaved,
}: RecurringFormModalProps) {
  const usableWallets = useMemo(
    () =>
      wallets.filter(
        (w) =>
          (!w.isArchived && !w.reviewRequired) ||
          (editingRecurring && w.id === editingRecurring.walletId),
      ),
    [wallets, editingRecurring],
  );

  const initialWalletId = editingRecurring
    ? String(editingRecurring.walletId)
    : usableWallets[0]
      ? String(usableWallets[0].id)
      : '';
  const initialType: TransactionType = editingRecurring?.type ?? 'EXPENSE';
  const initialWalletObj = usableWallets.find(
    (w) => String(w.id) === initialWalletId,
  );
  const initialCatKind =
    initialWalletObj?.type === 'CREDIT_CARD' ? 'EXPENSE' : initialType;

  const [rType, setRType] = useState<TransactionType>(initialType);
  const [rWalletId, setRWalletId] = useState(initialWalletId);
  const [rCategoryId, setRCategoryId] = useState(
    editingRecurring
      ? String(editingRecurring.category.id)
      : String(flatCategories.find((c) => c.type === initialCatKind)?.id ?? ''),
  );
  const [rAmount, setRAmount] = useState(editingRecurring?.amount ?? '');
  const [rFrequency, setRFrequency] = useState<RecurringFrequency>(
    editingRecurring?.frequency ?? 'MONTHLY',
  );
  const [rStartDate, setRStartDate] = useState(
    editingRecurring
      ? editingRecurring.startDate.slice(0, 10)
      : getTodayVN(),
  );
  const [rEndDate, setREndDate] = useState(
    editingRecurring?.endDate ? editingRecurring.endDate.slice(0, 10) : '',
  );
  const [rNote, setRNote] = useState(editingRecurring?.note ?? '');
  const [submitting, setSubmitting] = useState(false);

  const { showToast } = useToast();

  const recurringWallet = wallets.find((w) => w.id === Number(rWalletId));
  const recurringCategoryType =
    recurringWallet?.type === 'CREDIT_CARD' ? 'EXPENSE' : rType;
  const recurringCategories = useMemo(
    () => flatCategories.filter((c) => c.type === recurringCategoryType),
    [flatCategories, recurringCategoryType],
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        walletId: Number(rWalletId),
        categoryId: Number(rCategoryId),
        type: rType,
        amount: Number(rAmount),
        frequency: rFrequency,
        startDate: rStartDate,
        endDate: rEndDate || undefined,
        note: rNote.trim(),
      };
      if (editingRecurring) {
        await recurringApi.update(editingRecurring.id, {
          ...payload,
          endDate: rEndDate || null,
        });
        showToast('success', 'Đã cập nhật lịch định kỳ');
      } else {
        await recurringApi.create(payload);
        showToast('success', 'Đã tạo lịch giao dịch định kỳ');
      }
      onDismiss();
      await onSaved();
    } catch (err) {
      showToast('error', 'Lưu lịch định kỳ thất bại', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalFrame label="Lịch định kỳ" onDismiss={onDismiss}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">
            {editingRecurring
              ? 'Chỉnh sửa lịch giao dịch định kỳ'
              : 'Thêm lịch giao dịch định kỳ'}
          </h3>
          <button
            aria-label="Đóng"
            type="button"
            onClick={onDismiss}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="finance-form space-y-4">
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setRType('EXPENSE');
                const first = flatCategories.find((c) => c.type === 'EXPENSE');
                setRCategoryId(first ? String(first.id) : '');
              }}
              className={`rounded-lg py-2 text-sm font-semibold ${
                rType === 'EXPENSE'
                  ? 'bg-rose-600 text-white'
                  : 'text-slate-600'
              }`}
            >
              Chi tiêu
            </button>
            <button
              type="button"
              onClick={() => {
                setRType('INCOME');
                const kind =
                  recurringWallet?.type === 'CREDIT_CARD'
                    ? 'EXPENSE'
                    : 'INCOME';
                const first = flatCategories.find((c) => c.type === kind);
                setRCategoryId(first ? String(first.id) : '');
              }}
              className={`rounded-lg py-2 text-sm font-semibold ${
                rType === 'INCOME'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-600'
              }`}
            >
              {recurringWallet?.type === 'CREDIT_CARD'
                ? 'Hoàn tiền'
                : 'Thu nhập'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="RecurringModal-wallet"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Ví
              </label>
              <select
                id="RecurringModal-wallet"
                required
                value={rWalletId}
                onChange={(e) => {
                  const nextWalletId = e.target.value;
                  setRWalletId(nextWalletId);
                  const kind =
                    wallets.find((w) => w.id === Number(nextWalletId))?.type ===
                    'CREDIT_CARD'
                      ? 'EXPENSE'
                      : rType;
                  setRCategoryId(
                    String(
                      flatCategories.find((c) => c.type === kind)?.id ?? '',
                    ),
                  );
                }}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              >
                {usableWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="RecurringModal-frequency"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Tần suất
              </label>
              <select
                id="RecurringModal-frequency"
                value={rFrequency}
                onChange={(e) =>
                  setRFrequency(e.target.value as RecurringFrequency)
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              >
                <option value="DAILY">Hằng ngày</option>
                <option value="WEEKLY">Hằng tuần</option>
                <option value="MONTHLY">Hằng tháng</option>
                <option value="YEARLY">Hằng năm</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="RecurringModal-category"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Danh mục
            </label>
            <select
              id="RecurringModal-category"
              required
              value={rCategoryId}
              onChange={(e) => setRCategoryId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
            >
              {recurringCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="RecurringModal-amount"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Số tiền ({recurringWallet?.currency ?? 'VND'})
              </label>
              <input
                id="RecurringModal-amount"
                type="number"
                min={recurringWallet?.currency === 'VND' ? 1 : 0.01}
                step={recurringWallet?.currency === 'VND' ? 1 : 0.01}
                required
                value={rAmount}
                onChange={(e) => setRAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label
                htmlFor="RecurringModal-start"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Ngày bắt đầu
              </label>
              <input
                id="RecurringModal-start"
                type="date"
                required
                value={rStartDate}
                onChange={(e) => setRStartDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="RecurringModal-end"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Ngày kết thúc (tùy chọn)
            </label>
            <input
              id="RecurringModal-end"
              type="date"
              value={rEndDate}
              onChange={(e) => setREndDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="RecurringModal-note"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Ghi chú
            </label>
            <input
              id="RecurringModal-note"
              type="text"
              value={rNote}
              onChange={(e) => setRNote(e.target.value)}
              placeholder="Ví dụ: Tiền Internet FPT"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting
                ? 'Đang lưu...'
                : editingRecurring
                  ? 'Lưu thay đổi'
                  : 'Tạo lịch định kỳ'}
            </button>
          </div>
        </form>
      </div>
    </ModalFrame>
  );
}
