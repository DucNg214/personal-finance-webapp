import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { fxApi, transfersApi } from '../api/services';
import { useToast } from '../context/toastContextStore';
import type { Wallet, TransferPayload, FxQuote } from '../types';
import {
  extractErrorMessage,
  formatCurrency,
  getTodayVN,
  safeParseDecimal,
} from '../utils/format';
import { useAuth } from '../context/authContextStore';
import { isAxiosError } from 'axios';
import {
  readPendingTransfer,
  savePendingTransfer,
  clearPendingTransfer,
  type PendingTransfer,
} from '../utils/pendingTransfer';
import ModalFrame from './ModalFrame';
import { TransferQuote } from './WalletFinance';

interface TransferModalProps {
  wallets: Wallet[];
  initialToWalletId?: string;
  onDismiss: () => void;
  onTransferred: () => Promise<void>;
}

export default function TransferModal({
  wallets,
  initialToWalletId,
  onDismiss,
  onTransferred,
}: TransferModalProps) {
  const activeSources = wallets.filter(
    (w) => w.type !== 'CREDIT_CARD' && !w.isArchived && !w.reviewRequired,
  );
  const activeTargets = wallets.filter(
    (w) => !w.isArchived && !w.reviewRequired,
  );
  const initialTarget = initialToWalletId
    ? activeTargets.find((w) => String(w.id) === initialToWalletId)
    : undefined;

  const defaultSource =
    (initialTarget
      ? (activeSources.find(
          (w) =>
            w.id !== initialTarget.id &&
            w.currency === initialTarget.currency &&
            Number(w.balance) > 0,
        ) ??
        activeSources.find(
          (w) =>
            w.id !== initialTarget.id && w.currency === initialTarget.currency,
        ))
      : undefined) ??
    activeSources.find((w) => String(w.id) !== initialToWalletId) ??
    activeSources[0];
  const defaultTarget =
    initialTarget ?? activeTargets.find((w) => w.id !== defaultSource?.id);

  const [fromWalletId, setFromWalletId] = useState(
    String(defaultSource?.id ?? ''),
  );
  const [toWalletId, setToWalletId] = useState(String(defaultTarget?.id ?? ''));
  const [transferAmount, setTransferAmount] = useState('');
  const [transferFee, setTransferFee] = useState('0');
  const [transferNote, setTransferNote] = useState('');
  const [rate, setRate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { user } = useAuth();
  const userId = user!.id;
  const [pending, setPending] = useState(() => readPendingTransfer(userId));
  const [quote, setQuote] = useState<{
    pair: string;
    value: FxQuote | null;
    error: string;
  } | null>(null);
  const [quoteRevision, refreshQuote] = useState(0);
  const { showToast } = useToast();

  const sourceWallet = wallets.find((w) => w.id === Number(fromWalletId));
  const targetWallet = wallets.find((w) => w.id === Number(toWalletId));
  const sourceCurrency = sourceWallet?.currency ?? 'VND';

  const today = getTodayVN();
  const pair =
    sourceWallet?.currency + '/' + targetWallet?.currency + '/' + today;
  const reference = quote?.pair === pair ? quote.value : null;
  const quoteError = quote?.pair === pair ? quote.error : '';
  useEffect(() => {
    let active = true;
    const from = sourceWallet?.currency,
      to = targetWallet?.currency;
    if (from && to && from !== to) {
      fxApi
        .quote({ from, to, date: today })
        .then((value) => {
          if (active) setQuote({ pair, value, error: '' });
        })
        .catch((error) => {
          if (active)
            setQuote({ pair, value: null, error: extractErrorMessage(error) });
        });
    }
    return () => {
      active = false;
    };
  }, [
    sourceWallet?.currency,
    targetWallet?.currency,
    today,
    pair,
    quoteRevision,
  ]);
  useEffect(() => {
    const update = () => setPending(readPendingTransfer(userId));
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, [userId]);

  async function confirmed(record: PendingTransfer) {
    clearPendingTransfer(userId, record.key);
    setPending(null);
    showToast('success', 'Chuyển tiền nội bộ thành công');
    onDismiss();
    await onTransferred();
  }
  async function send(record: PendingTransfer) {
    try {
      await transfersApi.create(record.payload, record.key);
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      const code = isAxiosError(error) ? error.response?.data?.code : undefined;
      // A business rejection is definitive. A missing response, auth expiry,
      // rate limit or unknown conflict leaves the original key recoverable.
      if (
        (status && [400, 404, 422].includes(status)) ||
        (status === 409 && code === 2004)
      ) {
        clearPendingTransfer(userId, record.key);
        setPending(null);
        if (code === 2004) {
          setQuote(null);
          refreshQuote((n) => n + 1);
        }
        showToast('error', 'Chưa ghi giao dịch', extractErrorMessage(error));
      } else {
        setPending(record);
        showToast(
          'warning',
          'Chưa xác định kết quả chuyển tiền',
          'Kiểm tra trạng thái hoặc thử lại cùng yêu cầu đã lưu.',
        );
      }
      return;
    }
    await confirmed(record);
  }
  async function resume(checkOnly: boolean) {
    if (!pending) return;
    setSubmitting(true);
    try {
      if (!checkOnly) await send(pending);
      else {
        try {
          await transfersApi.findByKey(pending.key);
        } catch (error) {
          showToast(
            'warning',
            'Chưa tìm thấy kết quả',
            isAxiosError(error) && error.response?.status === 404
              ? 'Bạn có thể thử lại an toàn bằng cùng yêu cầu.'
              : extractErrorMessage(error),
          );
          return;
        }
        await confirmed(pending);
      }
    } finally {
      setSubmitting(false);
    }
  }
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const transferDate = new Date().toISOString();
    const different = sourceWallet?.currency !== targetWallet?.currency;
    const manual = safeParseDecimal(rate);
    if (
      different &&
      ((!rate.trim() && !reference) ||
        (rate.trim() && (!manual || !manual.gt(0))))
    ) {
      showToast('error', 'Vui lòng chọn tỷ giá hợp lệ');
      return;
    }
    if (different && !rate.trim() && today !== getTodayVN()) {
      setQuote(null);
      refreshQuote((n) => n + 1);
      showToast('warning', 'Ngày tỷ giá đã thay đổi. Vui lòng xác nhận lại.');
      return;
    }
    const payload: TransferPayload = {
      fromWalletId: Number(fromWalletId),
      toWalletId: Number(toWalletId),
      amount: Number(transferAmount),
      fee: Number(transferFee || 0),
      note: transferNote.trim() || undefined,
      transferDate,
      ...(different
        ? rate.trim()
          ? { exchangeRate: manual!.toFixed() }
          : { expectedReferenceRate: reference!.rate }
        : {}),
    };
    setSubmitting(true);
    try {
      const record = await savePendingTransfer(userId, payload);
      setPending(record);
      if (JSON.stringify(record.payload) !== JSON.stringify(payload)) {
        showToast('warning', 'Còn yêu cầu chuyển tiền chưa xác định');
        return;
      }
      await send(record);
    } catch (error) {
      showToast('error', 'Không thể lưu yêu cầu', extractErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  if (pending)
    return (
      <ModalFrame
        label="Chuyển tiền"
        onDismiss={() => {
          if (!submitting) onDismiss();
        }}
      >
        <div className="w-full rounded-2xl bg-white p-6">
          <h3 className="text-lg font-bold">
            Yêu cầu chuyển tiền đang chờ xác nhận
          </h3>
          <p className="mt-3 text-sm text-slate-600">
            Từ{' '}
            {wallets.find((w) => w.id === pending.payload.fromWalletId)?.name ??
              '#' + pending.payload.fromWalletId}{' '}
            đến{' '}
            {wallets.find((w) => w.id === pending.payload.toWalletId)?.name ??
              '#' + pending.payload.toWalletId}
          </p>
          <p className="mt-2 font-semibold">
            {formatCurrency(
              pending.payload.amount,
              wallets.find((w) => w.id === pending.payload.fromWalletId)
                ?.currency ?? 'VND',
            )}
          </p>
          <p className="my-3 text-sm">
            Yêu cầu đã được lưu. Bạn có thể kiểm tra hoặc thử lại mà không tạo
            giao dịch trùng.
          </p>
          <div className="flex flex-wrap gap-2 finance-form">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void resume(true)}
            >
              Kiểm tra trạng thái
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void resume(false)}
            >
              Thử lại yêu cầu
            </button>
            <button type="button" disabled={submitting} onClick={onDismiss}>
              Đóng
            </button>
          </div>
        </div>
      </ModalFrame>
    );

  return (
    <ModalFrame label="Chuyển tiền" onDismiss={onDismiss}>
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">
            Chuyển tiền giữa 2 ví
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
          <TransferQuote
            from={sourceWallet?.currency}
            to={targetWallet?.currency}
            amount={transferAmount}
            fee={transferFee}
            manual={rate}
            setManual={setRate}
            quote={reference}
            error={quoteError}
          />

          <div>
            <label
              htmlFor="TransferModal-from"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Ví nguồn
            </label>
            <select
              id="TransferModal-from"
              required
              value={fromWalletId}
              onChange={(e) => {
                const nextFrom = e.target.value;
                setFromWalletId(nextFrom);
                if (nextFrom === toWalletId) {
                  const fallbackTarget = activeTargets.find(
                    (w) => String(w.id) !== nextFrom,
                  );
                  setToWalletId(String(fallbackTarget?.id ?? ''));
                }
                setRate('');
              }}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
            >
              {activeSources.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({formatCurrency(w.balance, w.currency)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="TransferModal-to"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Ví đích
            </label>
            <select
              id="TransferModal-to"
              required
              value={toWalletId}
              onChange={(e) => {
                setToWalletId(e.target.value);
                setRate('');
              }}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
            >
              {activeTargets
                .filter((w) => w.id !== Number(fromWalletId))
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({formatCurrency(w.balance, w.currency)})
                  </option>
                ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="TransferModal-amount"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Số tiền chuyển ({sourceCurrency})
              </label>
              <input
                id="TransferModal-amount"
                type="number"
                min={sourceCurrency === 'VND' ? 1 : 0.01}
                step={sourceCurrency === 'VND' ? 1 : 0.01}
                required
                value={transferAmount}
                onChange={(e) => setTransferAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label
                htmlFor="TransferModal-fee"
                className="mb-1 block text-xs font-semibold text-slate-600"
              >
                Phí giao dịch ({sourceCurrency})
              </label>
              <input
                id="TransferModal-fee"
                type="number"
                min="0"
                step={sourceCurrency === 'VND' ? 1 : 0.01}
                value={transferFee}
                onChange={(e) => setTransferFee(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="TransferModal-note"
              className="mb-1 block text-xs font-semibold text-slate-600"
            >
              Ghi chú
            </label>
            <input
              id="TransferModal-note"
              type="text"
              value={transferNote}
              onChange={(e) => setTransferNote(e.target.value)}
              placeholder="Ví dụ: Nạp tiền MoMo hoặc Thanh toán thẻ"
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
              disabled={
                submitting ||
                (sourceWallet?.currency !== targetWallet?.currency &&
                  !rate.trim() &&
                  !reference)
              }
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {submitting ? 'Đang chuyển...' : 'Xác nhận chuyển'}
            </button>
          </div>
        </form>
      </div>
    </ModalFrame>
  );
}
