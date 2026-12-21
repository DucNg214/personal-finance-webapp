export type WalletType = 'CASH' | 'BANK' | 'E_WALLET' | 'CREDIT_CARD';
export type TransactionType = 'INCOME' | 'EXPENSE';
export type BudgetPeriod = 'WEEKLY' | 'MONTHLY';
export type RecurringFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export interface User {
  id: number;
  email: string;
  fullName: string;
  currency: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthResponse {
  accessToken: string;
  user: User;
}

export interface Wallet {
  currency: string;
  reviewRequired: boolean;
  creditLimit: string | null;
  closingDay: number | null;
  id: number;
  userId: number;
  name: string;
  type: WalletType;
  initialBalance: string;
  balance: string;
  isArchived: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CardStatement {
  id: number;
  walletId: number;
  closeDate: string;
  dueDate: string;
  amount: string;
  paid: string;
  refundApplied: string;
  minimum: string;
  remaining: string;
  overdue: boolean;
  status?: 'PAID' | 'OVERDUE' | 'OPEN';
}

export interface FxQuote {
  rate: string;
  date: string;
  source: string;
}

export interface CategoryTreeNode {
  id: number;
  userId: number | null;
  parentId: number | null;
  name: string;
  type: TransactionType;
  icon: string | null;
  color: string | null;
  isSystem: boolean;
  children: CategoryTreeNode[];
}

export interface BudgetAlert {
  currency: string;
  budgetId: number;
  categoryId: number;
  categoryName: string;
  budgetAmount: string;
  spentAmount: string;
  remainingAmount: string;
  percentage: number;
  isWarning: boolean;
  isExceeded: boolean;
  message: string;
}

export interface Transaction {
  id: number;
  userId: number;
  walletId: number;
  categoryId: number;
  type: TransactionType;
  amount: string;
  note: string | null;
  transactionDate: string;
  isCardRefund?: boolean;
  recurringId: number | null;
  createdAt: string;
  wallet: Wallet;
  category: {
    id: number;
    name: string;
    type: TransactionType;
    icon: string | null;
    color: string | null;
  };
  budgetAlert?: BudgetAlert;
}

export interface CsvPreviewRow {
  lineNumber: number;
  transactionDate: string;
  type: TransactionType;
  amount: string;
  walletId: number;
  walletName?: string;
  categoryId: number;
  categoryName?: string;
  note: string | null;
  importId: string | null;
  status?: 'NEW' | 'SKIPPED';
}

export interface CsvImportResult {
  importedCount: number;
  skipped: number;
  rows?: CsvPreviewRow[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface TransferPayload {
  fromWalletId: number;
  toWalletId: number;
  amount: number;
  fee?: number;
  note?: string;
  transferDate?: string;
  exchangeRate?: string | number;
  expectedReferenceRate?: string;
}
export interface Transfer {
  receivedAmount: string | null;
  exchangeRate?: string | null;
  rateDate?: string | null;
  rateSource?: string | null;
  id: number;
  userId: number;
  fromWalletId: number;
  toWalletId: number;
  amount: string;
  fee: string;
  note: string | null;
  transferDate: string;
  fromWallet: Wallet;
  toWallet: Wallet;
}

export interface BudgetProgress {
  currency: string;
  id: number;
  userId: number;
  categoryId: number;
  amount: string;
  period: BudgetPeriod;
  startDate: string;
  endDate: string;
  category: {
    id: number;
    name: string;
    icon: string | null;
    color: string | null;
  };
  spentAmount: string;
  remainingAmount: string;
  percentage: number;
  isWarning: boolean;
  isExceeded: boolean;
}

export interface AnalyticsSummary {
  currency: string;
  valuationDate: string;
  valuationRates: {
    from: string;
    date: string;
    source: string;
    rate: string;
  }[];
  totalIncome: string;
  totalExpense: string;
  totalGrossExpense: string;
  totalRefund: string;
  netBalance: string;
  totalWalletBalance: string;
}

export interface CategoryBreakdownItem {
  categoryId: number;
  categoryName: string;
  icon: string | null;
  color: string | null;
  amount: string;
  percentage: number;
  transactionCount: number;
  grossAmount: string;
  refundAmount: string;
}

export interface CategoryBreakdownResponse {
  currency: string;
  type: TransactionType;
  totalAmount: string;
  grossTotal: string;
  refundTotal: string;
  items: CategoryBreakdownItem[];
}

export interface CashflowItem {
  period: string;
  income: string;
  expense: string;
  grossExpense: string;
  refund: string;
  net: string;
}

export interface CashflowResponse {
  currency: string;
  groupBy: 'day' | 'month';
  items: CashflowItem[];
}

export interface RecurringTransaction {
  id: number;
  userId: number;
  walletId: number;
  categoryId: number;
  type: TransactionType;
  amount: string;
  note: string | null;
  frequency: RecurringFrequency;
  startDate: string;
  endDate: string | null;
  nextRunDate: string;
  isActive: boolean;
  wallet: Wallet;
  category: {
    id: number;
    name: string;
    type: TransactionType;
    color: string | null;
  };
}

export interface RecurringRun {
  id: number;
  recurringId: number;
  dueDate: string;
  transactionId: number | null;
  error: string | null;
  updatedAt: string;
}
