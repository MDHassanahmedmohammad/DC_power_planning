// src/app/components/ui/UtilBar.tsx
import { getLoadColor } from '../../lib/utils';

interface UtilBarProps {
    value: number; // 0-100+
    height?: number;
    showLabel?: boolean;
}

export function UtilBar({ value, height = 6, showLabel = true }: UtilBarProps) {
    const capped = Math.min(value, 100);
    const color = getLoadColor(value);
    return (
        <div className="flex items-center gap-2 w-full">
            <div className="flex-1 rounded-full overflow-hidden" style={{ height }}>
                <div
                    style={{
                        width: `${capped}%`,
                        backgroundColor: color,
                        height: '100%',
                        transition: 'width 0.4s ease',
                        boxShadow: value >= 90 ? `0 0 6px ${color}` : undefined,
                    }}
                />
            </div>
            {showLabel && (
                <span className="text-xs font-mono w-12 text-right" style={{ color }}>
                    {value.toFixed(1)}%
                </span>
            )}
        </div>
    );
}

// Thin background track variant  
export function UtilBarFull({ value }: { value: number }) {
    const capped = Math.min(value, 100);
    const color = getLoadColor(value);
    return (
        <div className="w-full rounded-full overflow-hidden bg-white/8" style={{ height: 4 }}>
            <div style={{ width: `${capped}%`, backgroundColor: color, height: '100%', transition: 'width 0.4s ease' }} />
        </div>
    );
}
