import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, TransactionType } from '@prisma/client';
import ExcelJS from 'exceljs';
import { parseString, writeToBuffer } from 'fast-csv';
import { BusinessException } from '../../common/exceptions/business.exception.js';
import { ErrorCode } from '../../common/exceptions/error-codes.enum.js';
import {
  applyDelta,
  checkPrecision,
  dateRange,
  financialDate,
  invalid,
  lockWallets,
} from '../../common/finance.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from '../../redis/redis.service.js';
import { ExportTransactionDto } from './dto/export-transaction.dto.js';

type CsvContent = Pick<
  ParsedCsvRow,
  'transactionDate' | 'type' | 'amount' | 'walletId' | 'categoryId' | 'note'
>;
function sameContent(a: CsvContent, b: CsvContent) {
  return (
    +a.transactionDate === +b.transactionDate &&
    a.type === b.type &&
    a.amount.eq(b.amount) &&
    a.walletId === b.walletId &&
    a.categoryId === b.categoryId &&
    (a.note?.trim() || null) === (b.note?.trim() || null)
  );
}
function csvText(value: string) {
  return /^(?:[=+@\-\s]|text:)/u.test(value) ? `text:${value}` : value;
}

const EXPORT_COLUMNS = [
  'transactionDate',
  'type',
  'amount',
  'walletId',
  'categoryId',
  'note',
  'importId',
];

const PG_INT4_MAX = 2147483647;

export interface ParsedCsvRow {
  importId: string | null;
  lineNumber: number;
  transactionDate: Date;
  type: TransactionType;
  amount: Prisma.Decimal;
  walletId: number;
  categoryId: number;
  note: string | null;
}

export interface CsvPreviewRow {
  lineNumber: number;
  transactionDate: string;
  type: TransactionType;
  amount: string;
  walletId: number;
  walletName: string;
  categoryId: number;
  categoryName: string;
  note: string | null;
  importId: string | null;
  status: 'NEW' | 'SKIPPED';
}

import { rebuildStatementAllocations } from '../finance/card-statement.service.js';
@Injectable()
export class ImportExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redisService: RedisService,
  ) {}

  async exportTransactions(
    userId: number,
    query: ExportTransactionDto,
  ): Promise<{ buffer: Buffer; contentType: string; fileName: string }> {
    const format = query.format ?? 'xlsx';

    const where: Prisma.TransactionWhereInput = {
      userId,
      deletedAt: null,
      ...(query.walletId !== undefined ? { walletId: query.walletId } : {}),
      ...(query.categoryId !== undefined
        ? { categoryId: query.categoryId }
        : {}),
      ...(query.type !== undefined ? { type: query.type } : {}),
    };

    if (query.fromDate || query.toDate) {
      where.transactionDate = dateRange(query.fromDate, query.toDate);
    }

    if (query.minAmount !== undefined || query.maxAmount !== undefined) {
      where.amount = {
        ...(query.minAmount !== undefined
          ? { gte: new Prisma.Decimal(query.minAmount.toString()) }
          : {}),
        ...(query.maxAmount !== undefined
          ? { lte: new Prisma.Decimal(query.maxAmount.toString()) }
          : {}),
      };
    }

    if (query.keyword && query.keyword.trim().length > 0) {
      where.note = {
        contains: query.keyword.trim(),
        mode: 'insensitive',
      };
    }

    const transactions = await this.prisma.transaction.findMany({
      where,
      include: {
        wallet: { select: { name: true, currency: true } },
        category: { select: { name: true } },
      },
      orderBy: [{ transactionDate: 'desc' }, { id: 'desc' }],
    });

    if (format === 'csv') {
      const rows = transactions
        .slice()
        .reverse()
        .map((t) => [
          t.transactionDate.toISOString(),
          t.type,
          t.amount.toString(),
          t.walletId,
          t.categoryId,
          csvText(t.note ?? ''),
          csvText(t.importId ?? `fintrack-${t.id}`),
        ]);
      return {
        buffer: await writeToBuffer([EXPORT_COLUMNS, ...rows], {
          writeBOM: true,
          quoteColumns: true,
        }),
        contentType: 'text/csv; charset=utf-8',
        fileName: 'transactions.csv',
      };
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Personal Finance Webapp';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Transactions');
    sheet.columns = [
      { header: 'Ngày giao dịch', key: 'transactionDate', width: 22 },
      { header: 'Loại', key: 'type', width: 12 },
      { header: 'Danh mục', key: 'category', width: 24 },
      { header: 'Ví', key: 'wallet', width: 22 },
      { header: 'Loại tiền', key: 'currency', width: 12 },
      { header: 'Số tiền', key: 'amount', width: 18 },
      { header: 'Ghi chú', key: 'note', width: 35 },
    ];

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

    for (const tx of transactions) {
      const formattedDate = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(tx.transactionDate);

      sheet.addRow({
        transactionDate: formattedDate,
        type: tx.type,
        category: tx.category.name,
        wallet: tx.wallet.name,
        currency: tx.wallet.currency,
        amount: Number(tx.amount.toFixed(2)),
        note: tx.note ?? '',
      });
    }

    sheet.getColumn('amount').numFmt = '#,##0.00';

    const dateStamp = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(new Date());

    const xlsxRaw = await workbook.xlsx.writeBuffer();
    return {
      buffer: Buffer.from(xlsxRaw),
      contentType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileName: `transactions_${dateStamp}.xlsx`,
    };
  }

  async importTransactionsCsv(
    userId: number,
    fileBuffer: Buffer | undefined,
    preview = false,
  ) {
    if (!fileBuffer || fileBuffer.length === 0) {
      throw new BusinessException(
        ErrorCode.VALIDATION_ERROR,
        'Vui lòng tải lên file CSV hợp lệ',
        HttpStatus.BAD_REQUEST,
      );
    }

    const content = fileBuffer
      .toString('utf8')
      .replace(/^\uFEFF/, '')
      .trim();

    if (!content) {
      throw new BusinessException(
        ErrorCode.VALIDATION_ERROR,
        'File CSV không có dữ liệu',
        HttpStatus.BAD_REQUEST,
      );
    }

    const lines = await new Promise<string[][]>((resolve, reject) => {
      const rows: string[][] = [];
      parseString(content, { ignoreEmpty: true, maxRows: 1002 })
        .on('data', (row: string[]) => rows.push(row))
        .on('error', () =>
          reject(
            new BusinessException(
              ErrorCode.VALIDATION_ERROR,
              'Cấu trúc CSV không hợp lệ',
              HttpStatus.BAD_REQUEST,
            ),
          ),
        )
        .on('end', () => resolve(rows));
    });

    if (lines.length > 1001) {
      invalid('Mỗi file tối đa 1000 giao dịch');
    }

    if (lines.length < 2) {
      throw new BusinessException(
        ErrorCode.VALIDATION_ERROR,
        'File CSV phải có dòng tiêu đề và ít nhất 1 dòng dữ liệu',
        HttpStatus.BAD_REQUEST,
      );
    }

    const expectedHeader = [
      'transactionDate',
      'type',
      'amount',
      'walletId',
      'categoryId',
      'note',
    ];
    const actualHeader = lines[0].map((h) => h.trim());
    const headerValid =
      (actualHeader.length === 6 ||
        (actualHeader.length === 7 && actualHeader[6] === 'importId')) &&
      expectedHeader.every((col, idx) => actualHeader[idx] === col);

    if (!headerValid) {
      throw new BusinessException(
        ErrorCode.VALIDATION_ERROR,
        `Tiêu đề CSV phải là: ${expectedHeader.join(',')}`,
        HttpStatus.BAD_REQUEST,
      );
    }

    const [wallets, categories] = await Promise.all([
      this.prisma.wallet.findMany({ where: { userId } }),
      this.prisma.category.findMany({
        where: { OR: [{ userId }, { userId: null }] },
      }),
    ]);

    const resolveId = (
      input: string,
      items: { id: number; name: string }[],
    ) => {
      if (/^\d+$/.test(input)) return Number(input);
      const matches = items.filter((i) => i.name === input);
      return matches.length === 1 ? matches[0].id : 0;
    };

    const parsedRows: ParsedCsvRow[] = [];

    for (let i = 1; i < lines.length; i++) {
      const lineNumber = i + 1;
      const cols = lines[i];

      if (cols.length < 5) {
        throw new BusinessException(
          ErrorCode.VALIDATION_ERROR,
          `Dòng ${lineNumber}: thiếu cột dữ liệu bắt buộc`,
          HttpStatus.BAD_REQUEST,
        );
      }
      if (cols.length > actualHeader.length) {
        throw new BusinessException(
          ErrorCode.VALIDATION_ERROR,
          `Dòng ${lineNumber}: số cột vượt quá tiêu đề chuẩn`,
          HttpStatus.BAD_REQUEST,
        );
      }

      const [rawDate, rawType, rawAmount, rawWalletId, rawCategoryId] =
        cols.map((c) => c.trim());

      const mapped = actualHeader[6] === 'importId';
      const decode = (v: string) =>
        mapped && v.startsWith('text:') ? v.slice(5) : v;
      const rawNote = decode(cols[5] ?? '').trim();
      const rawImportId = decode(cols[6] ?? '').trim();
      if (rawNote.length > 500 || rawImportId.length > 160) {
        invalid(`Dòng ${lineNumber} — ghi chú hoặc mã quá dài`);
      }

      let parsedDate: Date;
      try {
        parsedDate = financialDate(rawDate);
      } catch {
        invalid(`Dòng ${lineNumber}: ngày giao dịch không hợp lệ`);
      }

      if (
        rawType !== TransactionType.INCOME &&
        rawType !== TransactionType.EXPENSE
      ) {
        throw new BusinessException(
          ErrorCode.VALIDATION_ERROR,
          `Dòng ${lineNumber}: type phải là INCOME hoặc EXPENSE`,
          HttpStatus.BAD_REQUEST,
        );
      }

      if (!/^\d+(\.\d{1,2})?$/.test(rawAmount)) {
        throw new BusinessException(
          ErrorCode.VALIDATION_ERROR,
          `Dòng ${lineNumber}: amount "${rawAmount}" không hợp lệ`,
          HttpStatus.BAD_REQUEST,
        );
      }

      const amount = new Prisma.Decimal(rawAmount);
      if (!amount.gt(new Prisma.Decimal(0))) {
        throw new BusinessException(
          ErrorCode.VALIDATION_ERROR,
          `Dòng ${lineNumber}: amount phải lớn hơn 0`,
          HttpStatus.BAD_REQUEST,
        );
      }

      const walletId = resolveId(
        rawWalletId,
        wallets.filter((w) => !w.deletedAt),
      );
      if (
        !Number.isInteger(walletId) ||
        walletId < 1 ||
        walletId > PG_INT4_MAX
      ) {
        throw new BusinessException(
          ErrorCode.VALIDATION_ERROR,
          `Dòng ${lineNumber}: walletId "${rawWalletId}" không hợp lệ`,
          HttpStatus.BAD_REQUEST,
        );
      }

      const targetWallet = wallets.find((w) => w.id === walletId);
      const expectedCategoryType =
        targetWallet?.type === 'CREDIT_CARD' ? 'EXPENSE' : rawType;
      const categoryId = resolveId(
        rawCategoryId,
        categories.filter(
          (c) => c.type === expectedCategoryType && !c.deletedAt,
        ),
      );

      if (
        !Number.isInteger(categoryId) ||
        categoryId < 1 ||
        categoryId > PG_INT4_MAX
      ) {
        throw new BusinessException(
          ErrorCode.VALIDATION_ERROR,
          `Dòng ${lineNumber}: categoryId "${rawCategoryId}" không hợp lệ`,
          HttpStatus.BAD_REQUEST,
        );
      }

      parsedRows.push({
        importId: rawImportId || null,
        lineNumber,
        transactionDate: parsedDate,
        type: rawType,
        amount,
        walletId,
        categoryId,
        note: rawNote.length > 0 ? rawNote : null,
      });
    }

    const result = await this.prisma.$transaction(
      async (tx) => {
        // Serialize imports for a user so a key cannot race on two different wallets.
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
        const seen = new Map<string, ParsedCsvRow>();
        const newRows: ParsedCsvRow[] = [];
        const previewRows: CsvPreviewRow[] = [];
        const addPreview = (row: ParsedCsvRow, status: 'NEW' | 'SKIPPED') => {
          if (!preview || previewRows.length >= 20) return;
          previewRows.push({
            ...row,
            transactionDate: row.transactionDate.toISOString(),
            amount: row.amount.toString(),
            walletName:
              wallets.find((w) => w.id === row.walletId)?.name ??
              '#' + row.walletId,
            categoryName:
              categories.find((c) => c.id === row.categoryId)?.name ??
              '#' + row.categoryId,
            status,
          });
        };
        for (const row of parsedRows) {
          const { importId, lineNumber } = row;
          if (importId) {
            const own = /^fintrack-(\d+)$/.exec(importId);
            const ownId = own ? Number(own[1]) : 0;
            const existing =
              seen.get(importId) ??
              (await tx.transaction.findUnique({
                where: { userId_importId: { userId, importId } },
              })) ??
              (ownId > 0 && ownId <= PG_INT4_MAX
                ? await tx.transaction.findFirst({
                    where: { userId, id: ownId },
                  })
                : null);
            if (existing) {
              if (!sameContent(existing, row))
                throw new BusinessException(
                  ErrorCode.VALIDATION_ERROR,
                  `Dòng ${lineNumber}: mã ${importId} có nội dung khác với giao dịch đã ghi`,
                  409,
                );
              addPreview(row, 'SKIPPED');
              continue;
            }
            seen.set(importId, row);
          }
          newRows.push(row);
          addPreview(row, 'NEW');
        }
        const walletsById = await lockWallets(
          tx,
          userId,
          newRows.map((r) => r.walletId),
        );
        for (const row of newRows) {
          const { lineNumber, importId, ...data } = row;
          const wallet = walletsById.get(row.walletId)!;
          try {
            const category = await tx.category.findFirst({
              where: {
                id: row.categoryId,
                deletedAt: null,
                type: wallet.type === 'CREDIT_CARD' ? 'EXPENSE' : row.type,
                OR: [{ userId }, { userId: null }],
              },
            });
            if (!category) invalid('Danh mục không khớp');
            checkPrecision(row.amount, wallet.currency);
            await applyDelta(
              tx,
              wallet,
              row.type === 'INCOME' ? row.amount : row.amount.neg(),
              row.transactionDate,
              preview,
            );
            if (!preview)
              await tx.transaction.create({
                data: {
                  ...data,
                  importId,
                  userId,
                  isCardRefund:
                    wallet.type === 'CREDIT_CARD' && row.type === 'INCOME',
                },
              });
          } catch (error) {
            if (error instanceof BusinessException)
              invalid(`Dòng ${lineNumber} — ${error.message}`);
            throw error;
          }
        }
        if (!preview)
          for (const wallet of walletsById.values())
            if (wallet.type === 'CREDIT_CARD')
              await rebuildStatementAllocations(tx, wallet.id);
        const count = newRows.length;
        return {
          importedCount: count,
          skipped: parsedRows.length - count,
          rows: preview ? previewRows : undefined,
        };
      },
      { timeout: 30000 },
    );

    if (!preview) {
      await this.redisService.delByPattern(`cache:analytics:${userId}:*`);
    }
    return result;
  }
}
