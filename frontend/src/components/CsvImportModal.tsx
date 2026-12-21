import { AlertCircle, CheckCircle2, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { transactionsApi } from '../api/services';
import { useToast } from '../context/toastContextStore';
import type { CsvImportResult, TransactionType, Wallet } from '../types';
import { parseCsvRecords, serializeCsvRecords } from '../utils/csv';
import {
  extractErrorMessage,
  formatCurrency,
  formatDateVN,
} from '../utils/format';
import ModalFrame from './ModalFrame';

interface FlatCategory {
  id: number;
  label: string;
  name: string;
  type: TransactionType;
}

interface CsvImportModalProps {
  file: File;
  wallets: Wallet[];
  categories: FlatCategory[];
  onDismiss: () => void;
  onImported: () => Promise<void>;
}

export default function CsvImportModal({
  file,
  wallets,
  categories,
  onDismiss,
  onImported,
}: CsvImportModalProps) {
  const [rawRecords, setRawRecords] = useState<string[][]>([]);
  const [walletMappings, setWalletMappings] = useState<Record<string, string>>(
    {},
  );
  const [categoryMappings, setCategoryMappings] = useState<
    Record<string, string>
  >({});
  const [preview, setPreview] = useState<CsvImportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [loadingPreview, setLoadingPreview] = useState(true);
  const [importing, setImporting] = useState(false);

  const { showToast } = useToast();

  const activeWallets = useMemo(
    () => wallets.filter((w) => !w.isArchived && !w.reviewRequired),
    [wallets],
  );

  useEffect(() => {
    let active = true;
    file
      .text()
      .then((text) => {
        if (!active) return;
        setRawRecords(parseCsvRecords(text));
      })
      .catch(() => {
        if (active) setErrorMsg('Không thể đọc nội dung file CSV');
      });
    return () => {
      active = false;
    };
  }, [file]);

  const { unresolvedWallets, unresolvedCategories } = useMemo(() => {
    if (rawRecords.length < 2) {
      return { unresolvedWallets: [] as string[], unresolvedCategories: [] as string[] };
    }
    const uWallets = new Set<string>();
    const uCategories = new Set<string>();

    for (let i = 1; i < rawRecords.length; i++) {
      const cols = rawRecords[i];
      if (cols.length < 5) continue;
      const rawWallet = cols[3].trim();
      const rawCat = cols[4].trim();

      const walletMatched = /^\d+$/.test(rawWallet)
        ? wallets.some((w) => w.id === Number(rawWallet))
        : wallets.filter((w) => w.name === rawWallet).length === 1;
      if (rawWallet && !walletMatched) {
        uWallets.add(rawWallet);
      }

      const catMatched = /^\d+$/.test(rawCat)
        ? categories.some((c) => c.id === Number(rawCat))
        : categories.filter((c) => c.name === rawCat).length === 1;
      if (rawCat && !catMatched) {
        uCategories.add(rawCat);
      }
    }

    return {
      unresolvedWallets: [...uWallets],
      unresolvedCategories: [...uCategories],
    };
  }, [rawRecords, wallets, categories]);

  const mappedFile = useMemo(() => {
    if (
      rawRecords.length < 2 ||
      (Object.keys(walletMappings).length === 0 &&
        Object.keys(categoryMappings).length === 0)
    ) {
      return file;
    }

    const updated = rawRecords.map((row, idx) => {
      if (idx === 0 || row.length < 5) return row;
      const next = [...row];
      const wKey = next[3].trim();
      const cKey = next[4].trim();
      if (walletMappings[wKey]) next[3] = walletMappings[wKey];
      if (categoryMappings[cKey]) next[4] = categoryMappings[cKey];
      return next;
    });

    return new File([serializeCsvRecords(updated)], file.name, {
      type: 'text/csv',
    });
  }, [file, rawRecords, walletMappings, categoryMappings]);

  useEffect(() => {
    if (rawRecords.length === 0) return;
    let active = true;
    transactionsApi
      .importCsv(mappedFile, true)
      .then((res) => {
        if (!active) return;
        setPreview(res);
        setErrorMsg('');
      })
      .catch((err) => {
        if (!active) return;
        setPreview(null);
        setErrorMsg(extractErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoadingPreview(false);
      });
    return () => {
      active = false;
    };
  }, [mappedFile, rawRecords.length]);

  const handleConfirm = async () => {
    setImporting(true);
    try {
      const res = await transactionsApi.importCsv(mappedFile, false);
      showToast(
        'success',
        'Import CSV thành công',
        `Đã nhập ${res.importedCount} giao dịch và bỏ qua ${res.skipped} dòng trùng.`,
      );
      onDismiss();
      await onImported();
    } catch (err) {
      const message = extractErrorMessage(err);
      setErrorMsg(message);
      showToast('error', 'Import CSV thất bại', message);
    } finally {
      setImporting(false);
    }
  };

  return (
    <ModalFrame label="Xem trước nhập CSV" onDismiss={onDismiss}>
      <div className="w-full max-w-3xl rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Xem trước & ánh xạ CSV
            </h3>
            <p className="text-xs text-slate-500">{file.name}</p>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onDismiss}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {(unresolvedWallets.length > 0 || unresolvedCategories.length > 0) && (
          <div className="mb-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs">
            <p className="font-semibold text-amber-900">
              Ánh xạ ví và danh mục chưa khớp trong file CSV:
            </p>
            {unresolvedWallets.map((raw) => (
              <label
                key={raw}
                className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="font-medium text-amber-950">
                  Ví trong file: &ldquo;{raw}&rdquo;
                </span>
                <select
                  aria-label={`Ánh xạ ví ${raw}`}
                  value={walletMappings[raw] ?? ''}
                  onChange={(e) => {
                    setLoadingPreview(true);
                    setWalletMappings((prev) => ({
                      ...prev,
                      [raw]: e.target.value,
                    }));
                  }}
                  className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="">-- Chọn ví đích --</option>
                  {activeWallets.map((w) => (
                    <option key={w.id} value={String(w.id)}>
                      {w.name} ({w.currency})
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {unresolvedCategories.map((raw) => (
              <label
                key={raw}
                className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="font-medium text-amber-950">
                  Danh mục trong file: &ldquo;{raw}&rdquo;
                </span>
                <select
                  aria-label={`Ánh xạ danh mục ${raw}`}
                  value={categoryMappings[raw] ?? ''}
                  onChange={(e) => {
                    setLoadingPreview(true);
                    setCategoryMappings((prev) => ({
                      ...prev,
                      [raw]: e.target.value,
                    }));
                  }}
                  className="rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
                >
                  <option value="">-- Chọn danh mục đích --</option>
                  {categories.map((c) => (
                    <option key={c.id} value={String(c.id)}>
                      {c.label} ({c.type})
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        )}

        {loadingPreview ? (
          <p className="py-8 text-center text-sm text-slate-500">
            Đang kiểm tra dữ liệu CSV...
          </p>
        ) : errorMsg ? (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold">Không thể nhập lô CSV này</p>
              <p className="mt-0.5 text-xs">{errorMsg}</p>
            </div>
          </div>
        ) : preview ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>
                Xem trước {preview.importedCount} giao dịch mới · Bỏ qua{' '}
                {preview.skipped} dòng đã nhập
              </span>
            </div>

            <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Dòng</th>
                    <th className="px-3 py-2">Ngày</th>
                    <th className="px-3 py-2">Ví</th>
                    <th className="px-3 py-2">Danh mục</th>
                    <th className="px-3 py-2 text-right">Số tiền</th>
                    <th className="px-3 py-2">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(preview.rows ?? []).map((row) => {
                    const wallet = wallets.find((w) => w.id === row.walletId);
                    return (
                      <tr key={row.lineNumber}>
                        <td className="px-3 py-2 text-slate-400">
                          {row.lineNumber}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {formatDateVN(row.transactionDate)}
                        </td>
                        <td className="px-3 py-2 font-medium text-slate-800">
                          {row.walletName ?? wallet?.name ?? row.walletId}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {row.categoryName ?? row.categoryId}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-semibold tabular-nums ${
                            row.type === 'INCOME'
                              ? 'text-emerald-600'
                              : 'text-rose-600'
                          }`}
                        >
                          {row.type === 'INCOME' ? '+' : '-'}
                          {formatCurrency(row.amount, wallet?.currency ?? 'VND')}
                        </td>
                        <td className="px-3 py-2">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                              row.status === 'SKIPPED'
                                ? 'bg-slate-100 text-slate-600'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {row.status === 'SKIPPED' ? 'Bỏ qua' : 'Mới'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={loadingPreview || importing || Boolean(errorMsg) || !preview}
            onClick={() => void handleConfirm()}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            <span>{importing ? 'Đang nhập...' : 'Xác nhận nhập CSV'}</span>
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
