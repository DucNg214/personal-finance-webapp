import type { AxiosResponse } from 'axios';
import type {
  AnalyticsSummary,
  AuthResponse,
  BudgetPeriod,
  BudgetProgress,
  CardStatement,
  CashflowResponse,
  CategoryBreakdownResponse,
  CategoryTreeNode,
  CsvImportResult,
  FxQuote,
  PaginatedResponse,
  RecurringFrequency,
  RecurringRun,
  RecurringTransaction,
  Transaction,
  TransactionType,
  Transfer,
  TransferPayload,
  User,
  Wallet,
  WalletType,
} from '../types';
import axiosClient from './axiosClient';

export const authApi = {
  login: (payload: { email: string; password: string }) =>
    axiosClient.post<unknown, AuthResponse>('/auth/login', payload),
  register: (payload: { email: string; password: string; fullName: string }) =>
    axiosClient.post<unknown, User>('/auth/register', payload),
  logout: (refreshToken?: string) =>
    axiosClient.post<unknown, { loggedOut: boolean }>('/auth/logout', {
      refreshToken,
    }),
  getMe: () => axiosClient.get<unknown, User>('/users/me'),
};

export const usersApi = {
  updateProfile: (payload: { fullName?: string; currency?: string }) =>
    axiosClient.put<unknown, User>('/users/me', payload),
  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    axiosClient.patch<unknown, { passwordChanged: boolean }>(
      '/users/me/password',
      payload,
    ),
};

export const walletsApi = {
  get: (id: number) => axiosClient.get<unknown, Wallet>('/wallets/' + id),
  list: () => axiosClient.get<unknown, Wallet[]>('/wallets'),
  create: (payload: {
    name: string;
    type: WalletType;
    initialBalance: number;
    currency?: string;
    creditLimit?: number;
    closingDay?: number;
  }) => axiosClient.post<unknown, Wallet>('/wallets', payload),
  update: (
    id: number,
    payload: {
      name?: string;
      type?: WalletType;
      isArchived?: boolean;
      confirmLegacyVnd?: boolean;
      creditLimit?: number;
      closingDay?: number;
    },
  ) => axiosClient.put<unknown, Wallet>(`/wallets/${id}`, payload),
  remove: (id: number) =>
    axiosClient.delete<unknown, { id: number }>(`/wallets/${id}`),
};

export const fxApi = {
  quote: (params: { from: string; to: string; date: string }) =>
    axiosClient.get<unknown, FxQuote>('/fx/quote', { params }),
};

export const statementsApi = {
  list: (walletId: number) =>
    axiosClient.get<unknown, CardStatement[]>(
      `/wallets/${walletId}/statements`,
    ),
  close: (
    walletId: number,
    payload: { closeDate: string; dueDate: string; minimum: number },
  ) =>
    axiosClient.post<unknown, CardStatement>(
      `/wallets/${walletId}/statements`,
      payload,
    ),
};

export const categoriesApi = {
  list: (type?: TransactionType) =>
    axiosClient.get<unknown, CategoryTreeNode[]>('/categories', {
      params: type ? { type } : undefined,
    }),
  create: (payload: {
    name: string;
    type: TransactionType;
    parentId?: number;
  }) => axiosClient.post<unknown, CategoryTreeNode>('/categories', payload),
  update: (id: number, payload: { name?: string; parentId?: number | null }) =>
    axiosClient.put<unknown, CategoryTreeNode>(`/categories/${id}`, payload),
  remove: (id: number) =>
    axiosClient.delete<unknown, { id: number }>(`/categories/${id}`),
};

export const transactionsApi = {
  list: (params: Record<string, string | number | undefined>) =>
    axiosClient.get<unknown, PaginatedResponse<Transaction>>('/transactions', {
      params,
    }),
  create: (payload: {
    walletId: number;
    categoryId: number;
    type: TransactionType;
    amount: number;
    note?: string;
    transactionDate?: string;
  }) => axiosClient.post<unknown, Transaction>('/transactions', payload),
  update: (
    id: number,
    payload: {
      walletId?: number;
      categoryId?: number;
      type?: TransactionType;
      amount?: number;
      note?: string;
      transactionDate?: string;
    },
  ) => axiosClient.put<unknown, Transaction>(`/transactions/${id}`, payload),
  remove: (id: number) =>
    axiosClient.delete<unknown, { id: number }>(`/transactions/${id}`),
  exportFile: (params: Record<string, string | number | undefined>) =>
    axiosClient.get<Blob, AxiosResponse<Blob>>('/transactions/export', {
      params,
      responseType: 'blob',
    }),
  importCsv: (file: File, preview = false) => {
    const formData = new FormData();
    formData.append('file', file);
    return axiosClient.post<unknown, CsvImportResult>(
      `/transactions/import${preview ? '?preview=true' : ''}`,
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
      },
    );
  },
};

export const transfersApi = {
  findByKey: (key: string) =>
    axiosClient.get<unknown, Transfer>('/transfers/by-key', {
      headers: { 'Idempotency-Key': key },
    }),
  list: (params?: Record<string, string | number | undefined>) =>
    axiosClient.get<unknown, PaginatedResponse<Transfer>>('/transfers', {
      params,
    }),
  create: (payload: TransferPayload, idempotencyKey: string) =>
    axiosClient.post<unknown, Transfer>('/transfers', payload, {
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    }),
};

export const budgetsApi = {
  list: () => axiosClient.get<unknown, BudgetProgress[]>('/budgets'),
  create: (payload: {
    categoryId: number;
    amount: number;
    currency?: string;
    period: BudgetPeriod;
    startDate: string;
    endDate: string;
  }) => axiosClient.post<unknown, BudgetProgress>('/budgets', payload),
  update: (
    id: number,
    payload: {
      amount?: number;
      period?: BudgetPeriod;
      startDate?: string;
      endDate?: string;
    },
  ) => axiosClient.put<unknown, BudgetProgress>(`/budgets/${id}`, payload),
  remove: (id: number) =>
    axiosClient.delete<unknown, { id: number }>(`/budgets/${id}`),
};

export const analyticsApi = {
  summary: (params?: {
    fromDate?: string;
    toDate?: string;
    currency?: string;
  }) =>
    axiosClient.get<unknown, AnalyticsSummary>('/analytics/summary', {
      params,
    }),
  byCategory: (params?: {
    currency?: string;
    type?: TransactionType;
    fromDate?: string;
    toDate?: string;
  }) =>
    axiosClient.get<unknown, CategoryBreakdownResponse>(
      '/analytics/by-category',
      { params },
    ),
  cashflow: (params?: {
    currency?: string;
    groupBy?: 'day' | 'month';
    fromDate?: string;
    toDate?: string;
  }) =>
    axiosClient.get<unknown, CashflowResponse>('/analytics/cashflow', {
      params,
    }),
};

export const recurringApi = {
  list: () =>
    axiosClient.get<unknown, RecurringTransaction[]>('/recurring-transactions'),
  create: (payload: {
    walletId: number;
    categoryId: number;
    type: TransactionType;
    amount: number;
    note?: string;
    frequency: RecurringFrequency;
    startDate: string;
    endDate?: string;
  }) =>
    axiosClient.post<unknown, RecurringTransaction>(
      '/recurring-transactions',
      payload,
    ),
  update: (
    id: number,
    payload: {
      walletId?: number;
      categoryId?: number;
      type?: TransactionType;
      amount?: number;
      note?: string;
      frequency?: RecurringFrequency;
      startDate?: string;
      endDate?: string | null;
    },
  ) =>
    axiosClient.put<unknown, RecurringTransaction>(
      `/recurring-transactions/${id}`,
      payload,
    ),
  history: (id: number) =>
    axiosClient.get<unknown, RecurringRun[]>(
      `/recurring-transactions/${id}/history`,
    ),
  toggle: (id: number) =>
    axiosClient.patch<unknown, RecurringTransaction>(
      `/recurring-transactions/${id}/toggle`,
    ),
  remove: (id: number) =>
    axiosClient.delete<unknown, { id: number }>(
      `/recurring-transactions/${id}`,
    ),
  runNow: () =>
    axiosClient.post<
      unknown,
      { processed: number; succeeded: number; failed: number }
    >('/recurring-transactions/run-now'),
};
