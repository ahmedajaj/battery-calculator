import React, { useMemo, useState } from 'react';
import { Sun, Zap, Clock, Gauge, Trophy, Sigma, CalendarDays, ChevronDown, BarChart3 } from 'lucide-react';
import { useSolarHistory } from '../hooks/useSolarHistory';

interface Props {
  /** Solar output now (W) */
  solarPower: number | null;
  /** Solar generated today so far (kWh) */
  solarTodayKwh: number | null;
  /** Inverter data is stale — a live number would mislead */
  unreliable: boolean;
  currentTime: Date;
}

/** Below this, inverter readings are idle noise rather than real output */
const NOISE_W = 200;

const WEEKDAYS = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** "5 год 35 хв", "45 хв" */
const fmtDuration = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} год ${m} хв` : `${m} хв`;
};

/** Icon + label + value tile for the top of the card */
const Stat: React.FC<{ icon: React.ReactNode; tone: string; label: string; value: string; unit: string }> = ({ icon, tone, label, value, unit }) => (
  <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5 min-w-0">
    <span className={`grid place-items-center w-9 h-9 rounded-lg shrink-0 ${tone}`}>{icon}</span>
    <div className="min-w-0 leading-tight">
      <div className="text-xs text-slate-600">{label}</div>
      <div className="flex items-baseline gap-1 mt-0.5 whitespace-nowrap">
        <span className="text-lg font-bold text-slate-900 font-mono tracking-tight">{value}</span>
        {value !== '—' && <span className="text-xs text-slate-500">{unit}</span>}
      </div>
    </div>
  </div>
);

/** Titled figure for the history summary row */
const SummaryTile: React.FC<{ icon: React.ReactNode; title: string; value: string; unit: string }> = ({ icon, title, value, unit }) => (
  <div className="rounded-xl bg-slate-50 px-2.5 py-2 min-w-0">
    <div className="flex items-center gap-1 text-slate-500">
      {icon}
      <span className="text-[11px] leading-tight">{title}</span>
    </div>
    <div className="text-[15px] font-bold text-slate-900 font-mono mt-1">{value}</div>
    <div className="text-[11px] text-slate-500 leading-tight">{unit}</div>
  </div>
);

/** Live solar output, today's total, and a collapsible daily history (summary + per-day list) */
export const EnergyCard: React.FC<Props> = ({ solarPower, solarTodayKwh, unreliable, currentTime }) => {
  const [historyOpen, setHistoryOpen] = useState(false);
  const history = useSolarHistory(historyOpen);

  const solarKw = unreliable || solarPower == null ? null : solarPower >= NOISE_W ? solarPower / 1000 : 0;

  // Deye's daily totals usually lack today, so use today's running total from the 5-min data
  const rows = useMemo(() => {
    const today = ymd(currentTime);
    const days = history.days.map(d => (d.date === today && solarTodayKwh != null ? { ...d, kwh: solarTodayKwh } : d));
    if (!days.some(d => d.date === today) && solarTodayKwh != null) {
      days.push({ date: today, kwh: solarTodayKwh, generatingMinutes: null, avgKw: null });
    }
    // Skip the empty days before the panels were installed
    const first = days.findIndex(d => d.kwh > 0);
    return (first > 0 ? days.slice(first) : days).map(d => {
      const [y, m, day] = d.date.split('-').map(Number);
      return {
        ...d,
        label: `${day}.${String(m).padStart(2, '0')}`,
        weekday: WEEKDAYS[new Date(y, m - 1, day).getDay()],
        kwh: Math.round(d.kwh * 10) / 10,
        today: d.date === today,
      };
    });
  }, [history.days, solarTodayKwh, currentTime]);

  const summary = useMemo(() => {
    if (rows.length === 0) return null;
    const total = rows.reduce((s, r) => s + r.kwh, 0);
    const best = rows.reduce((b, r) => (r.kwh > b.kwh ? r : b), rows[0]);
    return { total, best, avg: total / rows.length };
  }, [rows]);
  const maxKwh = summary?.best.kwh || 1;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 mb-3 shadow-sm animate-fade-up">
      <div className="flex items-center gap-3 mb-3">
        <div className="card-icon"><Sun /></div>
        <h2 className="card-title">Сонячні панелі</h2>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <Stat
          icon={<Sun className="w-5 h-5" />}
          tone={solarKw ? 'bg-amber-100 text-amber-600' : 'bg-slate-200 text-slate-500'}
          label="Поточна генерація"
          value={solarKw != null ? solarKw.toFixed(1) : '—'}
          unit="кВт"
        />
        <Stat
          icon={<Zap className="w-5 h-5" />}
          tone="bg-emerald-100 text-emerald-700"
          label="Згенеровано за сьогодні"
          value={solarTodayKwh != null ? solarTodayKwh.toFixed(1) : '—'}
          unit="кВт·год"
        />
      </div>

      {/* Daily history, hidden by default and fetched on first open */}
      <button
        onClick={() => setHistoryOpen(o => !o)}
        aria-expanded={historyOpen}
        className="mt-3 w-full flex items-center gap-2 rounded-xl px-3 py-2.5 text-[13px] font-semibold text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-slate-50"
      >
        <BarChart3 className="w-4 h-4 text-slate-500" />
        <span className="flex-1 text-left">Історія генерації</span>
        <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${historyOpen ? 'rotate-180' : ''}`} />
      </button>

      {historyOpen && (
        <div className="mt-4">
          {history.error ? (
            <div className="h-40 grid place-items-center text-xs text-rose-700">Не вдалося завантажити історію</div>
          ) : rows.length <= 1 && history.loading ? (
            <div className="h-40 grid place-items-center text-xs text-slate-500">Завантаження…</div>
          ) : (
            <>
              {/* Period summary */}
              {summary && (
                <div className="grid grid-cols-3 gap-2 mb-4">
                  <SummaryTile icon={<Sigma className="w-4 h-4" />} title="Разом за період" value={String(Math.round(summary.total))} unit="кВт·год" />
                  <SummaryTile icon={<Trophy className="w-4 h-4" />} title="Найкращий день" value={summary.best.kwh.toFixed(1)} unit={`кВт·год · ${summary.best.label}`} />
                  <SummaryTile icon={<CalendarDays className="w-4 h-4" />} title="Середнє за день" value={summary.avg.toFixed(1)} unit="кВт·год" />
                </div>
              )}

              {/* Per-day list: date, kWh with a bar, then generating time and average power */}
              <ul className="divide-y divide-slate-100">
                {[...rows].reverse().map(r => (
                  <li key={r.date} className={`flex gap-3 py-3 px-2 ${r.today ? 'bg-amber-50/60 rounded-lg' : ''}`}>
                    <div className="w-16 shrink-0 leading-tight pt-0.5">
                      <div className="text-[13px] font-semibold text-slate-900">{r.today ? 'Сьогодні' : r.label}</div>
                      <div className="text-[11px] text-slate-500">{r.weekday}</div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline gap-1">
                        <span className="text-[15px] font-bold text-slate-900 font-mono">{r.kwh.toFixed(1)}</span>
                        <span className="text-[11px] text-slate-500">кВт·год</span>
                        {summary && r.date === summary.best.date && (
                          <span className="ml-auto inline-flex items-center gap-1 self-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            <Trophy className="w-3 h-3" />найкращий
                          </span>
                        )}
                      </div>
                      <div className="h-1.5 mt-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div className="h-full rounded-full bg-amber-400" style={{ width: `${Math.max(2, (r.kwh / maxKwh) * 100)}%` }} />
                      </div>
                      {r.generatingMinutes == null ? (
                        <div className="mt-1.5 text-xs text-slate-400">завантаження…</div>
                      ) : r.generatingMinutes > 0 && (
                        <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            працювали <b className="font-semibold text-slate-800">{fmtDuration(r.generatingMinutes)}</b>
                          </span>
                          {r.avgKw != null && (
                            <span className="inline-flex items-center gap-1">
                              <Gauge className="w-3.5 h-3.5 text-slate-400" />
                              в середньому <b className="font-semibold text-slate-800">{r.avgKw.toFixed(1)} кВт</b>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="text-xs text-slate-600 mt-3 leading-relaxed">
            Останні 30 днів. «Працювали» — скільки часу панелі давали понад 0.2 кВт, «в середньому» — їхня потужність у цей час.
            Коли світло є і батарея заряджена, панелі вимикаються, тому в такі дні генерація низька навіть у сонячну погоду.
          </p>
        </div>
      )}
    </div>
  );
};
