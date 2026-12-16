import { useState, type FormEvent } from 'react';
import { AlertCircle, Check, Landmark, Pencil, Trash2 } from 'lucide-react';
import type { BankAccount } from '../types/expense';
import {
  VIETNAM_BANKS,
  normalizeAccountHolderName,
  validateBankAccountInput,
} from '../utils/ledger';

interface BankAccountCardProps {
  bankAccount: BankAccount | null;
  onSave: (payload: {
    bankCode: string;
    bankName: string;
    accountNumber: string;
    accountHolder: string;
  }) => Promise<boolean>;
  onDelete: () => Promise<boolean>;
}

export function BankAccountCard({
  bankAccount,
  onSave,
  onDelete,
}: BankAccountCardProps) {
  const [editing, setEditing] = useState(!bankAccount);
  const [bankCode, setBankCode] = useState(bankAccount?.bankCode || VIETNAM_BANKS[0].code);
  const [accountNumber, setAccountNumber] = useState(bankAccount?.accountNumber || '');
  const [accountHolder, setAccountHolder] = useState(bankAccount?.accountHolder || '');
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isShowingForm = editing || !bankAccount;

  function handleStartEdit() {
    setBankCode(bankAccount?.bankCode || VIETNAM_BANKS[0].code);
    setAccountNumber(bankAccount?.accountNumber || '');
    setAccountHolder(bankAccount?.accountHolder || '');
    setError(null);
    setSavedMsg(null);
    setEditing(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);

    const bank = VIETNAM_BANKS.find((b) => b.code === bankCode) ?? VIETNAM_BANKS[0];
    const check = validateBankAccountInput({
      bankName: bank.name,
      accountNumber,
      accountHolder,
    });
    if (!check.valid) {
      setError(check.error || 'Thông tin tài khoản ngân hàng không hợp lệ.');
      return;
    }

    setBusy(true);
    try {
      const ok = await onSave({
        bankCode: bank.code,
        bankName: bank.name,
        accountNumber: check.cleanNumber,
        accountHolder: check.cleanHolder,
      });
      if (ok) {
        setAccountNumber(check.cleanNumber);
        setAccountHolder(check.cleanHolder);
        setEditing(false);
        setSavedMsg('Đã lưu tài khoản ngân hàng mặc định.');
        window.setTimeout(() => setSavedMsg(null), 3000);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setBusy(true);
    setError(null);
    try {
      const ok = await onDelete();
      if (ok) {
        setBankCode(VIETNAM_BANKS[0].code);
        setAccountNumber('');
        setAccountHolder('');
        setEditing(true);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      data-testid="bank-account-settings-card"
      className="bg-white border border-slate-200/90 rounded-2xl p-6 space-y-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#007766]/10 text-[#007766] flex items-center justify-center shrink-0">
            <Landmark aria-hidden="true" className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">
              Tài khoản ngân hàng nhận tiền
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Lưu mặc định 1 tài khoản chính để rút quỹ tiết kiệm nhanh mà không cần nhập lại.
            </p>
          </div>
        </div>
        {bankAccount && !isShowingForm && (
          <button
            type="button"
            onClick={handleStartEdit}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Pencil aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Thay đổi</span>
          </button>
        )}
      </div>

      {savedMsg && (
        <div
          role="status"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/80 rounded-lg px-3 py-2"
        >
          <Check aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      {!isShowingForm && bankAccount ? (
        <div className="rounded-xl border border-teal-200/80 bg-teal-50/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">
                {bankAccount.bankName}
              </span>
              <span className="text-[11px] font-medium text-[#007766] bg-white border border-teal-200/80 px-2 py-0.5 rounded-full">
                Mặc định
              </span>
            </div>
            <p className="text-sm font-mono font-semibold text-slate-800 tracking-wide tabular-nums">
              STK: {bankAccount.accountNumber}
            </p>
            <p className="text-xs font-medium text-slate-600 uppercase tracking-wide">
              Chủ TK: {bankAccount.accountHolder}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRemove}
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 min-h-[34px] px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg cursor-pointer self-start sm:self-center disabled:opacity-60"
          >
            <Trash2 aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Gỡ liên kết</span>
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="settings-bank-code"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Ngân hàng
              </label>
              <select
                id="settings-bank-code"
                value={bankCode}
                onChange={(e) => setBankCode(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg"
              >
                {VIETNAM_BANKS.map((bank) => (
                  <option key={bank.code} value={bank.code}>
                    {bank.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="settings-bank-number"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Số tài khoản
              </label>
              <input
                id="settings-bank-number"
                type="text"
                inputMode="numeric"
                placeholder="Ví dụ: 0987654321"
                value={accountNumber}
                onChange={(e) =>
                  setAccountNumber(e.target.value.replace(/[^\d\s]/g, '').slice(0, 24))
                }
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums text-slate-900 bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="settings-bank-holder"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Tên chủ tài khoản (tự động viết hoa không dấu)
            </label>
            <input
              id="settings-bank-holder"
              type="text"
              placeholder="Ví dụ: NGUYEN VAN AN"
              value={accountHolder}
              onChange={(e) =>
                setAccountHolder(normalizeAccountHolderName(e.target.value).slice(0, 80))
              }
              className="w-full min-h-[40px] px-3 py-2 text-sm uppercase font-medium tracking-wide text-slate-900 bg-white border border-slate-300 rounded-lg"
            />
          </div>

          {error && (
            <p role="alert" className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
              <AlertCircle aria-hidden="true" className="w-3.5 h-3.5 shrink-0" />
              <span>{error}</span>
            </p>
          )}

          <div className="flex items-center gap-2.5 pt-0.5">
            <button
              type="submit"
              disabled={busy}
              className="min-h-[38px] px-4 py-2 text-sm font-semibold text-white bg-[#007766] hover:bg-[#006354] disabled:opacity-60 rounded-lg cursor-pointer transition-colors"
            >
              {busy ? 'Đang lưu...' : 'Lưu tài khoản mặc định'}
            </button>
            {bankAccount && (
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setError(null);
                }}
                className="min-h-[38px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
