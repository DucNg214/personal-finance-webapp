import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { walletsApi } from '../api/services';
import { CardStatements } from '../components/WalletFinance';
import TransferModal from '../components/TransferModal';
import type { Wallet } from '../types';
import { formatCurrency, extractErrorMessage } from '../utils/format';
import { useToast } from '../context/toastContextStore';

export default function CardDetailsPage() {
  const { id } = useParams();
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [card, setCard] = useState<Wallet | null>(null);
  const [error, setError] = useState('');
  const [pay, setPay] = useState(false);
  const { showToast } = useToast();
  const [revision, setRevision] = useState(0);
  const reload = useCallback(async () => {
    setRevision((v) => v + 1);
  }, []);
  useEffect(() => {
    let active = true;
    Promise.all([walletsApi.get(Number(id)), walletsApi.list()])
      .then(([selected, list]) => {
        if (!active) return;
        if (selected.type !== 'CREDIT_CARD')
          throw Error('Ví này không phải thẻ tín dụng');
        setCard(selected);
        setWallets(list);
        setError('');
      })
      .catch((err) => {
        if (active) setError(extractErrorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [id, revision]);
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link to="/wallets" className="text-sm font-medium text-emerald-700">
        ← Tất cả ví
      </Link>
      {error ? (
        <p role="alert">{error}</p>
      ) : !card ? (
        <p>Đang tải thẻ…</p>
      ) : (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h1 className="text-2xl font-bold text-slate-900">{card.name}</h1>
            <p className="mt-1 text-slate-500">
              Thẻ tín dụng · {card.currency}
            </p>
            <p className="mt-4 text-2xl font-semibold">
              {formatCurrency(card.balance, card.currency)}
            </p>
            <CardStatements
              wallet={card}
              onPayCard={() => {
                if (
                  wallets.some(
                    (w) =>
                      w.type !== 'CREDIT_CARD' &&
                      !w.isArchived &&
                      !w.reviewRequired,
                  )
                )
                  setPay(true);
                else
                  showToast('warning', 'Bạn cần một ví thanh toán hoạt động');
              }}
            />
          </div>
          {pay && (
            <TransferModal
              wallets={wallets}
              initialToWalletId={String(card.id)}
              onDismiss={() => setPay(false)}
              onTransferred={reload}
            />
          )}
        </>
      )}
    </div>
  );
}
