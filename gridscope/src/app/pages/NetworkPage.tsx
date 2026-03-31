// src/app/pages/NetworkPage.tsx — V2 One-line diagram + inspector with per-phase currents
import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    ChevronRight, Eye, ZoomIn, ZoomOut, Search,
    AlertTriangle, Zap, Activity, Shield, Thermometer, TrendingUp
} from 'lucide-react';
import { DcComponent } from '../lib/types';
import {
    getLoadColor, getRiskLevel, getMitigationRecommendation, formatKW,
    calculateVoltageDrop, calculatePathEfficiency, getChildren
} from '../lib/utils';
import { propagatePhaseCurrents, calculatePhaseImbalance, getHotPhaseCurrent } from '../lib/electricalEngine';

interface Props { components: DcComponent[]; }

const TYPE_LABELS: Record<string, string> = { utility: 'UTIL', transformer: 'XFMR', ups: 'UPS', pdu: 'PDU', rpp: 'RPP', rack: 'RACK' };
const TYPE_COLORS: Record<string, string> = { utility: '#38bdf8', transformer: '#a78bfa', ups: '#34d399', pdu: '#fbbf24', rpp: '#fb923c', rack: '#60a5fa' };

export default function NetworkPage({ components }: Props) {
    const nav = useNavigate();
    const [selected, setSelected] = useState<DcComponent | null>(null);
    const [zoom, setZoom] = useState(100);
    const [viewMode] = useState<'total' | 'phase'>('total');

    // Propagate phase currents through hierarchy
    const enriched = useMemo(() => propagatePhaseCurrents(components), [components]);
    const map = useMemo(() => new Map(enriched.map(c => [c.id, c])), [enriched]);

    const roots = useMemo(() => enriched.filter(c => !c.parentId), [enriched]);
    const stats = useMemo(() => {
        const crit = enriched.filter(c => c.utilizationPct >= 90).length;
        const warn = enriched.filter(c => c.utilizationPct >= 70 && c.utilizationPct < 90).length;
        const ok = enriched.filter(c => c.utilizationPct < 70).length;
        const imb = enriched.filter(c => (c.phaseImbalancePct ?? 0) >= 10).length;
        return { crit, warn, ok, imb };
    }, [enriched]);

    // Inspector data for selected component
    const inspector = useMemo(() => {
        if (!selected) return null;
        const s = map.get(selected.id) ?? selected;
        const vd = calculateVoltageDrop(s.id, enriched);
        const pe = calculatePathEfficiency(s.id, enriched);
        const risk = getRiskLevel(s.utilizationPct);
        const rec = getMitigationRecommendation(s);
        const hot = s.phaseCurrents ? getHotPhaseCurrent(s.phaseCurrents) : null;
        return { s, vd, pe, risk, rec, hot };
    }, [selected, map, enriched]);

    // ── SVG tree rendering ──────────────────────────────────────
    function renderNode(comp: DcComponent): React.ReactNode {
        const color = getLoadColor(comp.utilizationPct);
        const typeColor = TYPE_COLORS[comp.type] ?? '#888';
        const children = getChildren(enriched, comp.id);
        const isSelected = comp.id === selected?.id;
        const nodeW = 140, nodeH = 50, gapX = 10, gapY = 80;
        const totalW = Math.max(children.length, 1) * (nodeW + gapX);

        return (
            <g key={comp.id}>
                {/* Node rect */}
                <g onClick={() => setSelected(comp)} style={{ cursor: 'pointer' }}>
                    <rect x={totalW / 2 - nodeW / 2} y={0} width={nodeW} height={nodeH} rx={8}
                        fill={isSelected ? 'rgba(56,189,248,0.12)' : 'rgba(255,255,255,0.03)'}
                        stroke={isSelected ? '#38bdf8' : comp.utilizationPct >= 90 ? '#ef4444' : 'rgba(255,255,255,0.08)'}
                        strokeWidth={isSelected ? 2 : 1} />
                    <rect x={totalW / 2 - nodeW / 2} y={0} width={40} height={16} rx={4} ry={4}
                        fill={typeColor} />
                    <text x={totalW / 2 - nodeW / 2 + 20} y={11} textAnchor="middle"
                        fontSize={8} fontWeight={700} fill="white">{TYPE_LABELS[comp.type]}</text>
                    <text x={totalW / 2 - nodeW / 2 + 8} y={30} fontSize={10} fill="white" fontWeight={500}>
                        {comp.name.length > 18 ? comp.name.slice(0, 18) + '…' : comp.name}
                    </text>
                    <text x={totalW / 2 - nodeW / 2 + 8} y={43} fontSize={10} fontWeight={700} fill={color}>
                        {comp.utilizationPct.toFixed(0)}%
                    </text>
                    {comp.phaseImbalance && (
                        <circle cx={totalW / 2 + nodeW / 2 - 8} cy={8} r={4} fill="#f97316" />
                    )}
                    {comp.utilizationPct >= 90 && (
                        <circle cx={totalW / 2 + nodeW / 2 - 8} cy={nodeH - 8} r={4} fill="#ef4444" />
                    )}
                </g>
                {/* Children */}
                {children.length > 0 && (
                    <g transform={`translate(0, ${nodeH + gapY})`}>
                        {children.map((child, i) => {
                            const childW = Math.max(getChildren(enriched, child.id).length, 1) * (nodeW + gapX);
                            const offsetX = i * (nodeW + gapX) + (children.length > 1 ? 0 : (totalW - childW) / 2);
                            return (
                                <g key={child.id} transform={`translate(${offsetX}, 0)`}>
                                    <line x1={totalW / 2} y1={-gapY} x2={offsetX + childW / 2} y2={0}
                                        stroke="rgba(255,255,255,0.08)" strokeWidth={1} />
                                    {renderNode(child)}
                                </g>
                            );
                        })}
                    </g>
                )}
            </g>
        );
    }

    return (
        <div className="nw-page">
            {/* ── LEFT: SVG Diagram ──────────────────────────────────── */}
            <div className="nw-left">
                <div className="nw-toolbar">
                    <h2 className="nw-diagram-title">One-Line Diagram</h2>
                    <div className="nw-stats">
                        <span className="nw-stat nw-stat--crit">● {stats.crit} Critical</span>
                        <span className="nw-stat nw-stat--warn">● {stats.warn} Warning</span>
                        <span className="nw-stat nw-stat--ok">● {stats.ok} Healthy</span>
                    </div>
                    <div className="nw-zoom-controls">
                        <button className="nw-zoom-btn" onClick={() => setSelected(null)}><Eye size={13} /> Total</button>
                        <ZoomOut size={13} className="nw-zoom-icon" />
                        <span className="nw-zoom-pct">{zoom}%</span>
                        <ZoomIn size={13} className="nw-zoom-icon" />
                    </div>
                    {stats.imb > 0 && (
                        <span className="nw-stat nw-stat--imb"><AlertTriangle size={12} /> {stats.imb} Imbalance</span>
                    )}
                </div>

                <div className="nw-canvas" style={{ overflow: 'auto' }}>
                    <svg
                        viewBox={`0 0 ${enriched.length * 80} ${500}`}
                        style={{ minWidth: enriched.length * 80, minHeight: 500, transform: `scale(${zoom / 100})`, transformOrigin: 'top left' }}
                    >
                        {roots.map(root => renderNode(root))}
                    </svg>
                </div>

                {/* Legend */}
                <div className="nw-legend">
                    <span>Utilization:</span>
                    <span className="nw-legend-item"><span className="nw-legend-dot" style={{ background: '#22c55e' }} /> &lt; 70%</span>
                    <span className="nw-legend-item"><span className="nw-legend-dot" style={{ background: '#f59e0b' }} /> 70–90%</span>
                    <span className="nw-legend-item"><span className="nw-legend-dot" style={{ background: '#ef4444' }} /> ≥ 90%</span>
                    <span className="nw-legend-item"><span className="nw-legend-dot" style={{ background: '#f97316' }} /> Phase imb.</span>
                </div>
            </div>

            {/* ── RIGHT: Inspector ────────────────────────────────────── */}
            <div className="nw-right">
                <div className="nw-inspector-top">
                    <Search size={13} className="nw-search-icon" />
                    <span className="nw-inspector-title">COMPONENT INSPECTOR</span>
                </div>

                {!inspector ? (
                    <div className="nw-empty">
                        <Zap size={32} className="nw-empty-icon" />
                        <p className="nw-empty-title">Select a component</p>
                        <p className="nw-empty-sub">Click any node in the one-line diagram to inspect its electrical parameters</p>
                    </div>
                ) : (
                    <div className="nw-inspector-body">
                        {/* Header */}
                        <div className="nw-comp-header">
                            <span className="nw-comp-type-badge" style={{ background: TYPE_COLORS[inspector.s.type] }}>
                                {TYPE_LABELS[inspector.s.type]}
                            </span>
                            <div>
                                <h3 className="nw-comp-name">{inspector.s.name}</h3>
                                <p className="nw-comp-loc">{inspector.s.location}</p>
                            </div>
                            <span className="nw-comp-risk-tag" style={{
                                background: getLoadColor(inspector.s.utilizationPct) + '20',
                                color: getLoadColor(inspector.s.utilizationPct),
                            }}>{inspector.risk}</span>
                        </div>

                        {/* Utilization gauge */}
                        <div className="nw-util-card">
                            <p className="nw-util-label">Utilization</p>
                            <p className="nw-util-big" style={{ color: getLoadColor(inspector.s.utilizationPct) }}>
                                {inspector.s.utilizationPct.toFixed(1)}%
                            </p>
                            <div className="nw-util-track">
                                <div className="nw-util-fill" style={{
                                    width: `${Math.min(inspector.s.utilizationPct, 100)}%`,
                                    background: getLoadColor(inspector.s.utilizationPct),
                                }} />
                            </div>
                            <p className="nw-util-range">{formatKW(inspector.s.currentLoadKW)} / {formatKW(inspector.s.ratedCapacityKW)}</p>
                        </div>

                        {/* Electrical params */}
                        <div className="nw-params">
                            <div className="nw-param"><Zap size={13} /><span>Rated</span><strong>{formatKW(inspector.s.ratedCapacityKW)}</strong></div>
                            <div className="nw-param"><Activity size={13} /><span>Live Load</span><strong>{formatKW(inspector.s.currentLoadKW)}</strong></div>
                            <div className="nw-param"><Shield size={13} /><span>Breaker</span><strong>{inspector.s.breakerRatingA}A</strong></div>
                            <div className="nw-param"><Zap size={13} /><span>Voltage</span><strong>{inspector.s.voltageV}V / {inspector.s.phases}Φ</strong></div>
                            <div className="nw-param"><Thermometer size={13} /><span>PF</span><strong>{(inspector.s.powerFactor ?? 0.95).toFixed(2)}</strong></div>
                            <div className="nw-param"><Activity size={13} /><span>Source</span><strong>{inspector.s.preferredSource ?? '—'}-Side</strong></div>
                        </div>

                        {/* ── Per-Phase Currents (NEW §9.1) ────────────────── */}
                        {inspector.s.phaseCurrents && (
                            <div className="nw-phase-card">
                                <div className="nw-phase-header">
                                    <Activity size={12} />
                                    <span>Per-Phase Currents</span>
                                    {inspector.s.phaseImbalancePct !== undefined && inspector.s.phaseImbalancePct > 0 && (
                                        <span className="nw-phase-imb-badge" style={{
                                            background: inspector.s.phaseImbalancePct >= 20 ? 'rgba(239,68,68,0.15)' :
                                                inspector.s.phaseImbalancePct >= 10 ? 'rgba(245,158,11,0.15)' : 'rgba(34,197,94,0.15)',
                                            color: inspector.s.phaseImbalancePct >= 20 ? '#ef4444' :
                                                inspector.s.phaseImbalancePct >= 10 ? '#f59e0b' : '#22c55e',
                                        }}>
                                            {inspector.s.phaseImbalancePct.toFixed(1)}% imb.
                                        </span>
                                    )}
                                </div>
                                <div className="nw-phase-bars">
                                    {(['a', 'b', 'c'] as const).map(phase => {
                                        const val = inspector.s.phaseCurrents![phase];
                                        const max = Math.max(inspector.s.phaseCurrents!.a, inspector.s.phaseCurrents!.b, inspector.s.phaseCurrents!.c, 1);
                                        const isHot = inspector.hot?.phase === phase.toUpperCase();
                                        return (
                                            <div key={phase} className="nw-phase-row">
                                                <span className={`nw-phase-label ${isHot ? 'nw-phase--hot' : ''}`}>
                                                    {phase.toUpperCase()} {isHot && '★'}
                                                </span>
                                                <div className="nw-phase-track">
                                                    <div className="nw-phase-fill" style={{
                                                        width: `${(val / max) * 100}%`,
                                                        background: isHot ? '#ef4444' : '#38bdf8',
                                                    }} />
                                                </div>
                                                <span className="nw-phase-val">{val.toFixed(1)}A</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}

                        {/* Thermal margin */}
                        {inspector.s.thermalMarginPct !== undefined && (
                            <div className="nw-margin-card">
                                <Thermometer size={13} />
                                <span>Thermal Margin</span>
                                <strong>{inspector.s.thermalMarginPct.toFixed(1)}%</strong>
                            </div>
                        )}

                        {/* Voltage Drop */}
                        {inspector.vd && inspector.vd.path.length > 0 && (
                            <div className={`nw-vdrop-card ${!inspector.vd.compliant ? 'nw-vdrop--fail' : ''}`}>
                                <div className="nw-vdrop-header">
                                    <Zap size={12} /> Voltage Drop Analysis
                                    <span className={`nw-vdrop-badge ${!inspector.vd.compliant ? 'nw-vdrop-badge--fail' : ''}`}>
                                        {inspector.vd.compliant ? 'COMPLIANT' : 'EXCEEDS 5%'}
                                    </span>
                                </div>
                                <div className="nw-vdrop-summary">
                                    <div><span className="nw-vdrop-label">Total Drop</span><span className="nw-vdrop-val" style={{ color: inspector.vd.compliant ? '#22c55e' : '#ef4444' }}>{inspector.vd.totalDropPct.toFixed(2)}%</span></div>
                                    <div><span className="nw-vdrop-label">V at Load</span><span className="nw-vdrop-val">{inspector.vd.voltageAtLoad.toFixed(1)}V</span></div>
                                </div>
                                {inspector.vd.path.slice(-3).map((seg, i) => (
                                    <div key={i} className="nw-vdrop-seg">
                                        <span className="nw-vdrop-seg-route">{seg.fromName?.split(' ')[0]} → {seg.toName?.split(' ')[0]}</span>
                                        <span className="nw-vdrop-seg-detail">{seg.cableLengthM}m · {seg.cableGaugeMM2}mm²</span>
                                        <span className="nw-vdrop-seg-drop">{seg.dropV.toFixed(2)}V ({seg.dropPct.toFixed(2)}%)</span>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* Path Efficiency */}
                        {inspector.pe && (
                            <div className="nw-efficiency-card">
                                <div className="nw-efficiency-header">
                                    <TrendingUp size={12} /> Path Efficiency
                                    <span className="nw-efficiency-val">{(inspector.pe.efficiency * 100).toFixed(1)}%</span>
                                </div>
                                <div className="nw-efficiency-chain">
                                    {inspector.pe.losses.map((l, i) => (
                                        <span key={i} className="nw-efficiency-item">
                                            {i > 0 && ' → '}{l.name.split(' ')[0]}({(l.eff * 100).toFixed(1)}%)
                                        </span>
                                    ))}
                                </div>
                            </div>
                        )}

                        {/* Recommendation */}
                        <div className="nw-rec-card">
                            <p className="nw-rec-label">Mitigation</p>
                            <p className="nw-rec-text">{inspector.rec}</p>
                        </div>
                    </div>
                )}

                <button className="nw-cta" onClick={() => nav('/simulation')}>
                    <span>Run Simulation</span>
                    <ChevronRight size={15} />
                </button>
            </div>
        </div>
    );
}
