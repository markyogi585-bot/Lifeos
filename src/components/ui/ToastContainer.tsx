import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useAppUIStore } from '../../store/appStore';
import { LiquidGlass } from '../glass/LiquidGlass';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useAppUIStore();

  return (
    <div
      aria-live="polite"
      className="fixed top-4 right-4 left-4 md:left-auto md:w-96 z-[60] flex flex-col gap-2 pointer-events-none"
    >
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
            className="pointer-events-auto"
          >
            <LiquidGlass rounded="2xl" className="px-4 py-3 flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                  {toast.title}
                </div>
                {toast.description && (
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {toast.description}
                  </div>
                )}
              </div>
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction?.();
                    dismissToast(toast.id);
                  }}
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  {toast.actionLabel}
                </button>
              )}
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="p-1 rounded-lg shrink-0 cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </LiquidGlass>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
};
