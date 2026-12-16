import { useEffect, useRef } from 'react';
import { Pencil, Trash2, X } from 'lucide-react';
import type { Transaction } from '../types/expense';
import { formatDisplayDate, formatSignedVND } from '../utils/ledger';

interface TransactionDetailModalProps {
  transaction: Transaction | null;
  onClose: () => void;
  onEdit: (transaction: Transaction) => void;
  onRequestDelete: (transaction: Transaction) => void;
}

export function TransactionDetailModal({
  transaction,
  onClose,
  onEdit,
  onRequestDelete,
}: TransactionDetailModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!transaction) return;
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [transaction, onClose]);

  if (!transaction) return null;

  const isIncome = transaction.type === 'income';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3
              id="detail-modal-title"
              className="text-lg font-semibold text-slate-900 break-words"
            >
              {transaction.title}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Chi tiết giao dịch · {formatDisplayDate(transaction.date)}
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết giao dịch"
            className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="my-5 py-4 border-y border-slate-100 flex items-baseline justify-between gap-4">
          <span className="text-xs font-medium text-slate-500">Số tiền</span>
          <span
            className={`text-2xl font-bold tabular-nums ${
              isIncome ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatSignedVND(transaction.amount, transaction.type)}
          </span>
        </div>

        <dl className="space-y-3 text-sm">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-slate-500">Loại giao dịch</dt>
            <dd className="font-medium text-slate-900">
              {isIncome ? 'Thu nhập' : 'Chi tiêu'}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-slate-500">Danh mục</dt>
            <dd className="font-medium text-slate-900">{transaction.category}</dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-slate-500">Ngày ghi nhận</dt>
            <dd className="font-medium text-slate-900 tabular-nums">
              {formatDisplayDate(transaction.date)}
            </dd>
          </div>
          {transaction.note && (
            <div className="pt-2 border-t border-slate-100">
              <dt className="text-xs font-medium text-slate-500 mb-1">Ghi chú</dt>
              <dd className="text-sm text-slate-800 whitespace-pre-wrap">
                {transaction.note}
              </dd>
            </div>
          )}
          {transaction.receiptDataUrl && (
            <div className="pt-2 border-t border-slate-100">
              <dt className="text-xs font-medium text-slate-500 mb-2">
                Hóa đơn đính kèm
                {transaction.receiptName ? ` · ${transaction.receiptName}` : ''}
              </dt>
              <dd>
                <img
                  src={transaction.receiptDataUrl}
                  alt={`Hóa đơn của ${transaction.title}`}
                  className="w-full max-h-56 object-contain rounded-lg border border-slate-200 bg-slate-50"
                />
              </dd>
            </div>
          )}
        </dl>

        <div className="mt-6 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onEdit(transaction);
            }}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Pencil aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Sửa</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onRequestDelete(transaction);
            }}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer"
          >
            <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Xóa</span>
          </button>
        </div>
      </div>
    </div>
  );
}
