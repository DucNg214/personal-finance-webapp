import {
  ArrowDownLeft,
  ArrowUpRight,
  Scale,
  Wallet as WalletIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { analyticsApi } from '../api/services';
import { useAuth } from '../context/authContextStore';
import { useToast } from '../context/toastContextStore';
import type {
  AnalyticsSummary,
  CashflowItem,
  CategoryBreakdownItem,
} from '../types';
import {
  extractErrorMessage,
  formatCurrency,
  formatRate,
  getCurrentMonthRangeVN,
} from '../utils/format';

const FALLBACK_COLORS = [
  '#10B981',
  '#3B82F6',
  '#F97316',
  '#8B5CF6',
  '#EC4899',
  '#14B8A6',
  '#EAB308',
  '#6366F1',
];

function monthRange(offset: number) {
  const { fromDate } = getCurrentMonthRangeVN();
  const d = new Date(`${fromDate}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + offset);
  const start = d.toISOString().slice(0, 10);
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  return { fromDate: start, toDate: d.toISOString().slice(0, 10) };
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [currency, setCurrency] = useState(user?.currency ?? 'VND');
  const [previous, setPrevious] = useState<AnalyticsSummary | null>(null);
  const money = (v: string | number) => formatCurrency(v, currency);
  const defaultRange = getCurrentMonthRangeVN();
  const [fromDate, setFromDate] = useState(defaultRange.fromDate);
  const [toDate, setToDate] = useState(defaultRange.toDate);
  const [loading, setLoading] = useState(true);

  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [categories, setCategories] = useState<CategoryBreakdownItem[]>([]);
  const [cashflow, setCashflow] = useState<CashflowItem[]>([]);

  const { showToast } = useToast();

  const [failure, setFailure] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([
      analyticsApi.summary({ fromDate, toDate, currency }),
      analyticsApi.byCategory({ type: 'EXPENSE', fromDate, toDate, currency }),
      analyticsApi.cashflow({ groupBy: 'day', fromDate, toDate, currency }),
      analyticsApi.summary({ ...monthRange(-1), currency }),
    ])
      .then(([sumRes, catRes, cfRes, prior]) => {
        if (!active) return;
        setPrevious(prior);
        setSummary(sumRes);
        setCategories(catRes.items);
        setCashflow(cfRes.items);
        setFailure('');
      })
      .catch((err) => {
        if (!active) return;
        const message = extractErrorMessage(err);
        setFailure(message);
        showToast('error', 'Không thể tải dữ liệu tổng quan', message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fromDate, toDate, currency, showToast, revision]);

  const kpiCards = [
    {
      label: 'Tài sản ròng',
      value: summary?.totalWalletBalance ?? '0',
      icon: WalletIcon,
      accent: 'bg-slate-900 text-white',
      valueColor: 'text-slate-900',
    },
    {
      label: 'Tổng thu kỳ này',
      value: summary?.totalIncome ?? '0',
      icon: ArrowDownLeft,
      accent: 'bg-emerald-100 text-emerald-700',
      valueColor: 'text-emerald-600',
    },
    {
      label: 'Chi ròng kỳ này',
      value: summary?.totalExpense ?? '0',
      icon: ArrowUpRight,
      accent: 'bg-rose-100 text-rose-700',
      valueColor: 'text-rose-600',
    },
    {
      label: 'Dòng tiền ròng',
      value: summary?.netBalance ?? '0',
      icon: Scale,
      accent: 'bg-blue-100 text-blue-700',
      valueColor:
        Number(summary?.netBalance ?? 0) >= 0
          ? 'text-emerald-600'
          : 'text-rose-600',
    },
  ];

  const pieData = (failure || loading ? [] : categories)
    .filter((item) => Number(item.grossAmount) > 0)
    .map((item, idx) => ({
      name: item.categoryName,
      value: Number(item.grossAmount),
      percentage: item.percentage,
      color: item.color || FALLBACK_COLORS[idx % FALLBACK_COLORS.length],
    }));

  const barData = (failure || loading ? [] : cashflow).map((item) => ({
    period: item.period.slice(5),
    Thu: Number(item.income),
    Chi: Number(item.grossExpense),
    'Hoàn tiền': Number(item.refund),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Tổng quan tài chính
          </h1>
          <p className="text-sm text-slate-500">
            Theo dõi dòng tiền và tỷ trọng chi tiêu theo thời gian thực
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Đồng báo cáo"
            value={currency}
            onChange={(e) => {
              setLoading(true);
              setCurrency(e.target.value);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-2xs outline-none focus:border-emerald-500"
          >
            {['VND', 'USD', 'EUR'].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          {[-1, 0].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => {
                const r = monthRange(n);
                setLoading(true);
                setFromDate(r.fromDate);
                setToDate(r.toDate);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
            >
              {n ? 'Tháng trước' : 'Tháng này'}
            </button>
          ))}
          <input
            aria-label="Từ ngày"
            type="date"
            value={fromDate}
            onChange={(e) => {
              setLoading(true);
              setFromDate(e.target.value);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-2xs outline-none focus:border-emerald-500"
          />
          <span className="text-xs font-medium text-slate-400">đến</span>
          <input
            aria-label="Đến ngày"
            type="date"
            value={toDate}
            onChange={(e) => {
              setLoading(true);
              setToDate(e.target.value);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-2xs outline-none focus:border-emerald-500"
          />
        </div>
      </div>

      {failure && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <span>{failure}</span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setRevision((n) => n + 1);
            }}
            className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Thử lại
          </button>
        </div>
      )}

      {!failure && !loading && previous && (
        <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-3 text-sm text-slate-600 shadow-2xs">
          Chi tháng trước{' '}
          <strong className="text-slate-900">
            {money(previous.totalExpense)}
          </strong>{' '}
          · Chi kỳ đang chọn{' '}
          <strong className="text-slate-900">
            {money(summary?.totalExpense ?? 0)}
          </strong>{' '}
          · Ngày định giá tài sản{' '}
          <strong className="text-slate-900">{summary?.valuationDate}</strong>
          {summary?.valuationRates
            .filter((q) => q.source !== 'same-currency')
            .map((q) => (
              <span key={q.from} title={q.rate}>
                {' '}
                · {q.from}/{currency} {formatRate(q.rate)} ({q.source}, {q.date}
                )
              </span>
            ))}
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map(({ label, value, icon: Icon, accent, valueColor }) => (
          <div
            key={label}
            className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {label}
              </span>
              <div className={`rounded-xl p-2 ${accent}`}>
                <Icon className="h-4.5 w-4.5" />
              </div>
            </div>
            <p className={`mt-3 text-2xl font-bold tabular-nums ${valueColor}`}>
              {loading ? '...' : failure ? '—' : money(value)}
            </p>
          </div>
        ))}
      </div>

      {!failure && !loading && summary && (
        <p className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
          Tổng chi {money(summary.totalGrossExpense)} · Hoàn tiền{' '}
          {money(summary.totalRefund)} · Chi ròng {money(summary.totalExpense)}
        </p>
      )}
      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
          <h2 className="mb-4 text-base font-bold text-slate-900">
            Tỷ trọng chi tiêu theo danh mục (trước hoàn tiền)
          </h2>
          {pieData.length === 0 ? (
            <div className="flex h-72 items-center justify-center text-sm text-slate-400">
              Chưa có dữ liệu chi tiêu trong khoảng thời gian này
            </div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={95}
                    paddingAngle={3}
                  >
                    {pieData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => money(Number(val ?? 0))} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs">
          <h2 className="mb-4 text-base font-bold text-slate-900">
            Dòng tiền Thu / Chi theo ngày
          </h2>
          {barData.length === 0 ? (
            <div className="flex h-72 items-center justify-center text-sm text-slate-400">
              Chưa có giao dịch trong khoảng thời gian này
            </div>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="period" tick={{ fontSize: 12 }} />
                  <YAxis
                    tick={{ fontSize: 12 }}
                    tickFormatter={(v) =>
                      new Intl.NumberFormat('vi-VN', {
                        notation: 'compact',
                        maximumFractionDigits: 1,
                      }).format(v)
                    }
                  />
                  <Tooltip formatter={(val) => money(Number(val ?? 0))} />
                  <Legend />
                  <Bar dataKey="Thu" fill="#10B981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Chi" fill="#F43F5E" radius={[6, 6, 0, 0]} />
                  <Bar
                    dataKey="Hoàn tiền"
                    fill="#3B82F6"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
