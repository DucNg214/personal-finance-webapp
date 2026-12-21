import {
  ArrowLeftRight,
  Banknote,
  CreditCard,
  Landmark,
  Pencil,
  Plus,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { transfersApi, walletsApi } from '../api/services';
import TransferModal from '../components/TransferModal';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/authContextStore';
import { readPendingTransfer } from '../utils/pendingTransfer';
import WalletFormModal from '../components/WalletFormModal';
import { useToast } from '../context/toastContextStore';
import type { Transfer, Wallet, WalletType } from '../types';
import {
  extractErrorMessage,
  formatCurrency,
  formatDateVN,
  WALLET_TYPE_LABELS,
} from '../utils/format';

const WALLET_ICONS: Record<WalletType, typeof Banknote> = {
  CASH: Banknote,
  BANK: Landmark,
  E_WALLET: Smartphone,
  CREDIT_CARD: CreditCard,
};

export default function WalletsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const pending = readPendingTransfer(user!.id);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null);
  const [transferModalOpen, setTransferModalOpen] = useState(false);
  const [transferInitialTo, setTransferInitialTo] = useState<
    string | undefined
  >(undefined);

  const { showToast } = useToast();

  const reloadData = useCallback(async () => {
    setRevision((v) => v + 1);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([walletsApi.list(), transfersApi.list({ page, limit: 10 })])
      .then(([wList, trRes]) => {
        if (!active) return;
        setWallets(wList);
        setTransfers(trRes.items);
        setPages(trRes.pagination.totalPages);
      })
      .catch((err) => {
        if (active) {
          showToast(
            'error',
            'Không thể tải danh sách ví',
            extractErrorMessage(err),
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showToast, page, revision]);

  const handleDeleteWallet = async (wallet: Wallet) => {
    if (!window.confirm(`Bạn có chắc muốn xóa ví "${wallet.name}"?`)) return;
    try {
      await walletsApi.remove(wallet.id);
      showToast('success', 'Đã xóa ví');
      await reloadData();
    } catch (err) {
      showToast('error', 'Xóa ví thất bại', extractErrorMessage(err));
    }
  };

  const handleToggleArchive = async (wallet: Wallet) => {
    try {
      await walletsApi.update(wallet.id, { isArchived: !wallet.isArchived });
      showToast(
        'success',
        wallet.isArchived ? 'Đã khôi phục ví' : 'Đã lưu trữ ví',
      );
      await reloadData();
    } catch (err) {
      showToast('error', 'Trạng thái ví', extractErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Ví & Chuyển tiền nội bộ
          </h1>
          <p className="text-sm text-slate-500">
            Quản lý số dư, thẻ tín dụng và chuyển tiền giữa các ví
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={wallets.length < 2 && !pending}
            onClick={() => {
              setTransferInitialTo(undefined);
              setTransferModalOpen(true);
            }}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50"
          >
            <ArrowLeftRight className="h-4 w-4 text-emerald-600" />
            <span>Chuyển tiền</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingWallet(null);
              setWalletModalOpen(true);
            }}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            <span>Thêm ví mới</span>
          </button>
        </div>
      </div>

      {pending && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <button
            className="font-semibold underline"
            onClick={() => setTransferModalOpen(true)}
          >
            Có yêu cầu chuyển tiền cần xác nhận
          </button>
        </div>
      )}
      {loading && wallets.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-400">
          Đang tải danh sách ví...
        </div>
      ) : wallets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          Bạn chưa có ví nào. Hãy nhấn &ldquo;Thêm ví mới&rdquo; để bắt đầu.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {wallets.map((wallet) => {
            const Icon = WALLET_ICONS[wallet.type];
            return (
              <div
                key={wallet.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs transition hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900">
                        {wallet.name}
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          {WALLET_TYPE_LABELS[wallet.type]} · {wallet.currency}
                        </span>
                        {wallet.reviewRequired && (
                          <span className="inline-block rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            Cần đối soát
                          </span>
                        )}
                        {wallet.isArchived && (
                          <span className="inline-block rounded-md bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            Đã lưu trữ
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Chỉnh sửa ví ${wallet.name}`}
                      onClick={() => {
                        setEditingWallet(wallet);
                        setWalletModalOpen(true);
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Xóa ví ${wallet.name}`}
                      onClick={() => void handleDeleteWallet(wallet)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="mt-5 border-t border-slate-100 pt-3">
                  <p className="text-xs text-slate-400">Số dư hiện tại</p>
                  <p className="mt-0.5 text-2xl font-bold tabular-nums text-slate-900">
                    {formatCurrency(wallet.balance, wallet.currency)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleToggleArchive(wallet)}
                  className="mt-2 self-start text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline"
                >
                  {wallet.isArchived ? 'Khôi phục ví' : 'Lưu trữ ví'}
                </button>

                {wallet.type === 'CREDIT_CARD' && (
                  <button
                    type="button"
                    onClick={() => navigate('/wallets/' + wallet.id + '/card')}
                    className="mt-3 rounded-lg border border-emerald-200 p-2 text-sm font-semibold text-emerald-700"
                  >
                    Xem sao kê thẻ
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Recent Transfers */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">
            Lịch sử chuyển tiền
          </h2>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-medium hover:bg-slate-50 disabled:opacity-40"
            >
              Trang trước
            </button>
            <span className="font-medium">
              {page} / {Math.max(1, pages)}
            </span>
            <button
              type="button"
              disabled={page >= pages}
              onClick={() => setPage(page + 1)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-medium hover:bg-slate-50 disabled:opacity-40"
            >
              Trang sau
            </button>
          </div>
        </div>

        {transfers.length === 0 ? (
          <p className="text-sm text-slate-400">
            Chưa có giao dịch chuyển tiền nào.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs uppercase text-slate-500">
                  <th className="py-2.5 pr-4">Ngày</th>
                  <th className="py-2.5 pr-4">Từ ví</th>
                  <th className="py-2.5 pr-4">Đến ví</th>
                  <th className="py-2.5 pr-4 text-right">Số tiền</th>
                  <th className="py-2.5 pr-4 text-right">Phí</th>
                  <th className="py-2.5">Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transfers.map((tr) => (
                  <tr key={tr.id}>
                    <td className="py-3 pr-4 text-slate-500">
                      {formatDateVN(tr.transferDate)}
                    </td>
                    <td className="py-3 pr-4 font-medium text-slate-800">
                      {tr.fromWallet.name}
                    </td>
                    <td className="py-3 pr-4 font-medium text-slate-800">
                      {tr.toWallet.name}
                    </td>
                    <td className="py-3 pr-4 text-right font-semibold tabular-nums text-emerald-600">
                      {formatCurrency(tr.amount, tr.fromWallet.currency)} →{' '}
                      {formatCurrency(
                        tr.receivedAmount ?? tr.amount,
                        tr.toWallet.currency,
                      )}
                    </td>
                    <td className="py-3 pr-4 text-right tabular-nums text-slate-500">
                      {formatCurrency(tr.fee, tr.fromWallet.currency)}
                    </td>
                    <td className="py-3 text-slate-500">{tr.note || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {walletModalOpen && (
        <WalletFormModal
          editingWallet={editingWallet}
          onDismiss={() => setWalletModalOpen(false)}
          onSaved={reloadData}
        />
      )}

      {transferModalOpen && (
        <TransferModal
          wallets={wallets}
          initialToWalletId={transferInitialTo}
          onDismiss={() => setTransferModalOpen(false)}
          onTransferred={reloadData}
        />
      )}
    </div>
  );
}
