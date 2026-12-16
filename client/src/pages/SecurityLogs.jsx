/* eslint-disable react/prop-types */
import { useCallback, useEffect, useState } from "react";
import api from "../api/index.jsx";

const PAGE_SIZE = 25;

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

function labelForReason(reason) {
  const labels = {
    invalid_credentials: "Username atau password salah",
    inactive_account: "Akun tidak aktif",
    missing_credentials: "Username/password kosong",
    location_required: "Login diblokir: GPS tidak diizinkan/tersedia",
    device_fingerprint_required: "Login diblokir: sidik perangkat tidak tersedia",
  };
  return labels[reason] || reason || "—";
}

function locationLabel(log) {
  const gpsPresent = Number.isFinite(log.gpsLatitude) && Number.isFinite(log.gpsLongitude);
  const ipLocation = [log.ipCity, log.ipRegion, log.ipCountry].filter(Boolean).join(", ");
  if (gpsPresent) return ["GPS perangkat", ipLocation].filter(Boolean).join(" · ");
  return ipLocation || (log.ipAddress ? "Lokasi IP belum tersedia" : "Lokasi belum tersedia");
}

const SecurityLogs = () => {
  const [draftFilters, setDraftFilters] = useState({ search: "", status: "all", from: "", to: "" });
  const [filters, setFilters] = useState({ search: "", status: "all", from: "", to: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ logs: [], total: 0, totalPages: 0, summary: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedLog, setSelectedLog] = useState(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api.get("/api/admin/security-logs", {
        params: { ...filters, page, limit: PAGE_SIZE },
      });
      setData(response.data?.data || { logs: [], total: 0, totalPages: 0, summary: {} });
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Log keamanan gagal dimuat.");
      setData({ logs: [], total: 0, totalPages: 0, summary: {} });
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const applyFilters = (event) => {
    event.preventDefault();
    setPage(1);
    setFilters({ ...draftFilters, search: draftFilters.search.trim() });
  };

  const resetFilters = () => {
    const reset = { search: "", status: "all", from: "", to: "" };
    setDraftFilters(reset);
    setFilters(reset);
    setPage(1);
  };

  const logs = data.logs || [];
  const summary = data.summary || {};

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-600">Pemantauan akses</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">Log Keamanan</h1>
          <p className="mt-1 text-sm text-slate-500">Riwayat login admin, percobaan gagal, IP, lokasi, dan perangkat.</p>
        </div>
        <button
          type="button"
          onClick={fetchLogs}
          disabled={loading}
          className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-50"
        >
          {loading ? "Memuat…" : "Muat ulang"}
        </button>
      </header>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Ringkasan 24 jam">
        <SummaryCard title="Aktivitas 24 jam" value={summary.totalEvents ?? 0} tone="slate" />
        <SummaryCard title="Login berhasil" value={summary.successfulLogins ?? 0} tone="green" />
        <SummaryCard title="Login gagal" value={summary.failedLogins ?? 0} tone="red" />
        <SummaryCard title="IP berbeda" value={summary.uniqueIpCount ?? 0} tone="blue" />
        <SummaryCard title="IP dengan ≥5 login gagal" value={summary.repeatedFailureIps ?? 0} tone="red" />
      </section>

      <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
        <span className="mt-0.5 font-bold" aria-hidden="true">i</span>
        <p>
          Izin GPS diperlukan saat login. Lokasi GPS dicatat bersama perkiraan lokasi dari IP; lokasi IP bisa meleset jika memakai VPN, proxy, atau jaringan operator seluler.
        </p>
      </div>

      <form onSubmit={applyFilters} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1.5fr)_minmax(150px,.8fr)_minmax(145px,.7fr)_minmax(145px,.7fr)_auto_auto] xl:items-end">
          <label className="block text-xs font-semibold text-slate-600">
            Cari akun, IP, sidik perangkat, atau lokasi
            <input
              type="search"
              value={draftFilters.search}
              onChange={(event) => setDraftFilters((current) => ({ ...current, search: event.target.value }))}
              placeholder="Contoh: nama, username, 103.12…"
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-normal text-slate-900 outline-none transition focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Hasil login
            <select
              value={draftFilters.status}
              onChange={(event) => setDraftFilters((current) => ({ ...current, status: event.target.value }))}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal text-slate-900 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
            >
              <option value="all">Semua hasil</option>
              <option value="success">Berhasil</option>
              <option value="failed">Gagal</option>
            </select>
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Dari tanggal
            <input
              type="date"
              value={draftFilters.from}
              onChange={(event) => setDraftFilters((current) => ({ ...current, from: event.target.value }))}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-normal text-slate-900 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Sampai tanggal
            <input
              type="date"
              value={draftFilters.to}
              onChange={(event) => setDraftFilters((current) => ({ ...current, to: event.target.value }))}
              className="mt-1.5 h-10 w-full rounded-lg border border-slate-300 px-3 text-sm font-normal text-slate-900 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
            />
          </label>
          <button type="submit" className="h-10 rounded-lg bg-primary-900 px-4 text-sm font-semibold text-white transition hover:bg-primary-800">
            Terapkan
          </button>
          <button type="button" onClick={resetFilters} className="h-10 rounded-lg border border-slate-200 px-4 text-sm font-semibold text-slate-600 transition hover:bg-slate-50">
            Reset
          </button>
        </div>
      </form>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-4 sm:px-5">
          <div>
            <h2 className="font-bold text-slate-900">Riwayat login</h2>
            <p className="mt-0.5 text-xs text-slate-500">{loading ? "Memuat data…" : `Menampilkan ${logs.length} dari ${data.total || 0} aktivitas`}</p>
          </div>
          <p className="text-xs text-slate-500">Zona waktu: WIB</p>
        </div>

        {error && <div role="alert" className="m-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3 font-bold">Waktu (WIB)</th>
                <th className="px-4 py-3 font-bold">Hasil</th>
                <th className="px-4 py-3 font-bold">Akun</th>
                <th className="px-4 py-3 font-bold">IP & lokasi</th>
                <th className="px-4 py-3 font-bold">Perangkat</th>
                <th className="px-4 py-3 font-bold">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading && logs.map((log) => (
                <tr key={log._id} className="align-top hover:bg-slate-50/80">
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">{formatDate(log.createdAt)}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${log.eventType === "login_success" ? "bg-emerald-50 text-emerald-700" : log.eventType === "logout" ? "bg-slate-100 text-slate-700" : "bg-rose-50 text-rose-700"}`}>
                      {log.eventType === "login_success" ? "Berhasil" : log.eventType === "logout" ? "Keluar" : "Gagal"}
                    </span>
                    {log.failureReason && <p className="mt-1.5 max-w-[175px] text-xs text-rose-700">{labelForReason(log.failureReason)}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-800">{log.displayName || log.username || "Akun tidak dikenal"}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{log.username || "—"}{log.role ? ` · ${log.role}` : ""}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-mono text-xs font-semibold text-slate-800">{log.ipAddress || "IP tidak tersedia"}</p>
                    <p className="mt-1 max-w-[280px] text-xs text-slate-500">{locationLabel(log)}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-700">{log.deviceType || "Perangkat tidak diketahui"}</p>
                    <p className="mt-1 max-w-[240px] text-xs text-slate-500">{[log.browser, log.operatingSystem].filter(Boolean).join(" · ") || "Browser/OS tidak terdeteksi"}</p>
                  </td>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => setSelectedLog(log)} className="rounded-md px-2.5 py-1.5 text-xs font-semibold text-primary-700 hover:bg-primary-50">
                      Lihat detail
                    </button>
                  </td>
                </tr>
              ))}
              {loading && (
                <tr><td colSpan="6" className="px-4 py-14 text-center text-sm text-slate-500">Memuat log keamanan…</td></tr>
              )}
              {!loading && !error && logs.length === 0 && (
                <tr><td colSpan="6" className="px-4 py-14 text-center text-sm text-slate-500">Belum ada aktivitas login untuk filter ini.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 sm:px-5">
          <p className="text-xs text-slate-500">Halaman {page} dari {Math.max(data.totalPages || 0, 1)}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={loading || page <= 1} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40">Sebelumnya</button>
            <button type="button" onClick={() => setPage((current) => current + 1)} disabled={loading || page >= (data.totalPages || 0)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:cursor-not-allowed disabled:opacity-40">Berikutnya</button>
          </div>
        </div>
      </section>

      {selectedLog && <LogDetail log={selectedLog} onClose={() => setSelectedLog(null)} />}
    </div>
  );
};

const SummaryCard = ({ title, value, tone }) => {
  const colors = {
    slate: "border-slate-200 bg-white text-slate-900",
    green: "border-emerald-100 bg-emerald-50/70 text-emerald-800",
    red: "border-rose-100 bg-rose-50/70 text-rose-800",
    blue: "border-blue-100 bg-blue-50/70 text-blue-800",
  };
  return (
    <div className={`rounded-xl border p-4 shadow-sm ${colors[tone]}`}>
      <p className="text-xs font-semibold opacity-75">{title}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight">{value}</p>
    </div>
  );
};

const LogDetail = ({ log, onClose }) => {
  const gpsPresent = Number.isFinite(log.gpsLatitude) && Number.isFinite(log.gpsLongitude);
  const mapUrl = gpsPresent
    ? `https://www.google.com/maps?q=${encodeURIComponent(`${log.gpsLatitude},${log.gpsLongitude}`)}`
    : null;
  const ipMapUrl = Number.isFinite(log.ipLatitude) && Number.isFinite(log.ipLongitude)
    ? `https://www.google.com/maps?q=${encodeURIComponent(`${log.ipLatitude},${log.ipLongitude}`)}`
    : null;
  const details = [
    ["Waktu (WIB)", formatDate(log.createdAt)],
    ["Status", log.eventType === "login_success" ? "Login berhasil" : log.eventType === "logout" ? "Logout" : "Login gagal"],
    ["Nama akun", log.displayName || "—"],
    ["Username", log.username || "—"],
    ["Role", log.role || "—"],
    ["Alasan gagal", labelForReason(log.failureReason)],
    ["IP publik", log.ipAddress || "—"],
    ["Lokasi IP", [log.ipCity, log.ipRegion, log.ipCountry].filter(Boolean).join(", ") || "Belum tersedia"],
    ["Penyedia jaringan", log.ipOrganization || "—"],
    ["Zona waktu IP", log.ipTimezone || "—"],
    ["Lokasi GPS", gpsPresent ? `${log.gpsLatitude}, ${log.gpsLongitude} (akurasi ±${Math.round(log.gpsAccuracy || 0)} m)` : log.locationStatus === "denied" ? "Ditolak oleh pengguna" : "Tidak tersedia"],
    ["Perangkat", [log.deviceType, log.browser, log.operatingSystem].filter(Boolean).join(" · ") || "—"],
    ["Resolusi layar", log.screenResolution || "—"],
    ["Bahasa / zona waktu perangkat", [log.browserLanguage, log.deviceTimezone].filter(Boolean).join(" · ") || "—"],
    ["Sidik perangkat", log.deviceFingerprint || "Tidak tersedia"],
    ["Endpoint", `${log.requestMethod || ""} ${log.requestPath || ""}`.trim() || "—"],
    ["User-Agent", log.userAgent || "—"],
  ];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-3 sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="security-log-detail-title" className="max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 id="security-log-detail-title" className="font-bold text-slate-900">Detail login</h2>
            <p className="mt-0.5 text-xs text-slate-500">Informasi perangkat dan lokasi untuk investigasi akses.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup detail" className="rounded-lg px-3 py-1.5 text-xl leading-none text-slate-500 hover:bg-slate-100">×</button>
        </header>
        <div className="max-h-[calc(90vh-72px)] overflow-y-auto p-5">
          <dl className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
            {details.map(([label, value]) => (
              <div key={label} className={label === "User-Agent" || label === "Sidik perangkat" ? "sm:col-span-2" : ""}>
                <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</dt>
                <dd className="mt-1 break-words text-sm text-slate-800">{value}</dd>
              </div>
            ))}
          </dl>
          {mapUrl && (
            <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-5 mr-2 inline-flex rounded-lg bg-primary-900 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-800">
              Lihat titik GPS di peta
            </a>
          )}
          {ipMapUrl && (
            <a href={ipMapUrl} target="_blank" rel="noreferrer" className="mt-5 inline-flex rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Lihat perkiraan lokasi IP
            </a>
          )}
          <p className="mt-5 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
            Koordinat GPS berasal dari browser setelah izin lokasi diberikan. Data lokasi IP hanya perkiraan dan dapat berbeda dari lokasi sebenarnya.
          </p>
        </div>
      </section>
    </div>
  );
};

export default SecurityLogs;
