import type { TransferPayload } from '../types';
import { safeRandomUuid } from './format';

export interface PendingTransfer {
  key: string;
  payload: TransferPayload;
}
const storageKey = (userId: number) => 'fintrack:pending-transfer:' + userId;
export function readPendingTransfer(userId: number): PendingTransfer | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(storageKey(userId));
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const pending = JSON.parse(raw) as PendingTransfer;
    if (
      pending.key &&
      pending.payload &&
      Number.isInteger(pending.payload.fromWalletId) &&
      Number.isInteger(pending.payload.toWalletId)
    )
      return pending;
  } catch {
    /* A malformed record cannot be replayed. */
  }
  return null;
}
export async function savePendingTransfer(
  userId: number,
  payload: TransferPayload,
) {
  const save = () => {
    const existing = readPendingTransfer(userId);
    if (existing) return existing;
    const pending = { key: safeRandomUuid(), payload };
    localStorage.setItem(storageKey(userId), JSON.stringify(pending));
    return pending;
  };
  return navigator.locks
    ? navigator.locks.request(storageKey(userId), save)
    : save();
}
export function clearPendingTransfer(userId: number, key: string) {
  if (readPendingTransfer(userId)?.key === key)
    localStorage.removeItem(storageKey(userId));
}
