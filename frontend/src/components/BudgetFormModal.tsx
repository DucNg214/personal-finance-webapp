import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { budgetsApi } from '../api/services';
import { useToast } from '../context/toastContextStore';
import type { BudgetPeriod, BudgetProgress, TransactionType } from '../types';
import { extractErrorMessage, getCurrentMonthRangeVN } from '../utils/format';
import ModalFrame from './ModalFrame';

function periodRange(day: string, period: BudgetPeriod): [string, string] {
  const start = new Date(`${day}T00:00:00Z`);
  if (period === 'MONTHLY') start.setUTCDate(1);
  else start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const end = new Date(start);
  if (period === 'MONTHLY') end.setUTCMonth(end.getUTCMonth() + 1, 0);
  else end.setUTCDate(end.getUTCDate() + 6);
  return [start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)];
}

interface FlatCategory {
  id: number;
  label: string;
  type: TransactionType;
}

interface BudgetFormModalProps {
  editingBudget: BudgetProgress | null;
  expenseCategories: FlatCategory[];
  onDismiss: () => void;
  onSaved: () => Promise<void>;
}

export default function BudgetFormModal({
  editingBudget,
  expenseCategories,
  onDismiss,
  onSaved,
}: BudgetFormModalProps) {
  const defaultRange = getCurrentMonthRangeVN();
  const [currency, setCurrency] = useState(editingBudget?.currency ?? 'VND');
  const [bCategoryId, setBCategoryId] = useState(
    editingBudget
      ? String(editingBudget.category.id)
      : expenseCategories[0]
        ? String(expenseCategories[0].id)
        : '',
  );
  const [bAmount, setBAmount] = useState(editingBudget?.amount ?? '');
  const [bPeriod, setBPeriod] = useState<BudgetPeriod>(
    editingBudget?.period ?? 'MONTHLY',
  );
  const [bStartDate, setBStartDate] = useState(
    editingBudget
      ? editingBudget.startDate.slice(0, 10)
      : defaultRange.fromDate,
  );
  const [submitting, setSubmitting] = useState(false);

  const { showToast } = useToast();
  const [computedStart, computedEnd] = bStartDate
    ? periodRange(bStartDate, bPeriod)
    : [defaultRange.fromDate, defaultRange.toDate];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const payload = {
        currency,
        categoryId: Number(bCategoryId),
        amount: Number(bAmount),
        period: bPeriod,
        startDate: computedStart,
        endDate: computedEnd,
      };
      if (editingBudget) {
        await budgetsApi.update(editingBudget.id, {
          amount: payload.amount,
          period: payload.period,
          startDate: payload.startDate,
          endDate: payload.endDate,
        });
        showToast('success', 'Đã cập nhật ngân sách');
      } else {
        await budgetsApi.create(payload);
        showToast('success', 'Đã tạo ngân sách mới');
      }
      onDismiss();
      await onSaved();
    } catch (err) {
      showToast('error', 'Lưu ngân sách thất bại', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalFrame label="Ngân sách" onDismiss={onDismiss}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">
            {editingBudget ? 'Chỉnh sửa ngân sách' : 'Thiết lập ngân sách mới'}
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
          <div>
            <label
              htmlFor="BudgetModal-currency"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Đồng ngân sách
            </label>
            <select
              id="BudgetModal-currency"
              disabled={!!editingBudget}
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100"
            >
              {['VND', 'USD', 'EUR'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="BudgetModal-category"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Danh mục chi tiêu
            </label>
            <select
              id="BudgetModal-category"
              required
              disabled={!!editingBudget}
              value={bCategoryId}
              onChange={(e) => setBCategoryId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100"
            >
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="BudgetModal-amount"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Hạn mức ({currency})
              </label>
              <input
                id="BudgetModal-amount"
                type="number"
                min={currency === 'VND' ? 1 : 0.01}
                step={currency === 'VND' ? 1 : 0.01}
                required
                value={bAmount}
                onChange={(e) => setBAmount(e.target.value)}
                placeholder="2000000"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label
                htmlFor="BudgetModal-period"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Chu kỳ
              </label>
              <select
                id="BudgetModal-period"
                value={bPeriod}
                onChange={(e) => setBPeriod(e.target.value as BudgetPeriod)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              >
                <option value="MONTHLY">Theo tháng</option>
                <option value="WEEKLY">Theo tuần</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="BudgetModal-start"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Ngày thuộc kỳ (tự chốt từ ngày)
              </label>
              <input
                id="BudgetModal-start"
                type="date"
                required
                value={bStartDate}
                onChange={(e) => setBStartDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label
                htmlFor="BudgetModal-end"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Đến ngày
              </label>
              <input
                id="BudgetModal-end"
                type="date"
                required
                value={computedEnd}
                readOnly
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-600 outline-none"
              />
            </div>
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
              {submitting
                ? 'Đang lưu...'
                : editingBudget
                  ? 'Lưu ngân sách'
                  : 'Tạo ngân sách'}
            </button>
          </div>
        </form>
      </div>
    </ModalFrame>
  );
}
