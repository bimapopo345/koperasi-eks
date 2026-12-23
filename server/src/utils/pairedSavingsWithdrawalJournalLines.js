import mongoose from "mongoose";
import { AccountingTransaction } from "../models/accountingTransaction.model.js";
import { SavingsWithdrawal } from "../models/savingsWithdrawal.model.js";

const BANK_ACCOUNT_SUBMENUS = new Set(["Bank Accounts", "Cash and Bank"]);

export function isBankAccount(account) {
  const masterName = account?.submenuId?.masterId?.masterName || "Assets";
  const submenuName = account?.submenuId?.submenuName || "";
  if (masterName !== "Assets" || !BANK_ACCOUNT_SUBMENUS.has(submenuName)) return false;
  if (submenuName === "Bank Accounts") return true;

  // The legacy COA combines cash and bank in one submenu. Exclude cash-ledger
  // accounts there while keeping named bank accounts eligible for a balance.
  return /\b(bank|bca|bni|bri|btn|cimb|bsi|mandiri|danamon|ocbc|jago|seabank)\b/i.test(
    String(account?.accountName || ""),
  );
}

export function getBankAccountIds(accounts = [], submenus = [], masters = []) {
  const masterNames = new Map(masters.map((master) => [String(master._id), master.masterName]));
  const submenuById = new Map(submenus.map((submenu) => [String(submenu._id), submenu]));

  return new Set(accounts.flatMap((account) => {
    const submenu = submenuById.get(String(account.submenuId || ""));
    const masterName = masterNames.get(String(submenu?.masterId || "")) || "Assets";
    return isBankAccount({
      ...account,
      submenuId: { submenuName: submenu?.submenuName, masterId: { masterName } },
    }) ? [String(account._id || account.id)] : [];
  }));
}

export function excludePairedSavingsWithdrawalJournalLines(journalEntries = [], pairedLines = new Map()) {
  if (!pairedLines.size) return journalEntries;
  return journalEntries.map((entry) => ({
    ...entry,
    lines: (entry.lines || []).filter((line) => !pairedLines.has(`${entry._id}:${line._id}`)),
  }));
}

// A matched withdrawal and its journal describe the same posting. Keep the
// complete balanced journal and omit the duplicate transaction, including its
// category side. Removing only the bank line can count the other side twice.
export function useBalancedSavingsWithdrawalJournals(context, pairedLines = new Map()) {
  if (!pairedLines.size) return context;

  const balancedEntryIds = new Set((context.journalEntries || []).filter((entry) => {
    const lines = entry.lines || [];
    if (lines.length < 2) return false;
    const debit = lines.reduce((sum, line) => sum + Math.round(Number(line.debit || 0) * 100), 0);
    const credit = lines.reduce((sum, line) => sum + Math.round(Number(line.credit || 0) * 100), 0);
    return debit > 0 && debit === credit;
  }).map((entry) => String(entry._id)));

  const duplicateTransactionIds = new Set([...pairedLines.values()]
    .filter((pair) => balancedEntryIds.has(String(pair.entryId)))
    .map((pair) => String(pair.transactionId)));

  return {
    ...context,
    transactions: (context.transactions || []).filter((transaction) => !duplicateTransactionIds.has(String(transaction._id))),
  };
}

function normalizeMatchText(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function sameUtcDay(left, right) {
  const leftDate = new Date(left);
  const rightDate = new Date(right);
  return Number.isFinite(leftDate.getTime())
    && Number.isFinite(rightDate.getTime())
    && leftDate.getUTCFullYear() === rightDate.getUTCFullYear()
    && leftDate.getUTCMonth() === rightDate.getUTCMonth()
    && leftDate.getUTCDate() === rightDate.getUTCDate();
}

function amountInCents(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.round(Math.abs(amount) * 100) : 0;
}

/**
 * Identify only journal bank lines that have a matching bank transaction for
 * the same legacy savings withdrawal. Withdrawal journals without a matching
 * transaction remain part of the ledger.
 */
export async function findPairedSavingsWithdrawalJournalLines(
  journalEntries = [],
  bankAccountIds = new Set(),
  models = {},
) {
  const WithdrawalModel = models.SavingsWithdrawal || SavingsWithdrawal;
  const TransactionModel = models.AccountingTransaction || AccountingTransaction;
  const linkedEntries = journalEntries.filter((entry) => entry.savingsWithdrawalId);
  if (!linkedEntries.length || !bankAccountIds.size) return new Map();

  const withdrawals = await WithdrawalModel.find({
    _id: { $in: linkedEntries.map((entry) => entry.savingsWithdrawalId) },
  })
    .select("_id memberId memberUuidSnapshot memberNameSnapshot")
    .lean();
  const withdrawalById = new Map(withdrawals.map((withdrawal) => [String(withdrawal._id), withdrawal]));
  const descriptors = [];

  for (const entry of linkedEntries) {
    const withdrawal = withdrawalById.get(String(entry.savingsWithdrawalId));
    if (!withdrawal) continue;

    for (const line of entry.lines || []) {
      const accountId = String(line.accountId || "");
      const signedAmount = (Number(line.debit) || 0) - (Number(line.credit) || 0);
      if (!bankAccountIds.has(accountId) || signedAmount >= 0) continue;

      const timestamp = new Date(entry.transactionDate).getTime();
      if (!Number.isFinite(timestamp)) continue;
      const date = new Date(timestamp);
      const dayStart = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
      const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
      const cents = amountInCents(signedAmount);
      descriptors.push({ entry, line, accountId, withdrawal, cents, dayStart, dayEnd });
    }
  }

  if (!descriptors.length) return new Map();

  const dateAndAmountClauses = descriptors.map((descriptor) => ({
    accountId: new mongoose.Types.ObjectId(descriptor.accountId),
    transactionDate: { $gte: descriptor.dayStart, $lt: descriptor.dayEnd },
    amount: {
      $gte: Math.max(0, descriptor.cents - 1) / 100,
      $lte: (descriptor.cents + 1) / 100,
    },
  }));
  const transactions = await TransactionModel.find({
    accountId: { $in: [...new Set(descriptors.map((row) => row.accountId))].map((id) => new mongoose.Types.ObjectId(id)) },
    transactionType: "Withdrawal",
    $or: [
      { savingsWithdrawalId: { $in: linkedEntries.map((entry) => entry.savingsWithdrawalId) } },
      ...dateAndAmountClauses,
    ],
  })
    .select("_id accountId savingsWithdrawalId customerId transactionDate transactionType amount description notes")
    .lean();

  const matchedTransactionIds = new Set();
  const pairedLines = new Map();
  for (const descriptor of descriptors) {
    const candidates = transactions.filter((transaction) => (
      String(transaction.accountId) === descriptor.accountId
      && transaction.transactionType === "Withdrawal"
      && sameUtcDay(transaction.transactionDate, descriptor.entry.transactionDate)
      && amountInCents(transaction.amount) === descriptor.cents
    ));
    const explicitMatches = candidates.filter((transaction) => (
      String(transaction.savingsWithdrawalId || "") === String(descriptor.withdrawal._id)
    ));
    const memberId = String(descriptor.withdrawal.memberId || "");
    const identityMatches = candidates.filter((transaction) => {
      if (String(transaction.customerId || "") === memberId && memberId) return true;
      const transactionText = normalizeMatchText(`${transaction.description || ""} ${transaction.notes || ""}`);
      const uuid = normalizeMatchText(descriptor.withdrawal.memberUuidSnapshot);
      const name = normalizeMatchText(descriptor.withdrawal.memberNameSnapshot);
      return (uuid.length >= 5 && transactionText.includes(uuid))
        || (name.length >= 5 && transactionText.includes(name));
    });
    const matches = explicitMatches.length ? explicitMatches : identityMatches;
    if (matches.length !== 1 || matchedTransactionIds.has(String(matches[0]._id))) continue;

    matchedTransactionIds.add(String(matches[0]._id));
    pairedLines.set(`${descriptor.entry._id}:${descriptor.line._id}`, {
      entryId: String(descriptor.entry._id),
      accountId: descriptor.accountId,
      transactionId: String(matches[0]._id),
    });
  }

  return pairedLines;
}
