import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import api from "../../../api/index.jsx";

const money = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});
const percentage = (value) => value === null || value === undefined
  ? "—"
  : `${Number(value).toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`;

function StatCard({ label, value, detail }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
      {detail ? <p className="mt-1 text-xs text-slate-500">{detail}</p> : null}
    </section>
  );
}

export default function SavingsWithdrawalAnalysis() {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentYear = new Date().getFullYear();
  const selectedYear = Number(searchParams.get("year")) || currentYear;
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await api.get(`/api/admin/reports/savings-withdrawals?year=${selectedYear}`);
        if (!response.data?.success) throw new Error(response.data?.message || "Gagal memuat laporan.");
        if (active) setReport(response.data.data);
      } catch (loadError) {
        if (active) setError(loadError.response?.data?.message || loadError.message || "Gagal memuat laporan penarikan.");
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [selectedYear]);

  const yearOptions = useMemo(
    () => Array.from({ length: Math.min(12, currentYear - 2015 + 1) }, (_, index) => currentYear - index),
    [currentYear],
  );
  const summary = report?.summary || {};
  const monthRows = report?.months || [];

  return (
    <main className="space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-4 rounded-3xl bg-slate-900 p-6 text-white shadow-lg">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-300">Laporan Simpanan</p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Analisis Penarikan Bulanan</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-300">
            Pantau jumlah pencairan, uang keluar dari bank, dan rasio penarikan terhadap saldo simpanan awal bulan.
          </p>
        </div>
        <label className="flex items-center gap-3 text-sm font-medium text-slate-200">
          Tahun
          <select
            value={selectedYear}
            onChange={(event) => setSearchParams(event.target.value === String(currentYear) ? {} : { year: event.target.value })}
            className="rounded-xl border border-white/20 bg-white px-4 py-2.5 font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-sky-300"
          >
            {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </label>
      </header>

      <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm leading-6 text-sky-950">
        Rasio bulanan = <strong>penarikan bruto ÷ saldo simpanan awal bulan</strong>. Saldo awal/akhir di laporan ini adalah kewajiban simpanan anggota, bukan saldo uang di rekening. “Keluar bank” mencakup transfer bersih ke anggota dan biaya bank. Rasio ini menjadi indikator pola pencairan; plafon dana bebas pakai tetap perlu memperhitungkan saldo bank yang sudah direkonsiliasi, kewajiban lain, dan cadangan kas.
      </div>

      {error ? <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</div> : null}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Memuat laporan penarikan…</div>
      ) : null}

      {!loading && !error ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Penarikan bruto" value={money.format(summary.totalGrossWithdrawals || 0)} detail={`${summary.withdrawalCount || 0} transaksi · ${summary.memberCount || 0} anggota`} />
            <StatCard label="Uang keluar dari bank" value={money.format(summary.totalBankCashOut || 0)} detail={`Diterima anggota ${money.format(summary.totalNetTransfers || 0)}`} />
            <StatCard label="Rata-rata rasio bulanan" value={percentage(summary.averageMonthlyWithdrawalRate)} detail="Rata-rata rasio tiap bulan terhadap saldo awal bulan" />
            <StatCard label="Rasio tertinggi" value={percentage(summary.highestRateMonth?.rate)} detail={summary.highestRateMonth?.label || "Belum ada saldo awal untuk dihitung"} />
          </div>

          {summary.fallbackTransferDateCount > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              {summary.fallbackTransferDateCount} pencairan lama tidak memiliki tanggal transfer, sehingga sementara dikelompokkan memakai tanggal pencatatan pembayaran.
            </div>
          ) : null}

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="font-bold text-slate-900">Rincian per bulan · {selectedYear}</h2>
                <p className="mt-1 text-xs text-slate-500">Tanggal pencairan mengikuti tanggal transfer aktual; untuk transaksi lama tanpa tanggal transfer digunakan tanggal pembayaran.</p>
              </div>
              <Link to="/expense/report" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Buka detail Expense
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[1060px] w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Bulan</th>
                    <th className="px-4 py-3 text-right">Saldo simpanan awal</th>
                    <th className="px-4 py-3 text-right">Setoran</th>
                    <th className="px-4 py-3 text-right">Penarikan bruto</th>
                    <th className="px-4 py-3 text-right">Keluar bank</th>
                    <th className="px-4 py-3 text-right">Transaksi / anggota</th>
                    <th className="px-4 py-3 text-right">Rasio penarikan</th>
                    <th className="px-4 py-3 text-right">Saldo simpanan akhir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthRows.map((row) => (
                    <tr key={`${row.year}-${row.month}`} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 font-semibold capitalize text-slate-800">{row.label}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{money.format(row.openingSavingsBalance)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-emerald-700">{money.format(row.deposits)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums font-semibold text-rose-700">{money.format(row.grossWithdrawals)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{money.format(row.bankCashOut)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-slate-700">{row.withdrawalCount} / {row.memberCount}</td>
                      <td className="min-w-36 px-4 py-3 text-right tabular-nums">
                        <span className="font-semibold text-slate-800">{percentage(row.withdrawalRate)}</span>
                        {row.withdrawalRate !== null ? (
                          <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-slate-100">
                            <span className="block h-full rounded-full bg-sky-500" style={{ width: `${Math.min(100, Math.max(0, row.withdrawalRate))}%` }} />
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums font-semibold text-slate-900">{money.format(row.closingSavingsBalance)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 font-semibold text-slate-900">
                  <tr>
                    <td className="px-4 py-3">Total / saldo akhir</td>
                    <td className="px-4 py-3 text-right tabular-nums">{money.format(summary.openingSavingsBalance || 0)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{money.format(summary.totalDeposits || 0)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-rose-700">{money.format(summary.totalGrossWithdrawals || 0)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{money.format(summary.totalBankCashOut || 0)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{summary.withdrawalCount || 0} / {summary.memberCount || 0}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{percentage(summary.averageMonthlyWithdrawalRate)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{money.format(summary.closingSavingsBalance || 0)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </main>
  );
}
