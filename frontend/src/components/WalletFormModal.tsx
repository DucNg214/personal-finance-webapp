import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { walletsApi } from '../api/services';
import { useToast } from '../context/toastContextStore';
import type { Wallet, WalletType } from '../types';
import { extractErrorMessage } from '../utils/format';
import ModalFrame from './ModalFrame';

interface WalletFormModalProps {
  editingWallet: Wallet | null;
  onDismiss: () => void;
  onSaved: () => Promise<void>;
}

export default function WalletFormModal({
  editingWallet,
  onDismiss,
  onSaved,
}: WalletFormModalProps) {
  const [currency, setCurrency] = useState(editingWallet?.currency ?? 'VND');
  const [walletName, setWalletName] = useState(editingWallet?.name ?? '');
  const [walletType, setWalletType] = useState<WalletType>(
    editingWallet?.type ?? 'CASH',
  );
  const [initialBalance, setInitialBalance] = useState(
    editingWallet?.initialBalance ?? '0',
  );
  const [creditLimit, setCreditLimit] = useState(
    editingWallet?.creditLimit ?? '',
  );
  const [closingDay, setClosingDay] = useState(
    String(editingWallet?.closingDay ?? 15),
  );
  const [submitting, setSubmitting] = useState(false);

  const { showToast } = useToast();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editingWallet) {
        await walletsApi.update(editingWallet.id, {
          name: walletName,
          type: walletType,
          confirmLegacyVnd: editingWallet.reviewRequired || undefined,
          ...(walletType === 'CREDIT_CARD'
            ? {
                creditLimit: Number(creditLimit),
                closingDay: Number(closingDay),
              }
            : {}),
        });
        showToast('success', 'Đã cập nhật ví');
      } else {
        await walletsApi.create({
          name: walletName,
          type: walletType,
          initialBalance:
            walletType === 'CREDIT_CARD' ? 0 : Number(initialBalance || 0),
          currency,
          ...(walletType === 'CREDIT_CARD'
            ? {
                creditLimit: Number(creditLimit),
                closingDay: Number(closingDay),
              }
            : {}),
        });
        showToast('success', 'Đã tạo ví mới');
      }
      onDismiss();
      await onSaved();
    } catch (err) {
      showToast('error', 'Lưu ví thất bại', extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalFrame label="Ví" onDismiss={onDismiss}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">
            {editingWallet ? 'Chỉnh sửa ví' : 'Tạo ví mới'}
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
          {editingWallet?.reviewRequired && (
            <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <input type="checkbox" required className="mt-0.5" />
              <span>Tôi đã đối soát số dư và lịch sử của ví cũ theo VND</span>
            </label>
          )}

          <div>
            <label
              htmlFor="WalletModal-currency"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Loại tiền
            </label>
            <select
              id="WalletModal-currency"
              disabled={!!editingWallet}
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 disabled:bg-slate-100"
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
              htmlFor="WalletModal-name"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Tên ví
            </label>
            <input
              id="WalletModal-name"
              type="text"
              required
              value={walletName}
              onChange={(e) => setWalletName(e.target.value)}
              placeholder="Ví dụ: Tài khoản Techcombank"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label
              htmlFor="WalletModal-type"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Loại ví
            </label>
            <select
              id="WalletModal-type"
              value={walletType}
              onChange={(e) => setWalletType(e.target.value as WalletType)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
            >
              <option value="CASH">Tiền mặt (CASH)</option>
              <option value="BANK">Ngân hàng (BANK)</option>
              <option value="E_WALLET">Ví điện tử (E_WALLET)</option>
              <option value="CREDIT_CARD">Thẻ tín dụng (CREDIT_CARD)</option>
            </select>
          </div>

          {walletType === 'CREDIT_CARD' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="WalletModal-limit"
                  className="mb-1 block text-xs font-semibold text-slate-600"
                >
                  Hạn mức ({currency})
                </label>
                <input
                  id="WalletModal-limit"
                  type="number"
                  min={currency === 'VND' ? 1 : 0.01}
                  step={currency === 'VND' ? 1 : 0.01}
                  required
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label
                  htmlFor="WalletModal-closing"
                  className="mb-1 block text-xs font-semibold text-slate-600"
                >
                  Ngày chốt kỳ
                </label>
                <input
                  id="WalletModal-closing"
                  type="number"
                  min="1"
                  max="31"
                  required
                  value={closingDay}
                  onChange={(e) => setClosingDay(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          ) : (
            !editingWallet && (
              <div>
                <label
                  htmlFor="WalletModal-initial"
                  className="mb-1 block text-xs font-semibold text-slate-600"
                >
                  Số dư ban đầu ({currency})
                </label>
                <input
                  id="WalletModal-initial"
                  type="number"
                  min="0"
                  step={currency === 'VND' ? 1 : 0.01}
                  required
                  value={initialBalance}
                  onChange={(e) => setInitialBalance(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
                />
              </div>
            )
          )}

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
              {submitting ? 'Đang lưu...' : 'Lưu ví'}
            </button>
          </div>
        </form>
      </div>
    </ModalFrame>
  );
}
