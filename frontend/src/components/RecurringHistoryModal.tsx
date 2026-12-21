import { X } from 'lucide-react';
import type { RecurringRun } from '../types';
import { formatDateVN } from '../utils/format';
import ModalFrame from './ModalFrame';

export default function RecurringHistoryModal({
  title,
  rows,
  onDismiss,
}: {
  title: string;
  rows: RecurringRun[];
  onDismiss: () => void;
}) {
  return (
    <ModalFrame label="Lịch sử chạy định kỳ" onDismiss={onDismiss}>
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">
            Lịch sử · {title}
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

        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Chưa có kỳ thực hiện nào.
          </p>
        ) : (
          <div className="max-h-80 overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2">Ngày đến hạn</th>
                  <th className="px-3 py-2">Trạng thái</th>
                  <th className="px-3 py-2">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-medium text-slate-800">
                      {formatDateVN(r.dueDate)}
                    </td>
                    <td className="px-3 py-2">
                      {r.error ? (
                        <span className="rounded bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                          Cần xử lý
                        </span>
                      ) : (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                          Đã ghi tiền
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      {r.error ? r.error : `Giao dịch #${r.transactionId}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Đóng
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
