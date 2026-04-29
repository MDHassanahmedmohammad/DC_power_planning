// src/app/pages/SimulationPage.tsx — V3 with Uncertainty Analysis + Sensitivity Curve
import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ChevronRight, AlertTriangle, Activity, Shield, AlertOctagon,
    Cpu, DollarSign, Power, Zap, CheckCircle2, XCircle, Clock,
    TrendingUp, ChevronDown, BarChart3, Eye, Gauge
} from 'lucide-react';
import {
    DcComponent, ScenarioDefinition, ScenarioResult, Bottleneck, MitigationAction,
    APPROVAL_LABELS, APPROVAL_COLORS, ApprovalStatus, UncertaintyResult, ConfidenceBand,
} from '../lib/types';
import { getLoadColor, formatKW } from '../lib/utils';
import { BUILT_IN_SCENARIOS, runScenario } from '../lib/scenarioEngine';
import { DEFAULT_POLICY } from '../lib/policyConfig';
import { estimateExpansionCost, formatUSD } from '../lib/costEngine';
import { runUncertaintyAnalysis } from '../lib/uncertaintyEngine';

interface Props { components: DcComponent[]; onScenarioChange: (c: DcComponent[]) => void; }

type SectionTab = 'bottlenecks' | 'mitigations' | 'cost' | 'uncertainty';

const SCENARIO_ICONS: Record<string, React.ReactNode> = {
    baseline: <Gauge size={13} />,
    expansion_a: <TrendingUp size={13} />,
    expansion_b: <TrendingUp size={13} />,
    a_side_failure: <XCircle size={13} />,
    b_side_failure: <XCircle size={13} />,
    degraded_ups: <AlertTriangle size={13} />,
    peak_load: <Zap size={13} />,
    worst_imbalance: <Activity size={13} />,
    pdu_outage: <Power size={13} />,
};

const SCENARIO_CATEGORIES: Record<string, string> = {
    baseline: 'Normal',
    expansion_a: 'Expansion',
    expansion_b: 'Expansion',
    a_side_failure: 'Failure',
    b_side_failure: 'Failure',
    degraded_ups: 'Failure',
    peak_load: 'Stress',
    worst_imbalance: 'Stress',
    pdu_outage: 'Failure',
};

export default function SimulationPage({ components, onScenarioChange }: Props) {
    const nav = useNavigate();
    const [activeScenarioId, setActiveScenarioId] = useState('baseline');
    const [sectionTab, setSectionTab] = useState<SectionTab>('bottlenecks');

    // ── Run active scenario through the engine ────────────────
    const scenario = useMemo(() =>
        BUILT_IN_SCENARIOS.find(s => s.id === activeScenarioId) ?? BUILT_IN_SCENARIOS[0],
        [activeScenarioId]
    );

    const result: ScenarioResult = useMemo(
        () => runScenario(components, scenario, DEFAULT_POLICY),
        [components, scenario]
    );

    // ── Uncertainty analysis ──────────────────────────────────
    const uncertainty: UncertaintyResult = useMemo(
        () => runUncertaintyAnalysis(components, scenario, DEFAULT_POLICY),
        [components, scenario]
    );

    // Cost estimate for expansion scenarios
    const costEstimate = useMemo(() => {
        if (scenario.type !== 'expansion') return null;
        return estimateExpansionCost({
            addRacks: scenario.params.addRacks ?? 0,
            addRackKW: scenario.params.addRackKW ?? 50,
            increaseLoadPct: scenario.params.increaseLoadPct ?? 0,
            addUPS: false, newUPSCapacityKW: 800, breakerUpgradeA: scenario.params.breakerUpgradeA ?? 0,
            redundancy: scenario.params.redundancy ?? 'N+1',
        });
    }, [scenario]);

    function handleGenerateReport() {
        onScenarioChange(result.components);
        nav('/report');
    }

    const approvalColor = APPROVAL_COLORS[result.approvalStatus];
    const approvalLabel = APPROVAL_LABELS[result.approvalStatus];

    // Limiting component (first bottleneck)
    const limiting = result.bottlenecks[0] ?? null;

    return (
        <div className="sim-page">

            {/* ── LEFT PANEL ─────────────────────────────────────────── */}
            <div className="sim-left">
                <div className="sim-header">
                    <h1 className="sim-title">Scenario Analysis</h1>
                    <p className="sim-subtitle">{BUILT_IN_SCENARIOS.length} scenarios · uncertainty modeling · bottleneck ranking</p>
                </div>

                {/* ── Approval Status Stamp ────────────────────────────── */}
                <div className="sim-approval" style={{ background: `${approvalColor}10`, borderColor: `${approvalColor}40` }}>
                    <div className="sim-approval-icon" style={{ color: approvalColor }}>
                        {result.approvalStatus === 'safe' ? <CheckCircle2 size={18} /> :
                            result.approvalStatus === 'not_approved' ? <XCircle size={18} /> :
                                <AlertTriangle size={18} />}
                    </div>
                    <div>
                        <p className="sim-approval-label" style={{ color: approvalColor }}>{approvalLabel}</p>
                        <p className="sim-approval-detail">
                            {result.criticalCount} critical · {result.warningCount} warning · {result.imbalanceCount} imbalance
                        </p>
                    </div>
                </div>

                {/* ── Limiting Component Callout ───────────────────────── */}
                {limiting && (
                    <div className="sim-limiting">
                        <div className="sim-limiting-top">
                            <AlertOctagon size={12} />
                            <span className="sim-limiting-label">First Limiting Component</span>
                        </div>
                        <p className="sim-limiting-name">{limiting.componentName}</p>
                        <p className="sim-limiting-detail">{limiting.description}</p>
                        <div className="sim-limiting-meta">
                            <span className="sim-limiting-tag" style={{
                                background: limiting.severity === 'critical' ? 'rgba(239,68,68,0.12)' : 'rgba(245,158,11,0.12)',
                                color: limiting.severity === 'critical' ? '#ef4444' : '#f59e0b',
                            }}>{limiting.severity}</span>
                            <span className="sim-limiting-conf">{limiting.confidence} confidence</span>
                        </div>
                    </div>
                )}

                {/* ── Scenario Selector ────────────────────────────────── */}
                <div className="sim-scenarios">
                    {BUILT_IN_SCENARIOS.map(s => {
                        const cat = SCENARIO_CATEGORIES[s.id] ?? 'Other';
                        const catColor = cat === 'Normal' ? '#22c55e' : cat === 'Expansion' ? '#38bdf8' : cat === 'Failure' ? '#ef4444' : '#f97316';
                        return (
                            <button key={s.id}
                                className={`sim-tab ${s.id === activeScenarioId ? 'sim-tab--active' : ''}`}
                                onClick={() => setActiveScenarioId(s.id)}>
                                <div className="sim-tab-top">
                                    <span className="sim-tab-icon">{SCENARIO_ICONS[s.id]}</span>
                                    <span className="sim-tab-label">{s.label}</span>
                                    <span className="sim-tab-cat" style={{ color: catColor }}>{cat}</span>
                                </div>
                                <span className="sim-tab-desc">{s.description}</span>
                            </button>
                        );
                    })}
                </div>

                {/* ── KPI Tiles ────────────────────────────────────────── */}
                <div className="sim-risk-card">
                    <p className="sim-risk-title">Scenario Summary</p>
                    <div className="sim-risk-kpis">
                        <KpiTile value={result.criticalCount} label="Critical" color="#ef4444" />
                        <KpiTile value={result.warningCount} label="Warning" color="#f59e0b" />
                        <KpiTile value={result.imbalanceCount} label="Imbalance" color="#f97316" />
                        <KpiTile value={parseFloat(result.peakUtilization.toFixed(0))} label="Peak %" color={getLoadColor(result.peakUtilization)} />
                    </div>

                    {/* Load summary */}
                    <div className="sim-load-summary">
                        <div className="sim-load-row">
                            <span>Total IT Load</span>
                            <span className="sim-load-val">{formatKW(result.totalLoadKW)}</span>
                        </div>
                        <div className="sim-load-row">
                            <span>Bottlenecks</span>
                            <span className="sim-load-val">{result.bottlenecks.length}</span>
                        </div>
                        <div className="sim-load-row">
                            <span>Mitigations</span>
                            <span className="sim-load-val">{result.mitigations.length}</span>
                        </div>
                    </div>
                </div>

                {/* Generate Report CTA */}
                <button className="sim-cta" onClick={handleGenerateReport}>
                    <span>Generate Engineering Report</span>
                    <ChevronRight size={15} />
                </button>
            </div>

            {/* ── RIGHT PANEL ────────────────────────────────────────── */}
            <div className="sim-right">
                {/* Section tabs */}
                <div className="sim-right-header">
                    <div className="sim-section-tabs">
                        <button className={`sim-stab ${sectionTab === 'bottlenecks' ? 'sim-stab--on' : ''}`}
                            onClick={() => setSectionTab('bottlenecks')}>
                            <AlertOctagon size={12} /> Bottlenecks ({result.bottlenecks.length})
                        </button>
                        <button className={`sim-stab ${sectionTab === 'mitigations' ? 'sim-stab--on' : ''}`}
                            onClick={() => setSectionTab('mitigations')}>
                            <Shield size={12} /> Mitigations ({result.mitigations.length})
                        </button>
                        <button className={`sim-stab ${sectionTab === 'uncertainty' ? 'sim-stab--on' : ''}`}
                            onClick={() => setSectionTab('uncertainty')}>
                            <BarChart3 size={12} /> Uncertainty
                        </button>
                        {costEstimate && (
                            <button className={`sim-stab ${sectionTab === 'cost' ? 'sim-stab--on' : ''}`}
                                onClick={() => setSectionTab('cost')}>
                                <DollarSign size={12} /> Cost
                            </button>
                        )}
                    </div>
                </div>

                <div className="sim-comp-list">
                    {/* ── Bottlenecks Tab ──────────────────────────────── */}
                    {sectionTab === 'bottlenecks' && (
                        result.bottlenecks.length === 0
                            ? <EmptyState icon={<CheckCircle2 size={32} />} text="No bottlenecks detected" sub="All components within safe limits" />
                            : result.bottlenecks.map(b => <BottleneckRow key={`${b.rank}-${b.componentId}`} b={b} />)
                    )}

                    {/* ── Mitigations Tab ──────────────────────────────── */}
                    {sectionTab === 'mitigations' && (
                        result.mitigations.length === 0
                            ? <EmptyState icon={<CheckCircle2 size={32} />} text="No mitigations needed" sub="System is within operating limits" />
                            : result.mitigations.map((m, i) => <MitigationRow key={i} m={m} />)
                    )}

                    {/* ── Uncertainty Tab ──────────────────────────────── */}
                    {sectionTab === 'uncertainty' && (
                        <div className="sim-uncertainty-panel">
                            {/* Summary */}
                            <div className="sim-uncert-summary">
                                <Eye size={14} />
                                <p>{uncertainty.summary}</p>
                            </div>

                            {/* Confidence Bands */}
                            <div className="sim-uncert-section">
                                <p className="sim-uncert-heading">Confidence Bands (±15% Load Variation)</p>
                                <div className="sim-uncert-bands">
                                    {uncertainty.confidenceBands.map((band, i) => (
                                        <div key={i} className="sim-uncert-band">
                                            <span className="sim-uncert-metric">{band.metric}</span>
                                            <div className="sim-uncert-range">
                                                <span className="sim-uncert-best">{typeof band.best === 'number' && band.best % 1 !== 0 ? band.best.toFixed(1) : band.best}</span>
                                                <span className="sim-uncert-arrow">→</span>
                                                <span className="sim-uncert-nominal">{typeof band.nominal === 'number' && band.nominal % 1 !== 0 ? band.nominal.toFixed(1) : band.nominal}</span>
                                                <span className="sim-uncert-arrow">→</span>
                                                <span className="sim-uncert-worst">{typeof band.worst === 'number' && band.worst % 1 !== 0 ? band.worst.toFixed(1) : band.worst}</span>
                                            </div>
                                            {band.unit && <span className="sim-uncert-unit">{band.unit}</span>}
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Sensitivity Curve (visual bar chart) */}
                            <div className="sim-uncert-section">
                                <p className="sim-uncert-heading">Margin Sensitivity Curve</p>
                                <div className="sim-sensitivity-chart">
                                    {uncertainty.sensitivityCurve.map((pt, i) => {
                                        const barColor = pt.approvalStatus === 'safe' ? '#22c55e' :
                                            pt.approvalStatus === 'conditional' ? '#f59e0b' :
                                                pt.approvalStatus === 'field_validation' ? '#f97316' : '#ef4444';
                                        return (
                                            <div key={i} className="sim-sensitivity-point">
                                                <div className="sim-sensitivity-bar-wrap">
                                                    <div className="sim-sensitivity-bar" style={{
                                                        height: `${Math.min(pt.peakUtilization, 100)}%`,
                                                        background: barColor,
                                                    }} />
                                                </div>
                                                <span className="sim-sensitivity-pct">{pt.peakUtilization.toFixed(0)}%</span>
                                                <span className="sim-sensitivity-label">{pt.loadVariationPct > 0 ? '+' : ''}{pt.loadVariationPct.toFixed(0)}%</span>
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="sim-sensitivity-legend">
                                    <span style={{ color: '#22c55e' }}>● Safe</span>
                                    <span style={{ color: '#f59e0b' }}>● Conditional</span>
                                    <span style={{ color: '#f97316' }}>● Validation</span>
                                    <span style={{ color: '#ef4444' }}>● Not Approved</span>
                                </div>
                            </div>

                            {/* Three-case comparison */}
                            <div className="sim-uncert-section">
                                <p className="sim-uncert-heading">Scenario Status Comparison</p>
                                <div className="sim-uncert-cases">
                                    <CaseCard label="Best Case" result={uncertainty.best} />
                                    <CaseCard label="Nominal" result={uncertainty.nominal} />
                                    <CaseCard label="Worst Case" result={uncertainty.worst} />
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ── Cost Tab ─────────────────────────────────────── */}
                    {sectionTab === 'cost' && costEstimate && (
                        <div className="sim-cost-panel">
                            <div className="sim-cost-big">
                                <p className="sim-cost-label">Total CapEx</p>
                                <p className="sim-cost-value">{formatUSD(costEstimate.totalCapEx)}</p>
                            </div>
                            <div className="sim-cost-row">
                                <div className="sim-cost-sm">
                                    <p className="sim-cost-label">Monthly OpEx</p>
                                    <p className="sim-cost-value-sm">{formatUSD(costEstimate.totalMonthlyOpEx)}/mo</p>
                                </div>
                                <div className="sim-cost-sm">
                                    <p className="sim-cost-label">Payback</p>
                                    <p className="sim-cost-value-sm">{costEstimate.paybackMonths < 100 ? `${costEstimate.paybackMonths} months` : 'N/A'}</p>
                                </div>
                            </div>
                            <div className="sim-cost-items">
                                {costEstimate.items.sort((a, b) => b.total - a.total).map((item, i) => (
                                    <div key={i} className="sim-cost-item">
                                        <div className="sim-cost-item-top">
                                            <span className="sim-cost-item-desc">{item.description}</span>
                                            <span className="sim-cost-item-total">{formatUSD(item.total)}</span>
                                        </div>
                                        <div className="sim-cost-item-bottom">
                                            <span>{item.quantity}× @ {formatUSD(item.unitCost)}</span>
                                            <span className="sim-cost-item-cat">{item.category}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// ── Sub-components ──────────────────────────────────────────────────

function CaseCard({ label, result }: { label: string; result: ScenarioResult }) {
    const approvalColor = APPROVAL_COLORS[result.approvalStatus];
    return (
        <div className="sim-case-card">
            <p className="sim-case-label">{label}</p>
            <p className="sim-case-status" style={{ color: approvalColor }}>
                {APPROVAL_LABELS[result.approvalStatus]}
            </p>
            <div className="sim-case-stats">
                <span>Peak: <strong style={{ color: getLoadColor(result.peakUtilization) }}>{result.peakUtilization.toFixed(1)}%</strong></span>
                <span>Crit: <strong style={{ color: result.criticalCount > 0 ? '#ef4444' : '#22c55e' }}>{result.criticalCount}</strong></span>
            </div>
        </div>
    );
}

function BottleneckRow({ b }: { b: Bottleneck }) {
    const sevColor = b.severity === 'critical' ? '#ef4444' : '#f59e0b';
    const typeLabels: Record<string, string> = {
        breaker_overload: 'Breaker', feeder_ampacity: 'Feeder', voltage_drop: 'V-Drop',
        ups_redundancy: 'UPS', phase_imbalance: 'Phase Imb.', thermal_limit: 'Thermal', low_margin: 'Margin',
    };

    return (
        <div className={`sim-comp-row ${b.severity === 'critical' ? 'sim-comp--crit' : 'sim-comp--warn'}`}>
            <div className="sim-comp-top">
                <div className="sim-comp-left">
                    <span className="sim-comp-rank" style={{ color: sevColor }}>#{b.rank}</span>
                    <span className="sim-comp-name">{b.componentName}</span>
                    <span className="sim-comp-type">{typeLabels[b.bottleneckType] ?? b.bottleneckType}</span>
                </div>
                <div className="sim-comp-right">
                    {b.phase && <span className="sim-comp-phase">Phase {b.phase}</span>}
                    <span className="sim-comp-pct" style={{ color: sevColor }}>
                        {b.utilizationPct.toFixed(1)}%
                    </span>
                </div>
            </div>
            <div className="sim-comp-bar-track">
                <div className="sim-comp-bar-fill" style={{
                    width: `${Math.min(b.utilizationPct, 100)}%`,
                    background: sevColor,
                }} />
            </div>
            <p className="sim-comp-desc">{b.description}</p>
            <div className="sim-comp-meta">
                <span>Actual: {b.actual.toFixed(1)} · Allowable: {b.allowable.toFixed(1)}</span>
                <span className="sim-comp-confidence">{b.confidence} confidence</span>
            </div>
        </div>
    );
}

function MitigationRow({ m }: { m: MitigationAction }) {
    const prioColor = m.priority <= 2 ? '#ef4444' : m.priority <= 3 ? '#f59e0b' : '#22c55e';
    const catIcons: Record<string, React.ReactNode> = {
        operational: <Clock size={11} />,
        design: <Activity size={11} />,
        infrastructure: <Power size={11} />,
    };

    return (
        <div className="sim-comp-row">
            <div className="sim-comp-top">
                <div className="sim-comp-left">
                    <span className="sim-mit-prio" style={{ background: `${prioColor}20`, color: prioColor }}>
                        P{m.priority}
                    </span>
                    <span className="sim-comp-name">{m.componentName}</span>
                </div>
                <div className="sim-comp-right">
                    <span className="sim-mit-cat">
                        {catIcons[m.category]} {m.category}
                    </span>
                </div>
            </div>
            <p className="sim-mit-reason">{m.reason}</p>
            <p className="sim-mit-action">{m.action}</p>
        </div>
    );
}

function EmptyState({ icon, text, sub }: { icon: React.ReactNode; text: string; sub: string }) {
    return (
        <div className="sim-empty">
            <div style={{ color: '#22c55e', opacity: 0.5 }}>{icon}</div>
            <p className="sim-empty-title">{text}</p>
            <p className="sim-empty-sub">{sub}</p>
        </div>
    );
}

function KpiTile({ value, label, color }: { value: number; label: string; color: string }) {
    return (
        <div className="sim-kpi">
            <p className="sim-kpi-val" style={{ color }}>{value}</p>
            <p className="sim-kpi-label">{label}</p>
        </div>
    );
}
