import Decimal from 'decimal.js-light';
import type {
  CategoryTreeNode,
  RecurringFrequency,
  WalletType,
} from '../types';

export function formatCurrency(
  value: string | number,
  currency = 'VND',
): string {
  const num = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(num)) return '—';
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency,
    maximumFractionDigits: currency === 'VND' ? 0 : 2,
  }).format(num);
}

export function formatRate(value: string) {
  const n = Number(value);
  return new Intl.NumberFormat('vi-VN', { maximumSignificantDigits: 7 }).format(
    n,
  );
}

export function formatDateVN(isoDate: string): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function getVnDayFromDate(isoDate: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(isoDate));
}

export function getTodayVN(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date());
}

export function getCurrentMonthRangeVN(): { fromDate: string; toDate: string } {
  const today = getTodayVN(); // YYYY-MM-DD
  const [yearStr, monthStr] = today.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    fromDate: `${yearStr}-${monthStr}-01`,
    toDate: `${yearStr}-${monthStr}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function flattenCategories(
  nodes: CategoryTreeNode[],
  prefix = '',
): Array<{
  id: number;
  label: string;
  name: string;
  type: CategoryTreeNode['type'];
  isRoot: boolean;
}> {
  const result: Array<{
    id: number;
    label: string;
    name: string;
    type: CategoryTreeNode['type'];
    isRoot: boolean;
  }> = [];

  for (const node of nodes) {
    const label = prefix ? `${prefix} › ${node.name}` : node.name;
    result.push({
      id: node.id,
      label,
      name: node.name,
      type: node.type,
      isRoot: !prefix,
    });
    if (node.children && node.children.length > 0) {
      result.push(...flattenCategories(node.children, label));
    }
  }

  return result;
}

export function safeParseDecimal(raw: string): Decimal | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
  try {
    return new Decimal(trimmed);
  } catch {
    return null;
  }
}

export function safeRandomUuid(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
}

export const WALLET_TYPE_LABELS: Record<WalletType, string> = {
  CASH: 'Tiền mặt',
  BANK: 'Ngân hàng',
  E_WALLET: 'Ví điện tử',
  CREDIT_CARD: 'Thẻ tín dụng',
};

export const FREQUENCY_LABELS: Record<RecurringFrequency, string> = {
  DAILY: 'Hằng ngày',
  WEEKLY: 'Hằng tuần',
  MONTHLY: 'Hằng tháng',
  YEARLY: 'Hằng năm',
};

export function extractErrorMessage(
  err: unknown,
  fallback = 'Đã xảy ra lỗi',
): string {
  if (typeof err === 'object' && err !== null) {
    const maybe = err as {
      response?: { data?: { message?: string } };
      message?: string;
    };
    if (maybe.response?.data?.message) {
      return maybe.response.data.message;
    }
    if (maybe.message) {
      return maybe.message;
    }
  }
  return fallback;
}
