import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { buildAccountBalanceSnapshot } from "../src/utils/accountingReportMath.js";
import {
  excludePairedSavingsWithdrawalJournalLines,
  findPairedSavingsWithdrawalJournalLines,
  getBankAccountIds,
} from "../src/utils/pairedSavingsWithdrawalJournalLines.js";

function query(rows) {
  return {
    select() { return this; },
    lean() { return Promise.resolve(rows); },
  };
}

test("COA account selection identifies bank accounts from the Assets cash submenu", () => {
  const ids = getBankAccountIds(
    [
      { _id: "bank-id", accountName: "Bank Koperasi SAMIT *596", submenuId: "cash-submenu" },
      { _id: "cash-id", accountName: "Kas Kecil", submenuId: "cash-submenu" },
      { _id: "receivable-id", accountName: "Piutang Anggota", submenuId: "receivable-submenu" },
    ],
    [
      { _id: "cash-submenu", submenuName: "Cash and Bank", masterId: "assets-master" },
      { _id: "receivable-submenu", submenuName: "Accounts Receivable", masterId: "assets-master" },
    ],
    [{ _id: "assets-master", masterName: "Assets" }],
  );

  assert.deepEqual([...ids], ["bank-id"]);
});

test("a uniquely matched savings-withdrawal journal line is omitted from COA cash balances", async () => {
  const accountId = new mongoose.Types.ObjectId();
  const withdrawalId = new mongoose.Types.ObjectId();
  const journalId = new mongoose.Types.ObjectId();
  const journalLineId = new mongoose.Types.ObjectId();
  const transactionId = new mongoose.Types.ObjectId();
  const transactionDate = new Date("2026-07-14T00:00:00.000Z");
  const journalEntries = [{
    _id: journalId,
    savingsWithdrawalId: withdrawalId,
    transactionDate,
    lines: [{ _id: journalLineId, accountId, debit: 0, credit: 18_800_000 }],
  }];
  const withdrawal = {
    _id: withdrawalId,
    memberId: new mongoose.Types.ObjectId(),
    memberUuidSnapshot: "MEMBER123",
    memberNameSnapshot: "Sample Member",
  };
  const transactions = [{
    _id: transactionId,
    accountId,
    savingsWithdrawalId: null,
    customerId: null,
    transactionDate,
    transactionType: "Withdrawal",
    amount: 18_800_000,
    description: "Pencairan MEMBER123",
    notes: "",
  }];
  const pairedLines = await findPairedSavingsWithdrawalJournalLines(
    journalEntries,
    new Set([String(accountId)]),
    {
      SavingsWithdrawal: { find: () => query([withdrawal]) },
      AccountingTransaction: { find: () => query(transactions) },
    },
  );

  assert.equal(pairedLines.size, 1);
  const filteredJournalEntries = excludePairedSavingsWithdrawalJournalLines(journalEntries, pairedLines);
  const balances = buildAccountBalanceSnapshot({
    accounts: [{
      _id: accountId,
      accountName: "Bank Koperasi SAMIT *596",
      accountCode: "1000.01",
      currency: "Rp",
      masterName: "Assets",
      submenuName: "Bank Accounts",
      submenuId: "cash-submenu",
    }],
    transactions: [{
      _id: transactionId,
      accountId,
      transactionType: "Withdrawal",
      amount: 18_800_000,
    }],
    journalEntries: filteredJournalEntries,
  });

  assert.equal(balances.byAccountId[String(accountId)].balance, -18_800_000);
});

test("ambiguous matching withdrawals remain in the ledger", async () => {
  const accountId = new mongoose.Types.ObjectId();
  const withdrawalId = new mongoose.Types.ObjectId();
  const journalId = new mongoose.Types.ObjectId();
  const lineId = new mongoose.Types.ObjectId();
  const date = new Date("2026-07-14T00:00:00.000Z");
  const journalEntries = [{
    _id: journalId,
    savingsWithdrawalId: withdrawalId,
    transactionDate: date,
    lines: [{ _id: lineId, accountId, debit: 0, credit: 18_800_000 }],
  }];
  const withdrawal = {
    _id: withdrawalId,
    memberId: new mongoose.Types.ObjectId(),
    memberUuidSnapshot: "MEMBER123",
    memberNameSnapshot: "Sample Member",
  };
  const transaction = {
    accountId,
    transactionDate: date,
    transactionType: "Withdrawal",
    amount: 18_800_000,
    description: "Pencairan MEMBER123",
    notes: "",
  };
  const pairedLines = await findPairedSavingsWithdrawalJournalLines(
    journalEntries,
    new Set([String(accountId)]),
    {
      SavingsWithdrawal: { find: () => query([withdrawal]) },
      AccountingTransaction: { find: () => query([{ _id: "first", ...transaction }, { _id: "second", ...transaction }]) },
    },
  );

  assert.equal(pairedLines.size, 0);
  assert.equal(excludePairedSavingsWithdrawalJournalLines(journalEntries, pairedLines).length, 1);
});
