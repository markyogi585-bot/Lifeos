import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { LiquidGlass } from '../glass/LiquidGlass';
import { GlassButton } from './GlassControls';

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'md:max-w-xl',
  footer,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center p-0 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/45 backdrop-blur-[3px]"
          />

          <motion.div
            initial={{ opacity: 0, y: 36, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className={`relative z-10 w-full ${maxWidthClass} max-h-[90dvh] flex flex-col`}
          >
            <LiquidGlass
              rounded="3xl"
              className="rounded-b-none md:rounded-b-[28px] flex flex-col max-h-[90dvh] overflow-hidden"
            >
              {/* Mobile grab handle */}
              <div className="md:hidden pt-2.5 pb-1 flex justify-center shrink-0">
                <span
                  className="w-10 h-1 rounded-full"
                  style={{ backgroundColor: 'var(--border-strong)' }}
                />
              </div>

              <div
                className="flex items-start justify-between gap-4 px-5 py-4 border-b shrink-0"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                    {title}
                  </h2>
                  {subtitle && (
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {subtitle}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close dialog"
                  className="min-w-[40px] min-h-[40px] rounded-full surface-subtle flex items-center justify-center shrink-0 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 py-4 overflow-y-auto flex-1 space-y-4">{children}</div>

              {footer && (
                <div
                  className="px-5 py-3.5 border-t flex items-center justify-end gap-2.5 shrink-0 pb-[max(0.875rem,env(safe-area-inset-bottom))]"
                  style={{ borderColor: 'var(--border-hairline)' }}
                >
                  {footer}
                </div>
              )}
            </LiquidGlass>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  danger = false,
  onConfirm,
  onCancel,
}) => (
  <BottomSheet
    open={open}
    onClose={onCancel}
    title={title}
    maxWidthClass="md:max-w-md"
    footer={
      <>
        <GlassButton variant="subtle" onClick={onCancel}>
          Cancel
        </GlassButton>
        <GlassButton variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
          {confirmLabel}
        </GlassButton>
      </>
    }
  >
    <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
      {description}
    </p>
  </BottomSheet>
);
