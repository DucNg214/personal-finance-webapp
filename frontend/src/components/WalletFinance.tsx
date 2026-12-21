import Decimal from 'decimal.js-light';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { statementsApi } from '../api/services';
import { useToast } from '../context/toastContextStore';
import type { CardStatement, FxQuote, Wallet } from '../types';
import {
  extractErrorMessage,
  formatCurrency,
  formatDateVN,
  getTodayVN,
  safeParseDecimal,
} from '../utils/format';

export function TransferQuote({
  from,
  to,
  amount,
  fee,
  manual,
  setManual,
  quote,
  error,
}: {
  from?: string;
  to?: string;
  amount: string;
  fee: string;
  manual: string;
  setManual: (rate: string) => void;
  quote: FxQuote | null;
  error: string;
}) {
  const activeQuote = from && to && from !== to ? quote : null;
  const activeError = from && to && from !== to ? error : '';
  const rateStr = from === to ? '1' : manual.trim() || activeQuote?.rate;

  const parsedAmount = safeParseDecimal(amount);
  const parsedFee = safeParseDecimal(fee || '0') ?? new Decimal(0);
  const parsedRate = rateStr ? safeParseDecimal(rateStr) : null;
  const canPreview =
    Boolean(from && to) &&
    parsedAmount !== null &&
    parsedAmount.gt(0) &&
    !parsedFee.isNegative() &&
    parsedRate !== null &&
    parsedRate.gt(0);

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
      {from && to && from !== to && (
        <div>
          <label className="mb-1 block font-semibold text-slate-700">
            Tỷ giá thực tế · {to} cho 1 {from}
            <input
              type="number"
              step="any"
              min="0.000000000001"
              value={manual}
              required={!activeQuote}
              placeholder={activeQuote?.rate ?? 'Nhập tỷ giá thực tế'}
              onChange={(e) => setManual(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 outline-none focus:border-emerald-500"
            />
          </label>
          {activeQuote && !manual.trim() && (
            <p className="text-slate-500">
              Tham chiếu: 1 {from} = {activeQuote.rate} {to} (
              {activeQuote.source} · {formatDateVN(activeQuote.date)})
            </p>
          )}
          {activeError && !manual.trim() && (
            <p className="font-medium text-amber-700">{activeError}</p>
          )}
        </div>
      )}

      {canPreview && from && to && (
        <div className="space-y-1 border-t border-slate-200 pt-2">
          <div className="flex justify-between">
            <span>Số tiền chuyển:</span>
            <span className="font-semibold">
              {formatCurrency(parsedAmount.toString(), from)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Phí giao dịch ({from}):</span>
            <span className="font-semibold">
              {formatCurrency(parsedFee.toString(), from)}
            </span>
          </div>
          <div className="flex justify-between font-semibold text-slate-900">
            <span>Tổng trích ví nguồn:</span>
            <span>
              {formatCurrency(parsedAmount.plus(parsedFee).toString(), from)}
            </span>
          </div>
          {from !== to && (
            <div className="flex justify-between text-slate-500">
              <span>Tỷ giá áp dụng:</span>
              <span>
                1 {from} = {parsedRate.toFixed()} {to}
              </span>
            </div>
          )}
          <div className="flex justify-between font-bold text-emerald-700">
            <span>Số tiền ví đích nhận:</span>
            <span>
              {formatCurrency(
                parsedAmount
                  .times(parsedRate)
                  .toFixed(to === 'VND' ? 0 : 2, Decimal.ROUND_HALF_UP),
                to,
              )}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export function CardStatements({
  wallet,
  onPayCard,
}: {
  wallet: Wallet;
  onPayCard?: (wallet: Wallet) => void;
}) {
  const [rows, setRows] = useState<CardStatement[]>([]);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    let active = true;
    statementsApi
      .list(wallet.id)
      .then((res) => {
        if (active) setRows(res);
      })
      .catch((err) =>
        showToast('error', 'Tải sao kê thất bại', extractErrorMessage(err)),
      );
    return () => {
      active = false;
    };
  }, [wallet.id, wallet.balance, revision, showToast]);

  const money = (v: string) => formatCurrency(v, wallet.currency);
  const currentDebt = new Decimal(wallet.balance).isNegative()
    ? new Decimal(wallet.balance).negated().toString()
    : '0';

  async function handleCloseStatement(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setSaving(true);
    try {
      await statementsApi.close(wallet.id, {
        closeDate: String(data.get('close')),
        dueDate: String(data.get('due')),
        minimum: Number(data.get('minimum')),
      });
      form.reset();
      showToast('success', 'Đã chốt kỳ sao kê');
      setRevision((v) => v + 1);
    } catch (err) {
      showToast('error', 'Chốt sao kê thất bại', extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-3 border-t border-slate-100 pt-3 text-xs text-slate-600">
      <p className="font-medium text-slate-700">
        Hạn mức {money(wallet.creditLimit ?? '0')} · Dư nợ {money(currentDebt)}{' '}
        · Số dư có{' '}
        {money(new Decimal(wallet.balance).gt(0) ? wallet.balance : '0')}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {onPayCard && !wallet.isArchived && !wallet.reviewRequired && (
          <button
            type="button"
            disabled={new Decimal(currentDebt).isZero()}
            onClick={() => onPayCard(wallet)}
            className="rounded-lg bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
          >
            Thanh toán thẻ
          </button>
        )}
        <Link
          to="/transactions"
          className="font-medium text-slate-500 hover:text-slate-700 hover:underline"
        >
          Ghi lãi / phí thẻ
        </Link>
      </div>

      <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3">
        <p className="text-slate-500">
          Để trả nợ, nhấn &ldquo;Thanh toán thẻ&rdquo; hoặc chuyển tiền từ ví
          thanh toán vào thẻ này.
        </p>
        {rows.length === 0 ? (
          <p className="text-slate-400">Chưa có kỳ sao kê nào được chốt.</p>
        ) : (
          rows.map((r) => {
            const isPaid = new Decimal(r.remaining).isZero();
            const badgeClass = r.overdue
              ? 'bg-rose-100 text-rose-700'
              : isPaid
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-amber-100 text-amber-800';
            const statusLabel = r.overdue
              ? 'Quá hạn'
              : isPaid
                ? 'Đã trả đủ'
                : 'Đang thanh toán';
            return (
              <div
                key={r.id}
                className="rounded-lg border border-slate-200 bg-white p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <b className="text-slate-900">
                    Kỳ {formatDateVN(r.closeDate)}
                  </b>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                  >
                    {statusLabel}
                  </span>
                </div>
                <p className="mt-1">
                  Tổng {money(r.amount)} · Đã trả {money(r.paid)} · Hoàn tiền{' '}
                  {money(r.refundApplied)} · Còn{' '}
                  <strong>{money(r.remaining)}</strong>
                </p>
                <p className="text-slate-500">
                  Tối thiểu {money(r.minimum)} · Hạn {formatDateVN(r.dueDate)}
                </p>
              </div>
            );
          })
        )}

        <form
          className="finance-form space-y-2 border-t border-slate-200 pt-2"
          onSubmit={handleCloseStatement}
        >
          <label>
            Ngày chốt sao kê
            <input name="close" required type="date" max={getTodayVN()} />
          </label>
          <label>
            Hạn thanh toán
            <input name="due" required type="date" />
          </label>
          <label>
            Số tiền tối thiểu trên sao kê ({wallet.currency})
            <input
              name="minimum"
              required
              type="number"
              min="0"
              step={wallet.currency === 'VND' ? 1 : 0.01}
            />
          </label>
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            {saving ? 'Đang chốt...' : 'Chốt sao kê'}
          </button>
        </form>
      </div>
    </div>
  );
}
