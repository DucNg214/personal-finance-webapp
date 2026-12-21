import { History, Pencil, Play, Plus, Power, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  budgetsApi,
  categoriesApi,
  recurringApi,
  walletsApi,
} from '../api/services';
import BudgetFormModal from '../components/BudgetFormModal';
import RecurringFormModal from '../components/RecurringFormModal';
import RecurringHistoryModal from '../components/RecurringHistoryModal';
import { useToast } from '../context/toastContextStore';
import type {
  BudgetProgress,
  CategoryTreeNode,
  RecurringRun,
  RecurringTransaction,
  Wallet,
} from '../types';
import {
  extractErrorMessage,
  flattenCategories,
  formatCurrency,
  formatDateVN,
  FREQUENCY_LABELS,
} from '../utils/format';

export default function BudgetsRecurringPage() {
  const [budgets, setBudgets] = useState<BudgetProgress[]>([]);
  const [recurringList, setRecurringList] = useState<RecurringTransaction[]>(
    [],
  );
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categoryTree, setCategoryTree] = useState<CategoryTreeNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [runningCron, setRunningCron] = useState(false);
  const [revision, setRevision] = useState(0);

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [editingBudget, setEditingBudget] = useState<BudgetProgress | null>(
    null,
  );

  const [recModalOpen, setRecModalOpen] = useState(false);
  const [editingRecurring, setEditingRecurring] =
    useState<RecurringTransaction | null>(null);

  const [history, setHistory] = useState<{
    name: string;
    rows: RecurringRun[];
  } | null>(null);

  const { showToast } = useToast();

  const flatCategories = useMemo(
    () => flattenCategories(categoryTree),
    [categoryTree],
  );
  const expenseCategories = useMemo(
    () => flatCategories.filter((c) => c.type === 'EXPENSE'),
    [flatCategories],
  );

  const reloadAll = useCallback(async () => {
    setRevision((v) => v + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      budgetsApi.list(),
      recurringApi.list(),
      walletsApi.list(),
      categoriesApi.list(),
    ])
      .then(([bList, rList, wList, cTree]) => {
        if (!active) return;
        setBudgets(bList);
        setRecurringList(rList);
        setWallets(wList);
        setCategoryTree(cTree);
      })
      .catch((err) => {
        if (active) {
          showToast('error', 'Không thể tải dữ liệu', extractErrorMessage(err));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showToast, revision]);

  const handleDeleteBudget = async (id: number) => {
    if (!window.confirm('Xóa ngân sách này?')) return;
    try {
      await budgetsApi.remove(id);
      showToast('success', 'Đã xóa ngân sách');
      await reloadAll();
    } catch (err) {
      showToast('error', 'Xóa ngân sách thất bại', extractErrorMessage(err));
    }
  };

  const handleToggleRecurring = async (id: number) => {
    try {
      await recurringApi.toggle(id);
      showToast('success', 'Đã cập nhật trạng thái lịch định kỳ');
      await reloadAll();
    } catch (err) {
      showToast('error', 'Thao tác thất bại', extractErrorMessage(err));
    }
  };

  const handleDeleteRecurring = async (id: number) => {
    if (!window.confirm('Xóa lịch giao dịch định kỳ này?')) return;
    try {
      await recurringApi.remove(id);
      showToast('success', 'Đã xóa lịch định kỳ');
      await reloadAll();
    } catch (err) {
      showToast('error', 'Xóa thất bại', extractErrorMessage(err));
    }
  };

  const handleRunNow = async () => {
    setRunningCron(true);
    try {
      const res = await recurringApi.runNow();
      showToast(
        'success',
        'Đã chạy tác vụ giao dịch định kỳ',
        `Xử lý: ${res.processed} | Thành công: ${res.succeeded} | Lỗi: ${res.failed}`,
      );
      await reloadAll();
    } catch (err) {
      showToast('error', 'Chạy tác vụ thất bại', extractErrorMessage(err));
    } finally {
      setRunningCron(false);
    }
  };

  const handleOpenHistory = async (rec: RecurringTransaction) => {
    try {
      const rows = await recurringApi.history(rec.id);
      setHistory({ name: rec.note ?? rec.category.name, rows });
    } catch (err) {
      showToast('error', 'Tải lịch sử thất bại', extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-8">
      {/* SECTION 1: BUDGETS */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Ngân sách chi tiêu
            </h1>
            <p className="text-sm text-slate-500">
              Theo dõi hạn mức theo danh mục với thanh tiến độ cảnh báo tự động
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingBudget(null);
              setBudgetModalOpen(true);
            }}
            className="flex items-center gap-2 self-start rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            <span>Thiết lập ngân sách</span>
          </button>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
            Đang tải ngân sách...
          </div>
        ) : budgets.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            Chưa có ngân sách nào. Hãy thiết lập hạn mức cho các danh mục chi
            tiêu chính.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {budgets.map((b) => {
              const barColor = b.isExceeded
                ? 'bg-rose-500'
                : b.isWarning
                  ? 'bg-amber-500'
                  : 'bg-emerald-500';
              const badgeStyle = b.isExceeded
                ? 'bg-rose-100 text-rose-700'
                : b.isWarning
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-700';

              return (
                <div
                  key={b.id}
                  className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-slate-900">
                        {b.category.name}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {formatDateVN(b.startDate)} – {formatDateVN(b.endDate)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums ${badgeStyle}`}
                      >
                        {b.percentage}%
                      </span>
                      <button
                        type="button"
                        aria-label={`Chỉnh sửa ngân sách ${b.category.name}`}
                        onClick={() => {
                          setEditingBudget(b);
                          setBudgetModalOpen(true);
                        }}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Xóa ngân sách ${b.category.name}`}
                        onClick={() => void handleDeleteBudget(b.id)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${barColor}`}
                      style={{ width: `${Math.min(b.percentage, 100)}%` }}
                    />
                  </div>

                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span className="text-slate-500">
                      Đã chi:{' '}
                      <strong className="text-slate-800">
                        {formatCurrency(b.spentAmount, b.currency)}
                      </strong>
                    </span>
                    <span className="text-slate-500">
                      Hạn mức:{' '}
                      <strong className="text-slate-800">
                        {formatCurrency(b.amount, b.currency)}
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SECTION 2: RECURRING TRANSACTIONS */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Giao dịch định kỳ tự động
            </h2>
            <p className="text-sm text-slate-500">
              Tự động hạch toán vào 00:05 hằng ngày (Asia/Ho_Chi_Minh)
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={runningCron}
              onClick={() => void handleRunNow()}
              className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-60"
            >
              <Play className="h-4 w-4" />
              <span>{runningCron ? 'Đang chạy...' : 'Chạy thử ngay'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingRecurring(null);
                setRecModalOpen(true);
              }}
              className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              <span>Thêm lịch định kỳ</span>
            </button>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Danh mục / Ghi chú</th>
                  <th className="px-4 py-3">Ví</th>
                  <th className="px-4 py-3">Tần suất</th>
                  <th className="px-4 py-3">Kỳ chạy tiếp</th>
                  <th className="px-4 py-3 text-right">Số tiền</th>
                  <th className="px-4 py-3 text-center">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recurringList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Chưa có lịch giao dịch định kỳ nào
                    </td>
                  </tr>
                ) : (
                  recurringList.map((rec) => (
                    <tr key={rec.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-800">
                          {rec.category.name}
                        </p>
                        <p className="text-xs text-slate-400">
                          {rec.note || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {rec.wallet.name}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                          {FREQUENCY_LABELS[rec.frequency]}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {formatDateVN(rec.nextRunDate)}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-bold tabular-nums ${
                          rec.type === 'INCOME'
                            ? 'text-emerald-600'
                            : 'text-rose-600'
                        }`}
                      >
                        {rec.type === 'INCOME' ? '+' : '-'}
                        {formatCurrency(rec.amount, rec.wallet.currency)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            rec.isActive
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {rec.isActive ? 'Đang bật' : 'Tạm dừng'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button
                          type="button"
                          aria-label={`Chỉnh sửa lịch ${rec.category.name}`}
                          onClick={() => {
                            setEditingRecurring(rec);
                            setRecModalOpen(true);
                          }}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Xem lịch sử lịch ${rec.category.name}`}
                          onClick={() => void handleOpenHistory(rec)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-blue-600"
                        >
                          <History className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="Bật / Tắt"
                          aria-label={`Bật hoặc tắt lịch ${rec.category.name}`}
                          onClick={() => void handleToggleRecurring(rec.id)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-600"
                        >
                          <Power className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="Xóa"
                          aria-label={`Xóa lịch ${rec.category.name}`}
                          onClick={() => void handleDeleteRecurring(rec.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {budgetModalOpen && (
        <BudgetFormModal
          editingBudget={editingBudget}
          expenseCategories={expenseCategories}
          onDismiss={() => setBudgetModalOpen(false)}
          onSaved={reloadAll}
        />
      )}

      {recModalOpen && (
        <RecurringFormModal
          editingRecurring={editingRecurring}
          wallets={wallets}
          flatCategories={flatCategories}
          onDismiss={() => setRecModalOpen(false)}
          onSaved={reloadAll}
        />
      )}

      {history && (
        <RecurringHistoryModal
          title={history.name}
          rows={history.rows}
          onDismiss={() => setHistory(null)}
        />
      )}
    </div>
  );
}
