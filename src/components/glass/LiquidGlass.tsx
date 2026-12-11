import React, { useRef } from 'react';
import { useThemeStore } from '../../store/themeStore';

export interface LiquidGlassProps extends React.HTMLAttributes<HTMLDivElement> {
  as?: 'div' | 'nav' | 'header' | 'aside' | 'section';
  interactive?: boolean;
  refraction?: boolean;
  rounded?: 'md' | 'lg' | 'xl' | '2xl' | '3xl' | 'full';
  tint?: 'neutral' | 'accent';
  children: React.ReactNode;
}

const RADIUS_MAP: Record<NonNullable<LiquidGlassProps['rounded']>, string> = {
  md: 'rounded-xl',
  lg: 'rounded-2xl',
  xl: 'rounded-[20px]',
  '2xl': 'rounded-3xl',
  '3xl': 'rounded-[28px]',
  full: 'rounded-full',
};

/**
 * Hidden SVG displacement refraction definitions mounted once in App root.
 * Applied selectively to elevated Liquid Glass floating controls when motion & transparency are enabled.
 */
export const LiquidGlassFilterDefs: React.FC = () => (
  <svg
    aria-hidden="true"
    width="0"
    height="0"
    style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}
  >
    <defs>
      <filter id="lifeos-liquid-refract" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.012 0.018"
          numOctaves="2"
          seed="7"
          result="noise"
        />
        <feDisplacementMap
          in="SourceGraphic"
          in2="noise"
          scale="2.2"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </defs>
  </svg>
);

export const LiquidGlass: React.FC<LiquidGlassProps> = ({
  as = 'div',
  interactive = false,
  refraction = false,
  rounded = '2xl',
  tint = 'neutral',
  className = '',
  style,
  onPointerMove,
  children,
  ...rest
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const { reducedTransparency, reducedMotion } = useThemeStore((s) => s.theme);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (interactive && !reducedTransparency && !reducedMotion && ref.current) {
      const rect = ref.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      ref.current.style.setProperty('--lg-x', `${x}px`);
      ref.current.style.setProperty('--lg-y', `${y}px`);
    }
    onPointerMove?.(e);
  };

  const Component = as as React.ElementType;

  return (
    <Component
      ref={ref}
      onPointerMove={handlePointerMove}
      className={`liquid-glass-surface ${RADIUS_MAP[rounded]} ${
        interactive ? 'active:scale-[0.985]' : ''
      } ${className}`}
      style={{
        ...(tint === 'accent'
          ? {
              borderColor: 'var(--accent-border)',
              backgroundImage:
                'linear-gradient(135deg, var(--accent-soft) 0%, transparent 65%)',
            }
          : {}),
        ...(refraction && !reducedTransparency && !reducedMotion
          ? { willChange: 'transform' }
          : {}),
        ...style,
      }}
      {...rest}
    >
      {children}
    </Component>
  );
};
