import { X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { transactionsApi } from '../api/services';
import { useToast } from '../context/toastContextStore';
import type {
  BudgetAlert,
  Transaction,
  TransactionType,
  Wallet,
} from '../types';
import {
  extractErrorMessage,
  getTodayVN,
  getVnDayFromDate,
} from '../utils/format';
import ModalFrame from './ModalFrame';

interface FlatCategory {
  id: number;
  label: string;
  name: string;
  type: TransactionType;
}

interface TransactionFormModalProps {
  editingTx: Transaction | null;
  wallets: Wallet[];
  flatCategories: FlatCategory[];
  onDismiss: () => void;
  onSaved: (alert?: BudgetAlert) => Promise<void>;
}

export default function TransactionFormModal({
  editingTx,
  wallets,
  flatCategories,
  onDismiss,
  onSaved,
}: TransactionFormModalProps) {
  const usableWallets = useMemo(
    () =>
      wallets.filter(
        (w) =>
          (!w.isArchived && !w.reviewRequired) ||
          (editingTx && w.id === editingTx.walletId),
      ),
    [wallets, editingTx],
  );

  const initialWalletId = editingTx
    ? String(editingTx.walletId)
    : usableWallets[0]?.id
      ? String(usableWallets[0].id)
      : '';
  const initialType: TransactionType = editingTx?.type ?? 'EXPENSE';
  const initialWalletObj = usableWallets.find(
    (w) => String(w.id) === initialWalletId,
  );
  const initialCatKind =
    initialWalletObj?.type === 'CREDIT_CARD' ? 'EXPENSE' : initialType;
  const firstMatchingCat = flatCategories.find(
    (c) => c.type === initialCatKind,
  );

  const [txType, setTxType] = useState<TransactionType>(initialType);
  const [txWalletId, setTxWalletId] = useState(initialWalletId);
  const [txCategoryId, setTxCategoryId] = useState(
    editingTx
      ? String(editingTx.categoryId)
      : firstMatchingCat
        ? String(firstMatchingCat.id)
        : '',
  );
  const [txAmount, setTxAmount] = useState(editingTx?.amount ?? '');
  const [txDate, setTxDate] = useState(
    editingTx ? getVnDayFromDate(editingTx.transactionDate) : getTodayVN(),
  );
  const [txNote, setTxNote] = useState(editingTx?.note ?? '');
  const [submitting, setSubmitting] = useState(false);

  const { showToast } = useToast();

  const selectedWallet = wallets.find((w) => w.id === Number(txWalletId));
  const categoryType =
    selectedWallet?.type === 'CREDIT_CARD' ? 'EXPENSE' : txType;
  const filteredModalCategories = useMemo(
    () => flatCategories.filter((c) => c.type === categoryType),
    [flatCategories, categoryType],
  );

  const handleTypeChange = (nextType: TransactionType) => {
    setTxType(nextType);
    const kind =
      selectedWallet?.type === 'CREDIT_CARD' ? 'EXPENSE' : nextType;
    const firstMatch = flatCategories.find((c) => c.type === kind);
    setTxCategoryId(firstMatch ? String(firstMatch.id) : '');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        walletId: Number(txWalletId),
        categoryId: Number(txCategoryId),
        type: txType,
        amount: Number(txAmount),
        note: txNote.trim(),
        transactionDate:
          editingTx && txDate === getVnDayFromDate(editingTx.transactionDate)
            ? editingTx.transactionDate
            : `${txDate}T12:00:00+07:00`,
      };

      const saved = editingTx
        ? await transactionsApi.update(editingTx.id, payload)
        : await transactionsApi.create(payload);

      showToast(
        'success',
        editingTx ? 'Đã cập nhật giao dịch' : 'Đã ghi nhận giao dịch mới',
      );

      if (saved.budgetAlert) {
        showToast(
          saved.budgetAlert.isExceeded ? 'error' : 'warning',
          saved.budgetAlert.isExceeded
            ? 'Cảnh báo vượt ngân sách!'
            : 'Cảnh báo chạm ngưỡng ngân sách!',
          saved.budgetAlert.message,
          8000,
        );
      }

      onDismiss();
      await onSaved(saved.budgetAlert);
    } catch (err) {
      showToast('error', 'Lưu giao dịch thất bại', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalFrame label="Giao dịch" onDismiss={onDismiss}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">
            {editingTx ? 'Chỉnh sửa giao dịch' : 'Ghi nhận giao dịch mới'}
          </h3>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onDismiss}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => handleTypeChange('EXPENSE')}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                txType === 'EXPENSE'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              Chi tiêu
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('INCOME')}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                txType === 'INCOME'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600'
              }`}
            >
              {selectedWallet?.type === 'CREDIT_CARD' ? 'Hoàn tiền' : 'Thu nhập'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="TransactionsModal-wallet"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Ví
              </label>
              <select
                id="TransactionsModal-wallet"
                required
                value={txWalletId}
                onChange={(e) => {
                  const nextWalletId = e.target.value;
                  setTxWalletId(nextWalletId);
                  const kind =
                    wallets.find((w) => w.id === Number(nextWalletId))?.type ===
                    'CREDIT_CARD'
                      ? 'EXPENSE'
                      : txType;
                  setTxCategoryId(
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
                htmlFor="TransactionsModal-date"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Ngày
              </label>
              <input
                id="TransactionsModal-date"
                type="date"
                required
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="TransactionsModal-category"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Danh mục
            </label>
            <select
              id="TransactionsModal-category"
              required
              value={txCategoryId}
              onChange={(e) => setTxCategoryId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
            >
              {filteredModalCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="TransactionsModal-amount"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Số tiền ({selectedWallet?.currency ?? 'VND'})
            </label>
            <input
              id="TransactionsModal-amount"
              type="number"
              min={selectedWallet?.currency === 'VND' ? 1 : 0.01}
              step={selectedWallet?.currency === 'VND' ? 1 : 0.01}
              required
              value={txAmount}
              onChange={(e) => setTxAmount(e.target.value)}
              placeholder="100000"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="TransactionsModal-note"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Ghi chú
            </label>
            <input
              id="TransactionsModal-note"
              type="text"
              value={txNote}
              onChange={(e) => setTxNote(e.target.value)}
              placeholder="Ví dụ: Ăn trưa văn phòng"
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
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {submitting ? 'Đang lưu...' : 'Lưu giao dịch'}
            </button>
          </div>
        </form>
      </div>
    </ModalFrame>
  );
}
