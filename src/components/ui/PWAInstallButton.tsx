import React, { useState } from 'react';
import { Download, Share, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { GlassButton } from './GlassControls';
import { BottomSheet } from './BottomSheet';
import { LiquidGlass } from '../glass/LiquidGlass';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <GlassButton
        variant="primary"
        size={compact ? 'sm' : 'md'}
        icon={<Download className="w-4 h-4" />}
        onClick={() => void install()}
      >
        Install LifeOS
      </GlassButton>
    );
  }

  if (isIOS) {
    return (
      <>
        <GlassButton
          variant="glass"
          size={compact ? 'sm' : 'md'}
          icon={<Share className="w-4 h-4" />}
          onClick={() => setShowIOSGuide(true)}
        >
          Install on iOS
        </GlassButton>
        <BottomSheet
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Install LifeOS on iPhone or iPad"
          maxWidthClass="md:max-w-sm"
          footer={
            <GlassButton variant="primary" onClick={() => setShowIOSGuide(false)}>
              Done
            </GlassButton>
          }
        >
          <ol className="space-y-3 text-sm" style={{ color: 'var(--text-secondary)' }}>
            <li>1. Tap the Share button in Safari&apos;s toolbar.</li>
            <li>2. Scroll down and select Add to Home Screen.</li>
            <li>3. Tap Add to launch LifeOS in standalone fullscreen mode.</li>
          </ol>
        </BottomSheet>
      </>
    );
  }

  return null;
};

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-24 lg:bottom-5 left-4 z-40">
      <LiquidGlass rounded="xl" className="px-3.5 py-2 flex items-center gap-2 text-xs font-medium">
        <WifiOff className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--status-warning)' }} />
        <span style={{ color: 'var(--text-primary)' }}>Offline — changes save locally</span>
      </LiquidGlass>
    </div>
  );
};
