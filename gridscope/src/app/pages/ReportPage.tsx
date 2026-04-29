// src/app/pages/ReportPage.tsx — V3 with Uncertainty Summary + Validation + Improved Compare
import { useState, useMemo } from 'react';
import {
    FileText, BarChart3, AlertOctagon, AlertTriangle, CheckCircle2,
    Download, Printer, TrendingUp, DollarSign, Zap, Activity, Shield,
    GitCompare, XCircle, Eye, Gauge, ShieldCheck
} from 'lucide-react';
import {
    DcComponent, ScenarioResult, APPROVAL_LABELS, APPROVAL_COLORS,
    Bottleneck, MitigationAction, UncertaintyResult,
} from '../lib/types';
import { getLoadColor, getRiskLevel, getMitigationRecommendation, formatKW } from '../lib/utils';
import { BUILT_IN_SCENARIOS, runScenario } from '../lib/scenarioEngine';
import { DEFAULT_POLICY } from '../lib/policyConfig';
import { estimateExpansionCost, formatUSD } from '../lib/costEngine';
import { runUncertaintyAnalysis } from '../lib/uncertaintyEngine';
import { validateTopology, assessDataQuality } from '../lib/validationEngine';

interface Props { components: DcComponent[]; }

type ReportTab = 'summary' | 'compare';

export default function ReportPage({ components }: Props) {
    const [tab, setTab] = useState<ReportTab>('summary');

    // Run all scenarios for comparison
    const results = useMemo(() => {
        return BUILT_IN_SCENARIOS.map(s => runScenario(components, s, DEFAULT_POLICY));
    }, [components]);

    const baseline = results.find(r => r.scenarioId === 'baseline')!;
    const sorted = useMemo(() =>
        [...baseline.components].sort((a, b) => b.utilizationPct - a.utilizationPct), [baseline]);

    // Uncertainty for baseline
    const uncertainty = useMemo(() =>
        runUncertaintyAnalysis(components, BUILT_IN_SCENARIOS[0], DEFAULT_POLICY),
        [components]
    );

    // Validation & quality
    const validation = useMemo(() => validateTopology(components), [components]);
    const quality = useMemo(() => assessDataQuality(components), [components]);

    const now = new Date();
    const dateStr = now.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

    const status = baseline.approvalStatus;
    const statusColor = APPROVAL_COLORS[status];

    // CSV export
    function exportCSV() {
        const header = 'Name,ID,Type,Location,Rated kW,Load kW,Utilization %,Risk,Recommendation\n';
        const rows = sorted.map(c =>
            `"${c.name}","${c.id}","${c.type}","${c.location}",${c.ratedCapacityKW},${c.currentLoadKW},${c.utilizationPct.toFixed(1)},"${getRiskLevel(c.utilizationPct)}","${getMitigationRecommendation(c)}"`
        ).join('\n');
        const blob = new Blob([header + rows], { type: 'text/csv' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `gridscope_report_${now.toISOString().slice(0, 10)}.csv`;
        a.click();
    }

    return (
        <div className="rpt-page">

            {/* ── LEFT: Summary ──────────────────────────────────── */}
            <div className="rpt-left">
                <div className="rpt-header">
                    <div className="rpt-header-top">
                        <span className="rpt-header-badge"><FileText size={12} /> Engineering Report</span>
                        <span className="rpt-header-date">{dateStr}</span>
                    </div>
                    <h1 className="rpt-title">Electrical Capacity Analysis</h1>
                    <p className="rpt-components">{sorted.length} components · {results.length} scenarios</p>
                </div>

                {/* ── Approval Stamp ──────────────────────────────── */}
                <div className="rpt-approval" style={{ background: `${statusColor}10`, borderColor: `${statusColor}40` }}>
                    <div style={{ color: statusColor }}>
                        {status === 'safe' ? <CheckCircle2 size={20} /> :
                            status === 'not_approved' ? <XCircle size={20} /> :
                                <AlertTriangle size={20} />}
                    </div>
                    <div>
                        <p className="rpt-approval-label" style={{ color: statusColor }}>{APPROVAL_LABELS[status]}</p>
                        <p className="rpt-approval-detail">
                            Baseline: {baseline.criticalCount} critical, {baseline.warningCount} warning
                        </p>
                    </div>
                </div>

                {/* Executive Summary */}
                <div className="rpt-exec">
                    <div className="rpt-exec-icon"><Zap size={16} /></div>
                    <div>
                        <p className="rpt-exec-label">Executive Summary</p>
                        <p className="rpt-exec-text">
                            Analysis of {sorted.length} electrical components reveals {baseline.criticalCount} critical
                            bottleneck(s) and {baseline.warningCount} warning(s) under baseline conditions.
                            Peak utilization: {baseline.peakUtilization.toFixed(1)}%.
                            Total IT load: {formatKW(baseline.totalLoadKW)}.
                            {baseline.imbalanceCount > 0 && ` ${baseline.imbalanceCount} component(s) exhibit phase imbalance.`}
                            {' '}Status: {APPROVAL_LABELS[status]}.
                        </p>
                    </div>
                </div>

                {/* ── Uncertainty Summary ─────────────────────────── */}
                <div className="rpt-uncert-card">
                    <div className="rpt-uncert-header">
                        <Eye size={13} />
                        <span>Uncertainty Analysis</span>
                    </div>
                    <p className="rpt-uncert-text">{uncertainty.summary}</p>
                    <div className="rpt-uncert-cases">
                        {(['best', 'nominal', 'worst'] as const).map(c => {
                            const r = uncertainty[c];
                            const color = APPROVAL_COLORS[r.approvalStatus];
                            return (
                                <div key={c} className="rpt-uncert-case">
                                    <span className="rpt-uncert-case-label">{c}</span>
                                    <span className="rpt-uncert-case-status" style={{ color }}>
                                        {APPROVAL_LABELS[r.approvalStatus]}
                                    </span>
                                    <span className="rpt-uncert-case-val" style={{ color: getLoadColor(r.peakUtilization) }}>
                                        {r.peakUtilization.toFixed(0)}%
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>

                {/* ── Validation Status ───────────────────────────── */}
                <div className="rpt-validation">
                    <div className="rpt-validation-header">
                        <ShieldCheck size={13} />
                        <span>Data Validation</span>
                        <span className="rpt-validation-badge" style={{
                            background: quality.overall === 'high' ? 'rgba(34,197,94,0.12)' :
                                quality.overall === 'medium' ? 'rgba(245,158,11,0.12)' : 'rgba(239,68,68,0.12)',
                            color: quality.overall === 'high' ? '#22c55e' :
                                quality.overall === 'medium' ? '#f59e0b' : '#ef4444',
                        }}>
                            {quality.overall.toUpperCase()} ({quality.score}%)
                        </span>
                    </div>
                    <div className="rpt-validation-checks">
                        {quality.factors.slice(0, 4).map((factor: { name: string; score: number; detail: string }, i: number) => (
                            <div key={i} className="rpt-validation-check">
                                <span style={{ color: factor.score >= 80 ? '#22c55e' : factor.score >= 50 ? '#f59e0b' : '#ef4444' }}>
                                    {factor.score >= 80 ? <CheckCircle2 size={10} /> : <AlertTriangle size={10} />}
                                </span>
                                <span className="rpt-validation-check-name">{factor.name} ({factor.score}%)</span>
                            </div>
                        ))}
                        {validation.issues.length > 0 && (
                            <span className="rpt-validation-more">{validation.issues.length} validation issue(s) found</span>
                        )}
                    </div>
                </div>

                {/* KPI bar */}
                <div className="rpt-kpi-bar">
                    <KpiRow icon={<TrendingUp size={14} />} label="Components" value={sorted.length} color="var(--text)" />
                    <KpiRow icon={<AlertOctagon size={14} />} label="Critical" value={baseline.criticalCount} color="#ef4444" />
                    <KpiRow icon={<AlertTriangle size={14} />} label="Warning" value={baseline.warningCount} color="#f59e0b" />
                    <KpiRow icon={<CheckCircle2 size={14} />} label="Bottlenecks" value={baseline.bottlenecks.length} color="#f97316" />
                    <KpiRow icon={<Activity size={14} />} label="Mitigations" value={baseline.mitigations.length} color="#38bdf8" />
                    <KpiRow icon={<Shield size={14} />} label="Scenarios" value={results.length} color="#a78bfa" />
                </div>

                {/* Top 3 Mitigations */}
                {baseline.mitigations.length > 0 && (
                    <div className="rpt-mitigations">
                        <p className="rpt-mit-title"><Shield size={12} /> Priority Mitigations</p>
                        {baseline.mitigations.slice(0, 4).map((m, i) => (
                            <div key={i} className="rpt-mit-row">
                                <span className="rpt-mit-prio" style={{
                                    color: m.priority <= 2 ? '#ef4444' : m.priority <= 3 ? '#f59e0b' : '#22c55e',
                                }}>P{m.priority}</span>
                                <div>
                                    <p className="rpt-mit-name">{m.componentName}</p>
                                    <p className="rpt-mit-action">{m.action}</p>
                                </div>
                                <span className="rpt-mit-cat">{m.category}</span>
                            </div>
                        ))}
                    </div>
                )}

                {/* Actions */}
                <div className="rpt-actions">
                    <button className="rpt-action-btn" onClick={exportCSV}>
                        <Download size={13} /> Export CSV
                    </button>
                    <button className="rpt-action-btn" onClick={() => window.print()}>
                        <Printer size={13} /> Print / PDF
                    </button>
                </div>
            </div>

            {/* ── RIGHT: Compare or Table ────────────────────────── */}
            <div className="rpt-right">
                <div className="rpt-table-header">
                    <div className="sim-section-tabs" style={{ flex: 1 }}>
                        <button className={`sim-stab ${tab === 'summary' ? 'sim-stab--on' : ''}`}
                            onClick={() => setTab('summary')}>
                            <BarChart3 size={12} /> Component Table
                        </button>
                        <button className={`sim-stab ${tab === 'compare' ? 'sim-stab--on' : ''}`}
                            onClick={() => setTab('compare')}>
                            <GitCompare size={12} /> Scenario Compare
                        </button>
                    </div>
                </div>

                {tab === 'summary' ? (
                    <div className="rpt-table-wrap">
                        <table className="rpt-table">
                            <thead>
                                <tr>
                                    <th>Component</th>
                                    <th>Location</th>
                                    <th>Rated</th>
                                    <th>Load</th>
                                    <th>Utilization</th>
                                    <th>Risk</th>
                                    <th>Recommendation</th>
                                </tr>
                            </thead>
                            <tbody>
                                {sorted.map((c, i) => {
                                    const risk = getRiskLevel(c.utilizationPct);
                                    const rc = { Critical: '#ef4444', High: '#f97316', Medium: '#f59e0b', Low: '#22c55e' }[risk];
                                    return (
                                        <tr key={c.id} className={i % 2 ? 'rpt-row-even' : ''}>
                                            <td>
                                                <p className="rpt-cell-name">{c.name}</p>
                                                <p className="rpt-cell-id">{c.id}</p>
                                            </td>
                                            <td className="rpt-cell-loc">{c.location}</td>
                                            <td className="rpt-cell-mono">{formatKW(c.ratedCapacityKW)}</td>
                                            <td className="rpt-cell-mono">{formatKW(c.currentLoadKW)}</td>
                                            <td>
                                                <div className="rpt-util-cell">
                                                    <div className="rpt-util-track">
                                                        <div className="rpt-util-fill" style={{
                                                            width: `${Math.min(c.utilizationPct, 100)}%`,
                                                            background: getLoadColor(c.utilizationPct),
                                                        }} />
                                                    </div>
                                                    <span className="rpt-util-pct" style={{ color: getLoadColor(c.utilizationPct) }}>
                                                        {c.utilizationPct.toFixed(1)}%
                                                    </span>
                                                </div>
                                            </td>
                                            <td>
                                                <span className="rpt-risk-pill" style={{ background: `${rc}20`, color: rc }}>
                                                    {risk}
                                                </span>
                                            </td>
                                            <td className="rpt-cell-rec">{getMitigationRecommendation(c)}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                ) : (
                    /* ── Compare Mode ────────────────────────────────── */
                    <div className="rpt-compare">
                        <table className="rpt-table">
                            <thead>
                                <tr>
                                    <th>Metric</th>
                                    {results.map(r => <th key={r.scenarioId}>{r.scenarioLabel}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                <CompareRow label="Status" values={results.map(r => APPROVAL_LABELS[r.approvalStatus])}
                                    colors={results.map(r => APPROVAL_COLORS[r.approvalStatus])} />
                                <CompareRow label="Total Load (kW)" values={results.map(r => formatKW(r.totalLoadKW))} />
                                <CompareRow label="Peak Utilization" values={results.map(r => `${r.peakUtilization.toFixed(1)}%`)}
                                    colors={results.map(r => getLoadColor(r.peakUtilization))} />
                                <CompareRow label="Critical Count" values={results.map(r => String(r.criticalCount))}
                                    colors={results.map(r => r.criticalCount > 0 ? '#ef4444' : '#22c55e')} />
                                <CompareRow label="Warning Count" values={results.map(r => String(r.warningCount))}
                                    colors={results.map(r => r.warningCount > 3 ? '#f59e0b' : '#22c55e')} />
                                <CompareRow label="Bottlenecks" values={results.map(r => String(r.bottlenecks.length))} />
                                <CompareRow label="Mitigations" values={results.map(r => String(r.mitigations.length))} />
                                <CompareRow label="Phase Imbalance" values={results.map(r => String(r.imbalanceCount))}
                                    colors={results.map(r => r.imbalanceCount > 0 ? '#f97316' : '#22c55e')} />

                                {/* Top bottleneck per scenario */}
                                <tr><td colSpan={results.length + 1} className="rpt-compare-divider">Top Bottleneck</td></tr>
                                <CompareRow label="Component" values={results.map(r =>
                                    r.bottlenecks[0]?.componentName ?? '—')} />
                                <CompareRow label="Type" values={results.map(r =>
                                    r.bottlenecks[0]?.bottleneckType.replace('_', ' ') ?? '—')} />
                                <CompareRow label="Utilization" values={results.map(r =>
                                    r.bottlenecks[0] ? `${r.bottlenecks[0].utilizationPct.toFixed(1)}%` : '—')}
                                    colors={results.map(r =>
                                        r.bottlenecks[0]?.severity === 'critical' ? '#ef4444' : '#f59e0b')} />
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
}

// ── Sub-components ────────────────────────────────────────────────

function CompareRow({ label, values, colors }: { label: string; values: string[]; colors?: string[] }) {
    return (
        <tr>
            <td className="rpt-compare-label">{label}</td>
            {values.map((v, i) => (
                <td key={i} className="rpt-compare-val" style={colors?.[i] ? { color: colors[i] } : {}}>
                    {v}
                </td>
            ))}
        </tr>
    );
}

function KpiRow({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: number; color: string }) {
    return (
        <div className="rpt-kpi">
            <span className="rpt-kpi-icon">{icon}</span>
            <div style={{ flex: 1 }}><p className="rpt-kpi-label">{label}</p></div>
            <p className="rpt-kpi-value" style={{ color }}>{value}</p>
        </div>
    );
}
