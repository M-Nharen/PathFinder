import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';

export const PRESET_COLORS = ['#2DD4BF', '#60A5FA', '#A78BFA', '#F472B6', '#FB7185', '#F59E0B', '#E0B252', '#34D399', '#38BDF8', '#94A3B8'];

export function ColorPicker({ value, onChange, presets = PRESET_COLORS, allowCustom = true, label = 'Color' }: {
  value: string | null | undefined; onChange: (hex: string) => void; presets?: string[]; allowCustom?: boolean; label?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={label}>
      {presets.map((c) => {
        const sel = value?.toLowerCase() === c.toLowerCase();
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={sel}
            aria-label={c}
            onClick={() => onChange(c)}
            className={cn('flex h-7 w-7 items-center justify-center rounded-full ring-offset-2 ring-offset-surface transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent', sel && 'ring-2 ring-text/70')}
            style={{ backgroundColor: c }}
          >
            {sel && <Check className="h-3.5 w-3.5 text-black/70" strokeWidth={3} />}
          </button>
        );
      })}
      {allowCustom && (
        <label className="relative flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-border px-2.5 text-xs text-muted hover:text-text">
          <span className="h-3.5 w-3.5 rounded-full border border-border" style={{ backgroundColor: value ?? 'transparent' }} />
          Custom
          <input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={value ?? '#2DD4BF'} onChange={(e) => onChange(e.target.value.toUpperCase())} aria-label="Custom color" />
        </label>
      )}
    </div>
  );
}
