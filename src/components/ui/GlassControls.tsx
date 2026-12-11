import React from 'react';
import { motion } from 'motion/react';
import { Check } from 'lucide-react';
import { platformServices } from '../../platform/webAdapters';

export interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'glass' | 'subtle' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
}

export const GlassButton: React.FC<GlassButtonProps> = ({
  variant = 'glass',
  size = 'md',
  icon,
  className = '',
  children,
  onClick,
  disabled,
  style,
  ...rest
}) => {
  const sizeClass =
    size === 'sm'
      ? 'min-h-[40px] px-3.5 text-xs gap-1.5'
      : size === 'lg'
        ? 'min-h-[48px] px-6 text-sm gap-2'
        : 'min-h-[44px] px-4 text-sm gap-2';

  const variantClass =
    variant === 'primary'
      ? 'font-medium shadow-sm active:scale-[0.98]'
      : variant === 'glass'
        ? 'liquid-glass-surface font-medium active:scale-[0.98]'
        : variant === 'subtle'
          ? 'surface-subtle hover:opacity-90 font-medium active:scale-[0.98]'
          : variant === 'danger'
            ? 'font-medium active:scale-[0.98]'
            : 'hover:bg-[var(--bg-surface-subtle)] font-medium active:scale-[0.98]';

  const variantStyle: React.CSSProperties =
    variant === 'primary'
      ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }
      : variant === 'danger'
        ? { backgroundColor: 'var(--status-danger)', color: '#FFFFFF' }
        : { color: 'var(--text-primary)' };

  return (
    <button
      type={rest.type ?? 'button'}
      disabled={disabled}
      onClick={(e) => {
        if (!disabled) platformServices.haptics.impact('light');
        onClick?.(e);
      }}
      className={`inline-flex items-center justify-center rounded-xl transition-transform duration-150 whitespace-nowrap shrink-0 disabled:opacity-45 disabled:pointer-events-none cursor-pointer ${sizeClass} ${variantClass} ${className}`}
      style={{ ...variantStyle, ...style }}
      {...rest}
    >
      {icon && <span className="shrink-0 flex items-center">{icon}</span>}
      {children}
    </button>
  );
};

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId = 'segmented',
  className = '',
}: {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  layoutId?: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      className={`inline-flex items-center p-1 rounded-xl surface-subtle border border-[var(--border-hairline)] overflow-x-auto max-w-full ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => {
              platformServices.haptics.impact('light');
              onChange(opt.value);
            }}
            className="relative min-h-[36px] px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            style={{
              color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                className="absolute inset-0 rounded-lg shadow-sm"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border-hairline)',
                }}
              />
            )}
            <span className="relative z-10">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export const AnimatedToggle: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
}> = ({ checked, onChange, label, description, disabled }) => (
  <div className="flex items-center justify-between gap-4 py-1.5">
    {(label || description) && (
      <div className="min-w-0">
        {label && (
          <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
            {label}
          </div>
        )}
        {description && (
          <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {description}
          </div>
        )}
      </div>
    )}
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label ?? 'Toggle option'}
      disabled={disabled}
      onClick={() => {
        platformServices.haptics.impact('light');
        onChange(!checked);
      }}
      className="relative inline-flex items-center shrink-0 w-12 h-7 rounded-full transition-colors duration-200 cursor-pointer disabled:opacity-45"
      style={{
        backgroundColor: checked ? 'var(--accent)' : 'var(--bg-surface-hover)',
        border: '1px solid var(--border-hairline)',
      }}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 520, damping: 32 }}
        className="w-5 h-5 rounded-full bg-white shadow-sm"
        style={{
          marginLeft: checked ? '24px' : '3px',
        }}
      />
    </button>
  </div>
);

export const GlassSlider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  valueLabel?: string;
  onChange: (val: number) => void;
}> = ({ label, value, min, max, step = 1, valueLabel, onChange }) => (
  <div className="space-y-2">
    <div className="flex items-center justify-between text-xs">
      <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
        {label}
      </span>
      <span className="font-mono-num" style={{ color: 'var(--text-muted)' }}>
        {valueLabel ?? value}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full h-2 rounded-full appearance-none cursor-pointer"
      style={{
        accentColor: 'var(--accent)',
        backgroundColor: 'var(--bg-surface-hover)',
      }}
    />
  </div>
);

export const GlassCheckbox: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}> = ({ checked, onChange, ariaLabel }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    aria-label={ariaLabel}
    onClick={(e) => {
      e.stopPropagation();
      platformServices.haptics.impact('light');
      onChange(!checked);
    }}
    className="min-w-[44px] min-h-[44px] -m-2.5 flex items-center justify-center shrink-0 cursor-pointer"
  >
    <span
      className="w-5 h-5 rounded-full flex items-center justify-center transition-all duration-150"
      style={{
        backgroundColor: checked ? 'var(--accent)' : 'transparent',
        border: checked ? '1.5px solid var(--accent)' : '1.5px solid var(--border-strong)',
        color: 'var(--accent-fg)',
      }}
    >
      {checked && <Check className="w-3.5 h-3.5 stroke-[2.6]" />}
    </span>
  </button>
);

export const ProgressRing: React.FC<{
  progress: number; // 0..1
  size?: number;
  strokeWidth?: number;
  children?: React.ReactNode;
}> = ({ progress, size = 84, strokeWidth = 6, children }) => {
  const clamped = Math.max(0, Math.min(1, progress));
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped);
  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--bg-surface-hover)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 280ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      </svg>
      {children && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          {children}
        </div>
      )}
    </div>
  );
};

/**
 * Wheel-style iOS scrollable time picker returning minutes from midnight (0..1439).
 */
export const WheelTimePicker: React.FC<{
  valueMinutes: number;
  onChange: (minutes: number) => void;
  label?: string;
}> = ({ valueMinutes, onChange, label }) => {
  const safe = ((Math.round(valueMinutes) % 1440) + 1440) % 1440;
  const hour24 = Math.floor(safe / 60);
  const minute = safe % 60;
  const snappedMin = Math.floor(minute / 5) * 5;

  const hours = Array.from({ length: 24 }, (_, i) => i);
  const mins = Array.from({ length: 12 }, (_, i) => i * 5);

  return (
    <div className="space-y-1.5">
      {label && (
        <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          {label}
        </label>
      )}
      <div className="grid grid-cols-2 gap-2 p-2 rounded-2xl surface-subtle border border-[var(--border-hairline)]">
        <div className="h-28 overflow-y-auto snap-y snap-mandatory space-y-1 pr-1">
          {hours.map((h) => {
            const active = h === hour24;
            const suffix = h >= 12 ? 'PM' : 'AM';
            const displayH = h % 12 === 0 ? 12 : h % 12;
            return (
              <button
                key={h}
                type="button"
                onClick={() => onChange(h * 60 + minute)}
                className="w-full snap-center py-1.5 px-2 rounded-lg text-xs font-mono-num transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'transparent',
                  color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                }}
              >
                {String(displayH).padStart(2, '0')} {suffix}
              </button>
            );
          })}
        </div>
        <div className="h-28 overflow-y-auto snap-y snap-mandatory space-y-1 pr-1">
          {mins.map((m) => {
            const active = m === snappedMin;
            return (
              <button
                key={m}
                type="button"
                onClick={() => onChange(hour24 * 60 + m)}
                className="w-full snap-center py-1.5 px-2 rounded-lg text-xs font-mono-num transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'transparent',
                  color: active ? 'var(--accent-fg)' : 'var(--text-secondary)',
                }}
              >
                :{String(m).padStart(2, '0')}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}> = ({ icon, title, description, actionLabel, onAction, secondaryLabel, onSecondary }) => (
  <div className="surface-card rounded-2xl p-8 text-center flex flex-col items-center justify-center max-w-lg mx-auto">
    <div
      className="w-12 h-12 rounded-2xl surface-subtle flex items-center justify-center mb-4"
      style={{ color: 'var(--text-secondary)' }}
    >
      {icon}
    </div>
    <h3 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
      {title}
    </h3>
    <p className="text-sm mt-1.5 max-w-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
      {description}
    </p>
    {(actionLabel || secondaryLabel) && (
      <div className="flex flex-wrap items-center justify-center gap-2.5 mt-5">
        {actionLabel && onAction && (
          <GlassButton variant="primary" onClick={onAction}>
            {actionLabel}
          </GlassButton>
        )}
        {secondaryLabel && onSecondary && (
          <GlassButton variant="subtle" onClick={onSecondary}>
            {secondaryLabel}
          </GlassButton>
        )}
      </div>
    )}
  </div>
);
