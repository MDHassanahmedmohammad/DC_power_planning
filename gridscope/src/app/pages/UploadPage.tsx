// src/app/pages/UploadPage.tsx — Professional operator dashboard with V2 validation + data quality
import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Upload, FileJson, File, CheckCircle2, XCircle, AlertCircle,
    ChevronRight, Zap, Database, Activity, ShieldCheck,
    BarChart2, Shield, Layers, Network, TrendingUp, Clock, AlertTriangle,
    Cpu, Server, Building2, Globe, Radio
} from 'lucide-react';
import { DcComponent, ValidationReport, DataQualityScore } from '../lib/types';
import { mockComponents, demoCSV, demoJSON } from '../data/mockData';
import { normalOpsComponents } from '../data/normalOpsData';
import { validateTopology, assessDataQuality } from '../lib/validationEngine';
import { generateTopology, getPresetInfo, type TopologyPreset } from '../lib/realisticGenerator';

// ── helpers ───────────────────────────────────────────────────────────

function enrichComponents(components: DcComponent[]): DcComponent[] {
    return components.map(c => ({
        ...c,
        powerFactor: c.powerFactor ?? (c.type === 'rack' ? 0.95 : c.type === 'ups' ? 0.99 : 0.98),
        preferredSource: c.preferredSource ?? (c.id.toUpperCase().includes('-A') ? 'A' as const : c.id.toUpperCase().includes('-B') ? 'B' as const : 'A' as const),
        phaseAllocation: c.phaseAllocation ?? (c.phaseImbalance
            ? [0.4, 0.35, 0.25] as [number, number, number]
            : [1 / 3, 1 / 3, 1 / 3] as [number, number, number]),
        efficiency: c.efficiency ?? (c.type === 'transformer' ? 0.985 : c.type === 'ups' ? 0.95 : c.type === 'pdu' ? 0.992 : 1.0),
        cableLengthM: c.cableLengthM ?? (c.type === 'rack' ? 5 : c.type === 'rpp' ? 12 : c.type === 'pdu' ? 20 : 30),
        cableGaugeMM2: c.cableGaugeMM2 ?? (c.type === 'rack' ? 16 : c.type === 'rpp' ? 50 : c.type === 'pdu' ? 95 : 150),
        cableMaterial: c.cableMaterial ?? 'Cu',
    }));
}

function parseCSV(text: string): DcComponent[] {
    const lines = text.trim().split('\n');
    const header = lines[0].split(',').map(h => h.trim().toLowerCase());
    return lines.slice(1).filter(l => l.trim()).map(line => {
        const values = line.split(',').map(v => v.trim());
        const get = (key: string) => values[header.indexOf(key)] ?? '';
        return {
            id: get('id'), name: get('name'), type: get('type') as DcComponent['type'],
            ratedCapacityKW: parseFloat(get('ratedcapacitykw')) || 0,
            currentLoadKW: parseFloat(get('currentloadkw')) || 0,
            utilizationPct: parseFloat(get('utilizationpct')) || 0,
            breakerRatingA: parseFloat(get('breakerrratinga')) || 100,
            voltageV: parseFloat(get('voltagev')) || 208,
            phases: (parseInt(get('phases')) || 3) as 1 | 3,
            location: get('location'), parentId: get('parentid') || undefined,
            childIds: get('childids') ? get('childids').split(';').filter(Boolean) : [],
        };
    });
}

function downloadBlob(content: string, filename: string, mime: string) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime }));
    a.download = filename; a.click();
}

interface Props { onDataLoaded: (c: DcComponent[]) => void; }

const PRESET_ICONS: Record<TopologyPreset, React.ReactNode> = {
    ai_heavy: <Cpu size={16} />,
    mixed_modern: <Server size={16} />,
    legacy_colo: <Building2 size={16} />,
    hyperscale: <Globe size={16} />,
    edge_dc: <Radio size={16} />,
};

export default function UploadPage({ onDataLoaded }: Props) {
    const nav = useNavigate();
    const fileRef = useRef<HTMLInputElement>(null);
    const [dragOver, setDragOver] = useState(false);
    const [fileName, setFileName] = useState('');
    const [components, setComponents] = useState<DcComponent[] | null>(null);
    const [validation, setValidation] = useState<ValidationReport | null>(null);
    const [dataQuality, setDataQuality] = useState<DataQualityScore | null>(null);
    const [error, setError] = useState('');
    const [activePreset, setActivePreset] = useState<TopologyPreset | null>(null);

    async function processFile(file: File) {
        setError('');
        setFileName(file.name);
        try {
            const text = await file.text();
            let parsed: DcComponent[] = file.name.endsWith('.csv')
                ? parseCSV(text) : JSON.parse(text);
            parsed = enrichComponents(parsed);
            const vr = validateTopology(parsed);
            const dq = assessDataQuality(parsed);
            setComponents(parsed);
            setValidation(vr);
            setDataQuality(dq);
            if (vr.status !== 'fail') onDataLoaded(parsed);
        } catch {
            setError('Failed to parse file. Please check format.');
        }
    }

    async function handleDemo() {
        setFileName('dc_realistic.json');
        setActivePreset(null);
        try {
            const resp = await fetch('/dc_realistic.json');
            let data: DcComponent[] = await resp.json();
            data = enrichComponents(data);
            const vr = validateTopology(data);
            const dq = assessDataQuality(data);
            setComponents(data);
            setValidation(vr);
            setDataQuality(dq);
            onDataLoaded(data);
        } catch {
            setError('Failed to load demo dataset.');
        }
    }

    function handleNormalOps() {
        setFileName('normal_operations.json');
        setActivePreset(null);
        const data = enrichComponents(normalOpsComponents);
        const vr = validateTopology(data);
        const dq = assessDataQuality(data);
        setComponents(data);
        setValidation(vr);
        setDataQuality(dq);
        onDataLoaded(data);
    }

    function handlePreset(presetId: TopologyPreset) {
        setError('');
        setActivePreset(presetId);
        const info = getPresetInfo().find(p => p.id === presetId)!;
        setFileName(`Generated: ${info.label} (${info.rackCount} racks)`);
        try {
            let data = generateTopology(presetId, Date.now());
            data = enrichComponents(data);
            const vr = validateTopology(data);
            const dq = assessDataQuality(data);
            setComponents(data);
            setValidation(vr);
            setDataQuality(dq);
            onDataLoaded(data);
        } catch (e) {
            setError('Failed to generate topology. ' + (e instanceof Error ? e.message : ''));
        }
    }

    function handleContinue() { if (components && validation?.status !== 'fail') nav('/network'); }

    const canContinue = components && validation && validation.status !== 'fail';

    return (
        <div className="hero-scroll">
            {/* ═══════════════ SECTION 1: POWER-CHAIN HERO ═══════════════ */}
            <section className="hero-section">
                {/* Animated grid background */}
                <div className="hero-grid-bg" aria-hidden="true" />

                <div className="hero-content">
                    {/* Top badge */}
                    <div className="hero-badge">
                        <Zap size={12} />
                        <span>CAPSTONE PROJECT — ELECTRICAL POWER SYSTEMS</span>
                    </div>

                    <h1 className="hero-headline">
                        What if you could see<br />
                        the <span className="hero-highlight">bottleneck</span> before<br />
                        the <span className="hero-em">outage?</span>
                    </h1>

                    <p className="hero-sub">
                        VoltSight is a scenario-based capacity planning engine that models
                        every component in a data center's electrical distribution — and finds
                        the exact constraint that will trip first.
                    </p>

                    {/* ── Animated Power Chain ────────────────── */}
                    <div className="pchain">
                        {[
                            { label: 'Utility',    voltage: '11 kV',  current: '3.8A',  color: '#ef4444' },
                            { label: 'Transformer', voltage: '480 V', current: '87A',   color: '#f59e0b' },
                            { label: 'UPS (N+1)',   voltage: '480 V', current: '87A',   color: '#22c55e' },
                            { label: 'PDU',          voltage: '208 V', current: '200A',  color: '#0a84ff' },
                            { label: 'RPP',          voltage: '208 V', current: '200A',  color: '#8b5cf6' },
                            { label: 'Rack',         voltage: '208 V', current: '200A',  color: '#ec4899' },
                        ].map((node, i) => (
                            <div key={i} className="pchain-step" style={{ '--chain-color': node.color, animationDelay: `${i * 0.15}s` } as React.CSSProperties}>
                                <div className="pchain-node">
                                    <span className="pchain-label">{node.label}</span>
                                    <span className="pchain-voltage">{node.voltage}</span>
                                    <span className="pchain-current">{node.current}</span>
                                </div>
                                {i < 5 && <div className="pchain-arrow">
                                    <div className="pchain-arrow-pulse" />
                                </div>}
                            </div>
                        ))}
                    </div>

                    {/* ── Project Stats Row ────────────────────── */}
                    <div className="hero-stats">
                        {[
                            { num: '78',  label: 'Components Modeled' },
                            { num: '4',   label: 'Constraint Types' },
                            { num: '4',   label: 'Failure Scenarios' },
                            { num: '3φ',  label: 'Per-Phase Analysis' },
                        ].map((s, i) => (
                            <div key={i} className="hero-stat">
                                <span className="hero-stat-num">{s.num}</span>
                                <span className="hero-stat-label">{s.label}</span>
                            </div>
                        ))}
                    </div>

                    {/* ── CTAs ────────────────────────────────── */}
                    <div className="hero-actions">
                        <button className="hero-cta-primary" onClick={() => {
                            document.querySelector('.hero-section-2')?.scrollIntoView({ behavior: 'smooth' });
                        }}>
                            <Zap size={15} /> Load Data & Analyze
                        </button>
                        <button className="hero-cta-ghost" onClick={() => {
                            document.querySelector('.hero-section-3')?.scrollIntoView({ behavior: 'smooth' });
                        }}>
                            Read the Research ↓
                        </button>
                    </div>
                </div>

                <div className="hero-scroll-hint">
                    <span>SCROLL</span>
                    <div className="hero-scroll-line" />
                </div>
            </section>

            {/* ═══════════════ SECTION 2: UPLOAD + ANALYSIS ═══════════════ */}
            <section className="hero-section-2">
                <div className="up-page">
                    {/* ── LEFT: Engine Info ──────────────────────────── */}
                    <div className="up-left">
                        <div className="up-hero">
                            <div className="up-logo-row">
                                <div className="up-logo-icon"><Zap size={20} /></div>
                                <div>
                                    <h1 className="up-brand">VoltSight</h1>
                                    <p className="up-tagline">Scenario-Based Capacity Planning</p>
                                </div>
                            </div>
                            <p className="up-hero-text">
                                Not spreadsheet guesses. <strong>Engineering reconstruction.</strong><br />
                                Per-phase currents, voltage transformations, NEC-compliant constraint evaluation.
                            </p>
                        </div>

                        <div className="up-features">
                            {[
                                { icon: <ShieldCheck size={16} />, title: 'Input Validation', desc: 'Strict topology checks with confidence scoring' },
                                { icon: <Activity size={16} />, title: 'Per-Phase Analysis', desc: 'I_A, I_B, I_C currents + imbalance detection' },
                                { icon: <Shield size={16} />, title: 'Contingency Scenarios', desc: 'A/B failure, degraded UPS, expansion modeling' },
                                { icon: <BarChart2 size={16} />, title: 'Bottleneck Ranking', desc: 'Ranked constraints with approval status' },
                                { icon: <Layers size={16} />, title: 'Voltage Drop', desc: 'NEC-compliant R·cosφ + X·sinφ path analysis' },
                                { icon: <TrendingUp size={16} />, title: 'Decision Output', desc: 'Safe / Conditional / Not Approved status' },
                            ].map((f, i) => (
                                <div key={i} className="up-feature-card">
                                    <div className="up-feature-icon">{f.icon}</div>
                                    <div>
                                        <p className="up-feature-title">{f.title}</p>
                                        <p className="up-feature-desc">{f.desc}</p>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="up-pills">
                            {['React', 'TypeScript', 'NEC 210.19', 'Per-Phase Modeling', 'Scenario Engine'].map(t => (
                                <span key={t} className="up-pill">{t}</span>
                            ))}
                        </div>
                    </div>

                    {/* ── RIGHT: Upload Panel ───────────────────────── */}
                    <div className="up-right">
                        <div className="up-status-bar">
                            <div className="up-status-dot" style={{ background: components ? '#22c55e' : 'var(--text3)' }} />
                            <span>{components ? `${components.length} components loaded` : 'No data loaded'}</span>
                            {dataQuality && (
                                <span className="up-quality-badge" style={{
                                    background: dataQuality.overall === 'high' ? 'rgba(34,197,94,0.15)'
                                        : dataQuality.overall === 'medium' ? 'rgba(245,158,11,0.15)' : 'rgba(239,68,68,0.15)',
                                    color: dataQuality.overall === 'high' ? '#22c55e'
                                        : dataQuality.overall === 'medium' ? '#f59e0b' : '#ef4444',
                                }}>
                                    {dataQuality.overall.toUpperCase()} confidence ({dataQuality.score}%)
                                </span>
                            )}
                        </div>

                        {/* Drop zone */}
                        <div
                            className={`up-dropzone ${dragOver ? 'up-dropzone--active' : ''} ${fileName ? 'up-dropzone--loaded' : ''}`}
                            onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                            onDragLeave={() => setDragOver(false)}
                            onDrop={e => { e.preventDefault(); setDragOver(false); const f = e.dataTransfer.files[0]; if (f) processFile(f); }}
                            onClick={() => fileRef.current?.click()}
                        >
                            <input ref={fileRef} type="file" accept=".json,.csv" hidden
                                onChange={e => { const f = e.target.files?.[0]; if (f) processFile(f); }} />
                            {fileName ? (
                                <>
                                    <FileJson size={28} className="up-drop-icon up-drop-icon--loaded" />
                                    <p className="up-drop-name">{fileName}</p>
                                    <p className="up-drop-hint">Click or drop to replace</p>
                                </>
                            ) : (
                                <>
                                    <Upload size={28} className="up-drop-icon" />
                                    <p className="up-drop-title">Drop JSON or CSV here</p>
                                    <p className="up-drop-hint">or click to browse · supports site topology files</p>
                                </>
                            )}
                        </div>

                        {/* Quick actions */}
                        <div className="up-quick-row">
                            <button className="up-quick-btn up-quick-btn--safe" onClick={handleNormalOps}>
                                <CheckCircle2 size={14} /> Normal Operations Demo
                            </button>
                            <button className="up-quick-btn up-quick-btn--primary" onClick={handleDemo}>
                                <Database size={14} /> Overloaded Tier III Demo
                            </button>
                        </div>
                        <div className="up-quick-row">
                            <button className="up-quick-btn" onClick={() => downloadBlob(demoCSV, 'template.csv', 'text/csv')}>
                                <File size={14} /> CSV Template
                            </button>
                            <button className="up-quick-btn" onClick={() => downloadBlob(demoJSON, 'template.json', 'application/json')}>
                                <FileJson size={14} /> JSON Template
                            </button>
                        </div>

                        {/* Topology Presets */}
                        <div className="up-presets">
                            <p className="up-presets-label">Generate Realistic Topology</p>
                            <div className="up-presets-grid">
                                {getPresetInfo().map(p => (
                                    <button key={p.id}
                                        className={`up-preset-btn ${activePreset === p.id ? 'up-preset-btn--active' : ''}`}
                                        onClick={() => handlePreset(p.id)}>
                                        <div className="up-preset-icon">{PRESET_ICONS[p.id]}</div>
                                        <div className="up-preset-info">
                                            <span className="up-preset-name">{p.label}</span>
                                            <span className="up-preset-desc">{p.description}</span>
                                        </div>
                                        <span className="up-preset-badge">{p.rackCount} racks</span>
                                    </button>
                                ))}
                            </div>
                        </div>

                        {error && <div className="up-error"><XCircle size={14} /> {error}</div>}

                        {validation && (
                            <div className="up-validation">
                                <div className="up-val-header">
                                    {validation.status === 'pass' ? <CheckCircle2 size={14} color="#22c55e" /> :
                                        validation.status === 'pass_with_warnings' ? <AlertTriangle size={14} color="#f59e0b" /> :
                                            <XCircle size={14} color="#ef4444" />}
                                    <span>Validation: {validation.status === 'pass' ? 'PASS' : validation.status === 'pass_with_warnings' ? 'PASS WITH WARNINGS' : 'FAIL'}</span>
                                </div>
                                <div className="up-val-stats">
                                    <StatCell label="Components" value={String(validation.componentCount)} />
                                    <StatCell label="Total Load" value={`${(validation.totalLoadKW / 1000).toFixed(1)} MW`} />
                                    <StatCell label="Errors" value={String(validation.issues.filter(i => i.severity === 'error').length)}
                                        accent={validation.issues.some(i => i.severity === 'error') ? 'red' : undefined} />
                                    <StatCell label="Warnings" value={String(validation.issues.filter(i => i.severity === 'warning').length)}
                                        accent={validation.issues.some(i => i.severity === 'warning') ? 'yellow' : undefined} />
                                </div>
                                {validation.issues.length > 0 && (
                                    <div className="up-val-issues">
                                        {validation.issues.slice(0, 8).map((issue, i) => (
                                            <div key={i} className={`up-val-issue up-val-issue--${issue.severity}`}>
                                                {issue.severity === 'error' ? <XCircle size={12} /> : <AlertCircle size={12} />}
                                                <span>{issue.message}</span>
                                            </div>
                                        ))}
                                        {validation.issues.length > 8 && (
                                            <p className="up-val-more">+{validation.issues.length - 8} more issues</p>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {dataQuality && (
                            <div className="up-quality">
                                <div className="up-quality-header">
                                    <Shield size={13} />
                                    <span>Data Confidence: {dataQuality.overall.toUpperCase()} ({dataQuality.score}%)</span>
                                </div>
                                <div className="up-quality-factors">
                                    {dataQuality.factors.map((f, i) => (
                                        <div key={i} className="up-quality-factor">
                                            <div className="up-quality-factor-top">
                                                <span className="up-quality-factor-name">{f.name}</span>
                                                <span className="up-quality-factor-score">{f.score}%</span>
                                            </div>
                                            <div className="up-quality-bar">
                                                <div className="up-quality-bar-fill" style={{
                                                    width: `${f.score}%`,
                                                    background: f.score >= 70 ? '#22c55e' : f.score >= 40 ? '#f59e0b' : '#ef4444',
                                                }} />
                                            </div>
                                            <p className="up-quality-factor-detail">{f.detail}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        <button className={`up-cta ${!canContinue ? 'up-cta--disabled' : ''}`}
                            onClick={handleContinue} disabled={!canContinue}>
                            <span>Analyse Network Topology</span>
                            <ChevronRight size={16} />
                        </button>
                    </div>
                </div>
            </section>

            {/* ═══════════════ SECTION 3: RESEARCH FLASHCARDS ═══════════════ */}
            <section className="hero-section-3">
                <div className="fc-hero-wrap">
                    <p className="hero-eyebrow" style={{ textAlign: 'center' }}>THE RESEARCH BEHIND THE ENGINE</p>
                    <h2 className="fc-hero-title">
                        Every constraint. Every phase. <span className="hero-highlight">Every ampere.</span>
                    </h2>
                    <div className="fc-track fc-track--hero">
                        {[
                            {
                                accent: '#ef4444', icon: <AlertTriangle size={22} />, tag: 'PROBLEM',
                                title: 'The Density Crisis',
                                body: 'Rack power jumped from 5–8 kW to 40–60 kW. 40% of major data center outages trace back to electrical failures that better planning could have prevented.',
                                stat: '40%', statLabel: 'outages are electrical',
                            },
                            {
                                accent: '#f59e0b', icon: <Network size={22} />, tag: 'GAP',
                                title: 'No Middle Ground',
                                body: 'ETAP costs $30K+ per seat. SCADA monitors but can\'t predict. Spreadsheets ignore per-phase currents and voltage transformations.',
                                stat: '$30K+', statLabel: 'per ETAP license',
                            },
                            {
                                accent: '#0a84ff', icon: <Zap size={22} />, tag: 'ENGINE',
                                title: 'How VoltSight Works',
                                body: 'Models Utility (11kV) → Transformer (480V) → UPS → PDU (208V) → RPP → Rack. Per-phase currents with voltage transformation at every boundary.',
                                stat: '78', statLabel: 'components modeled',
                            },
                            {
                                accent: '#22c55e', icon: <ShieldCheck size={22} />, tag: 'METHOD',
                                title: '4 Constraint Types',
                                body: 'NEC breaker derating (80%), cable ampacity (NEC 310.16), utilization thresholds, and phase imbalance — across 4 scenarios simultaneously.',
                                stat: '4×4', statLabel: 'constraints × scenarios',
                            },
                            {
                                accent: '#a855f7', icon: <TrendingUp size={22} />, tag: 'FINDING',
                                title: 'Bottlenecks Hide Downstream',
                                body: 'First constraint under expansion was an RPP breaker, not the UPS. 10% phase imbalance at rack level compounds to near-trip upstream.',
                                stat: '10%', statLabel: 'imbalance → cascading risk',
                            },
                        ].map((card, i) => (
                            <div key={i} className="fc-card fc-card--lg" style={{ '--fc-accent': card.accent } as React.CSSProperties}>
                                <div className="fc-card-tag">{card.tag}</div>
                                <div className="fc-card-icon">{card.icon}</div>
                                <h3 className="fc-card-title">{card.title}</h3>
                                <p className="fc-card-body">{card.body}</p>
                                <div className="fc-card-stat">
                                    <span className="fc-card-stat-num">{card.stat}</span>
                                    <span className="fc-card-stat-label">{card.statLabel}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>
        </div>
    );
}

function StatCell({ label, value, accent }: { label: string; value: string; accent?: 'red' | 'yellow' }) {
    return (
        <div className="up-stat">
            <p className={`up-stat-value ${accent === 'red' ? 'up-stat-red' : accent === 'yellow' ? 'up-stat-yellow' : ''}`}>{value}</p>
            <p className="up-stat-label">{label}</p>
        </div>
    );
}
