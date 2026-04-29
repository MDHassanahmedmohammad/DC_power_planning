// src/app/pages/SettingsPage.tsx — Policy Configuration UI
import { useState, useEffect } from 'react';
import { Settings, RotateCcw, Save, Zap, Activity, Shield, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { SitePolicy, DEFAULT_POLICY } from '../lib/policyConfig';

interface Props {
    policy: SitePolicy;
    onPolicyChange: (p: SitePolicy) => void;
}

const POLICY_GROUPS = [
    {
        label: 'Breaker & Thermal',
        icon: Zap,
        fields: [
            { key: 'breakerContinuousFactor', label: 'Breaker Continuous Factor', unit: '', min: 0.5, max: 1.0, step: 0.05, desc: 'NEC continuous rating factor (typically 0.80)' },
            { key: 'warningThresholdPct', label: 'Warning Threshold', unit: '%', min: 50, max: 95, step: 5, desc: 'Utilization % where warning triggers' },
            { key: 'criticalThresholdPct', label: 'Critical Threshold', unit: '%', min: 70, max: 100, step: 5, desc: 'Utilization % where critical triggers' },
        ],
    },
    {
        label: 'Voltage Drop',
        icon: Activity,
        fields: [
            { key: 'vDropAllowablePct', label: 'Total V-Drop Limit', unit: '%', min: 2, max: 8, step: 0.5, desc: 'NEC: 5% total max = 3% feeder + 2% branch' },
            { key: 'vDropFeederPct', label: 'Feeder V-Drop Limit', unit: '%', min: 1, max: 5, step: 0.5, desc: 'Feeder-only voltage drop limit' },
            { key: 'vDropBranchPct', label: 'Branch V-Drop Limit', unit: '%', min: 1, max: 4, step: 0.5, desc: 'Branch circuit voltage drop limit' },
        ],
    },
    {
        label: 'Phase Imbalance',
        icon: AlertTriangle,
        fields: [
            { key: 'imbalanceWarningPct', label: 'Imbalance Warning', unit: '%', min: 5, max: 25, step: 1, desc: 'Phase imbalance % where warning triggers' },
            { key: 'imbalanceCriticalPct', label: 'Imbalance Critical', unit: '%', min: 10, max: 40, step: 1, desc: 'Phase imbalance % where critical triggers' },
        ],
    },
    {
        label: 'Redundancy & Planning',
        icon: Shield,
        fields: [
            { key: 'redundancyMarginPct', label: 'Redundancy Margin', unit: '%', min: 5, max: 40, step: 5, desc: 'Minimum redundancy margin required' },
            { key: 'planningReservePct', label: 'Planning Reserve', unit: '%', min: 5, max: 30, step: 5, desc: 'Reserve held for future growth' },
            { key: 'upsMaxUtilNormalPct', label: 'UPS Max (Normal)', unit: '%', min: 60, max: 95, step: 5, desc: 'Max UPS utilization in normal mode' },
            { key: 'upsMaxUtilDegradedPct', label: 'UPS Max (Degraded)', unit: '%', min: 80, max: 100, step: 5, desc: 'Max UPS utilization in N-1 mode' },
        ],
    },
    {
        label: 'Approval Thresholds',
        icon: CheckCircle2,
        fields: [
            { key: 'maxCriticalForConditional', label: 'Max Critical (Conditional)', unit: '', min: 0, max: 10, step: 1, desc: 'Critical bottlenecks before "Not Approved"' },
            { key: 'maxWarningsForSafe', label: 'Max Warnings (Safe)', unit: '', min: 0, max: 20, step: 1, desc: 'Warnings before "Conditional" status' },
        ],
    },
] as const;

export default function SettingsPage({ policy, onPolicyChange }: Props) {
    const [local, setLocal] = useState<SitePolicy>({ ...policy });
    const [saved, setSaved] = useState(false);

    useEffect(() => { setLocal({ ...policy }); }, [policy]);

    const isDirty = JSON.stringify(local) !== JSON.stringify(policy);
    const isDefault = JSON.stringify(local) === JSON.stringify(DEFAULT_POLICY);

    function handleChange(key: string, value: number) {
        setLocal(prev => ({ ...prev, [key]: value }));
        setSaved(false);
    }

    function handleSave() {
        onPolicyChange(local);
        localStorage.setItem('gridscope-policy', JSON.stringify(local));
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
    }

    function handleReset() {
        setLocal({ ...DEFAULT_POLICY });
        onPolicyChange({ ...DEFAULT_POLICY });
        localStorage.removeItem('gridscope-policy');
        setSaved(false);
    }

    return (
        <div className="settings-page">
            <div className="settings-content">
                {/* Header */}
                <div className="settings-header">
                    <div className="settings-header-left">
                        <div className="settings-icon-wrap">
                            <Settings size={18} />
                        </div>
                        <div>
                            <h1 className="settings-title">Policy Configuration</h1>
                            <p className="settings-sub">
                                Configure site-specific thresholds for breaker ratings, voltage drop limits, 
                                imbalance tolerances, and approval criteria. All values affect scenario analysis.
                            </p>
                        </div>
                    </div>
                    <div className="settings-actions">
                        <button className="settings-btn settings-btn--secondary" onClick={handleReset} disabled={isDefault}>
                            <RotateCcw size={12} /> Reset Defaults
                        </button>
                        <button className="settings-btn settings-btn--primary" onClick={handleSave} disabled={!isDirty}>
                            {saved ? <><CheckCircle2 size={12} /> Saved</> : <><Save size={12} /> Save Policy</>}
                        </button>
                    </div>
                </div>

                {/* Policy Groups */}
                <div className="settings-groups">
                    {POLICY_GROUPS.map(group => {
                        const Icon = group.icon;
                        return (
                            <div key={group.label} className="settings-group">
                                <div className="settings-group-header">
                                    <Icon size={14} />
                                    <span>{group.label}</span>
                                </div>
                                <div className="settings-fields">
                                    {group.fields.map(field => {
                                        const val = (local as any)[field.key] as number;
                                        const defVal = (DEFAULT_POLICY as any)[field.key] as number;
                                        const isModified = val !== defVal;
                                        return (
                                            <div key={field.key} className={`settings-field ${isModified ? 'settings-field--modified' : ''}`}>
                                                <div className="settings-field-top">
                                                    <label className="settings-field-label">{field.label}</label>
                                                    <div className="settings-field-value">
                                                        <input
                                                            type="number"
                                                            value={val}
                                                            min={field.min}
                                                            max={field.max}
                                                            step={field.step}
                                                            onChange={e => handleChange(field.key, parseFloat(e.target.value))}
                                                            className="settings-input"
                                                        />
                                                        {field.unit && <span className="settings-unit">{field.unit}</span>}
                                                    </div>
                                                </div>
                                                <input
                                                    type="range"
                                                    min={field.min}
                                                    max={field.max}
                                                    step={field.step}
                                                    value={val}
                                                    onChange={e => handleChange(field.key, parseFloat(e.target.value))}
                                                    className="settings-slider"
                                                />
                                                <p className="settings-field-desc">
                                                    {field.desc}
                                                    {isModified && <span className="settings-field-default"> (default: {defVal})</span>}
                                                </p>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
