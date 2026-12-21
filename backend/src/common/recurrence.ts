import {RecurringFrequency} from '@prisma/client';
export function advanceDate(date: Date, frequency: RecurringFrequency, anchor: Date): Date {
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth();
    const day = date.getUTCDate();

    switch (frequency) {
      case RecurringFrequency.DAILY:
        return new Date(Date.UTC(year, month, day + 1));
      case RecurringFrequency.WEEKLY:
        return new Date(Date.UTC(year, month, day + 7));
      case RecurringFrequency.MONTHLY: {
        const targetMonth = month + 1;
        const lastDayOfTargetMonth = new Date(
          Date.UTC(year, targetMonth + 1, 0),
        ).getUTCDate();
        return new Date(
          Date.UTC(year, targetMonth, Math.min(anchor.getUTCDate(), lastDayOfTargetMonth)),
        );
      }
      case RecurringFrequency.YEARLY: {
        const lastDayOfMonth = new Date(
          Date.UTC(year + 1, month + 1, 0),
        ).getUTCDate();
        return new Date(
          Date.UTC(year + 1, month, Math.min(anchor.getUTCDate(), lastDayOfMonth)),
        );
      }
    }
  }
