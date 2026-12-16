/* eslint-disable react/prop-types */
import { useEffect, useMemo, useRef } from "react";
import Chart from "chart.js/auto";

const currency = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const compactCurrency = new Intl.NumberFormat("id-ID", {
  notation: "compact",
  maximumFractionDigits: 1,
});

const formatIDR = (value) => currency.format(Number(value) || 0);

const SavingsChart = ({ data = [], summary = {} }) => {
  const chartRef = useRef(null);
  const chartInstance = useRef(null);
  const totals = useMemo(() => {
    const deposits = Number(summary.totalDeposits)
      || data.reduce((total, item) => total + (Number(item.deposits) || 0), 0);
    const withdrawals = Number(summary.totalGrossWithdrawals)
      || data.reduce((total, item) => total + (Number(item.withdrawals) || 0), 0);

    return { deposits, withdrawals, net: deposits - withdrawals };
  }, [data, summary]);

  useEffect(() => {
    if (!chartRef.current || !data.length) return undefined;

    chartInstance.current?.destroy();
    const context = chartRef.current.getContext("2d");
    const depositGradient = context.createLinearGradient(0, 0, 0, 340);
    depositGradient.addColorStop(0, "rgba(16, 185, 129, 0.92)");
    depositGradient.addColorStop(1, "rgba(16, 185, 129, 0.24)");
    const withdrawalGradient = context.createLinearGradient(0, 0, 0, 340);
    withdrawalGradient.addColorStop(0, "rgba(244, 63, 94, 0.88)");
    withdrawalGradient.addColorStop(1, "rgba(244, 63, 94, 0.20)");

    chartInstance.current = new Chart(context, {
      type: "bar",
      data: {
        labels: data.map((item) => item.label || item.month),
        datasets: [
          {
            type: "bar",
            label: "Setoran",
            data: data.map((item) => Number(item.deposits) || 0),
            backgroundColor: depositGradient,
            borderColor: "#059669",
            borderWidth: 1,
            borderRadius: 8,
            borderSkipped: false,
            maxBarThickness: 34,
            order: 2,
            yAxisID: "rupiah",
          },
          {
            type: "bar",
            label: "Penarikan bruto",
            data: data.map((item) => Number(item.withdrawals) || 0),
            backgroundColor: withdrawalGradient,
            borderColor: "#e11d48",
            borderWidth: 1,
            borderRadius: 8,
            borderSkipped: false,
            maxBarThickness: 34,
            order: 2,
            yAxisID: "rupiah",
          },
          {
            type: "line",
            label: "Penarikan / saldo awal",
            data: data.map((item) => item.withdrawalRate ?? null),
            yAxisID: "persen",
            borderColor: "#4f46e5",
            backgroundColor: "#4f46e5",
            pointBackgroundColor: "#fff",
            pointBorderColor: "#4f46e5",
            pointBorderWidth: 2,
            pointRadius: 4,
            pointHoverRadius: 6,
            borderWidth: 3,
            tension: 0.35,
            spanGaps: false,
            order: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        layout: { padding: { top: 8, right: 4, bottom: 2, left: 2 } },
        plugins: {
          legend: {
            position: "top",
            align: "start",
            labels: {
              usePointStyle: true,
              pointStyle: "circle",
              boxWidth: 8,
              boxHeight: 8,
              padding: 18,
              color: "#475569",
              font: { family: "Inter, sans-serif", size: 12, weight: "600" },
            },
          },
          tooltip: {
            backgroundColor: "#0f172a",
            titleColor: "#fff",
            bodyColor: "#e2e8f0",
            padding: 12,
            cornerRadius: 12,
            displayColors: true,
            callbacks: {
              title: (items) => data[items[0]?.dataIndex]?.label || items[0]?.label || "",
              label: (item) => item.dataset.yAxisID === "persen"
                ? ` ${item.dataset.label}: ${item.parsed.y == null ? "—" : `${item.parsed.y.toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`}`
                : ` ${item.dataset.label}: ${formatIDR(item.parsed.y)}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            border: { display: false },
            ticks: {
              color: "#64748b",
              maxRotation: 0,
              autoSkip: false,
              font: { family: "Inter, sans-serif", size: 11, weight: "500" },
            },
          },
          rupiah: {
            type: "linear",
            position: "left",
            beginAtZero: true,
            grid: { color: "rgba(148, 163, 184, 0.14)", drawTicks: false },
            border: { display: false },
            ticks: {
              color: "#64748b",
              padding: 10,
              maxTicksLimit: 6,
              callback: (value) => `Rp ${compactCurrency.format(value)}`,
              font: { family: "Inter, sans-serif", size: 10 },
            },
          },
          persen: {
            type: "linear",
            position: "right",
            beginAtZero: true,
            suggestedMax: Math.max(10, ...data.map((item) => Number(item.withdrawalRate) || 0)),
            grid: { drawOnChartArea: false, drawTicks: false },
            border: { display: false },
            ticks: {
              color: "#4f46e5",
              padding: 10,
              maxTicksLimit: 6,
              callback: (value) => `${value}%`,
              font: { family: "Inter, sans-serif", size: 10, weight: "600" },
            },
          },
        },
        animation: { duration: 650, easing: "easeOutQuart" },
      },
    });

    return () => {
      chartInstance.current?.destroy();
      chartInstance.current = null;
    };
  }, [data]);

  const averageRate = summary.averageMonthlyWithdrawalRate;
  const periodLabel = data.length
    ? `${data[0].label || data[0].month} – ${data[data.length - 1].label || data[data.length - 1].month}`
    : "Tahun berjalan";

  return (
    <div className="relative isolate overflow-hidden rounded-2xl border border-slate-200/90 bg-gradient-to-br from-white via-white to-slate-50 shadow-[0_18px_45px_-32px_rgba(15,23,42,0.42)]">
      <div className="pointer-events-none absolute -right-16 -top-24 -z-10 h-64 w-64 rounded-full bg-emerald-100/60 blur-3xl" />
      <div className="pointer-events-none absolute -left-20 bottom-0 -z-10 h-48 w-48 rounded-full bg-indigo-100/45 blur-3xl" />

      <div className="border-b border-slate-100 px-5 py-5 sm:px-7 sm:py-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-700">Arus kas simpanan</p>
            <h3 className="mt-1 text-lg font-bold tracking-tight text-slate-900 sm:text-xl">Setoran & penarikan bulanan</h3>
            <p className="mt-1 text-sm text-slate-500">{periodLabel} · berdasarkan tanggal pembayaran</p>
          </div>
          <span className="rounded-full border border-slate-200 bg-white/90 px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm">
            {data.length} bulan
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 px-5 py-4 sm:grid-cols-4 sm:px-7">
        <SummaryCard label="Total setoran" value={formatIDR(totals.deposits)} tone="emerald" />
        <SummaryCard label="Total penarikan" value={formatIDR(totals.withdrawals)} tone="rose" />
        <SummaryCard label="Perubahan bersih" value={formatIDR(totals.net)} tone={totals.net >= 0 ? "blue" : "rose"} />
        <SummaryCard
          label="Rata-rata rasio penarikan"
          value={averageRate == null ? "—" : `${Number(averageRate).toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`}
          tone="indigo"
        />
      </div>

      {data.length ? (
        <div className="px-3 pb-2 sm:px-6">
          <div className="relative h-[310px] rounded-xl border border-white/80 bg-white/70 px-2 pt-3 shadow-inner sm:h-[360px] sm:px-4">
            <canvas ref={chartRef} aria-label="Grafik bulanan setoran, penarikan, dan persentase penarikan simpanan" role="img" />
          </div>
        </div>
      ) : (
        <div className="mx-5 mb-3 rounded-xl border border-dashed border-slate-300 bg-white/70 py-12 text-center text-sm text-slate-500 sm:mx-7">
          Belum ada transaksi simpanan untuk periode ini.
        </div>
      )}

      <div className="flex flex-col gap-2 px-5 pb-5 pt-2 text-xs leading-relaxed text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-7 sm:pb-6">
        <p>Persentase = penarikan bruto ÷ saldo awal simpanan bulan tersebut. Saldo ini adalah saldo simpanan anggota, bukan saldo rekening bank.</p>
        <p className="shrink-0">Termasuk pencairan tabungan yang sudah dibayar.</p>
      </div>
    </div>
  );
};

const toneStyles = {
  emerald: "border-emerald-100 bg-emerald-50/70 text-emerald-800",
  rose: "border-rose-100 bg-rose-50/70 text-rose-800",
  blue: "border-blue-100 bg-blue-50/70 text-blue-800",
  indigo: "border-indigo-100 bg-indigo-50/70 text-indigo-800",
};

const SummaryCard = ({ label, value, tone }) => (
  <div className={`min-w-0 rounded-xl border px-3 py-3 shadow-[0_5px_12px_-10px_rgba(15,23,42,0.45)] sm:px-4 ${toneStyles[tone]}`}>
    <p className="truncate text-[10px] font-bold uppercase tracking-[0.11em] opacity-75 sm:text-[11px]">{label}</p>
    <p className="mt-1 truncate text-sm font-bold tracking-tight sm:text-base" title={value}>{value}</p>
  </div>
);

export default SavingsChart;
