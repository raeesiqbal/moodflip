'use client';

import React, { useState, useEffect } from 'react';

import dynamic from 'next/dynamic';

const InstallBanner = dynamic(() => import('./InstallBanner'), { ssr: false });

export default function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSModal, setShowIOSModal] = useState(false);
  const [settings, setSettings] = useState({
    enabled: false, // Default is OFF
    showDelay: 2000,
    bannerTitle: 'Install MoodFlip App',
    bannerSubtitle: 'Add MoodFlip to your Mobile Home Screen for instant 60-second mindset reset anywhere!',
    buttonText: 'Add to Home Screen',
  });

  useEffect(() => {
    // 1. Read admin settings
    const loadSettings = () => {
      if (typeof window !== 'undefined') {
        const saved = localStorage.getItem('moodflip_pwa_settings');
        if (saved) {
          try {
            const parsed = JSON.parse(saved);
            setSettings((prev) => ({ ...prev, ...parsed }));
            return parsed;
          } catch (e) {}
        }
        const simpleFlag = localStorage.getItem('moodflip_pwa_enabled');
        if (simpleFlag !== null) {
          const isEn = simpleFlag === 'true';
          setSettings((prev) => ({ ...prev, enabled: isEn }));
          return { enabled: isEn };
        }
      }
      return { enabled: false };
    };

    const currentSettings = loadSettings();

    // Listen to admin updates via storage event
    const handleStorage = () => {
      const updated = loadSettings();
      if (!updated.enabled) {
        setShowBanner(false);
        setShowIOSModal(false);
      }
    };
    window.addEventListener('storage', handleStorage);

    // If disabled by default, do not trigger install prompt or register timers
    if (!currentSettings.enabled) {
      return () => {
        window.removeEventListener('storage', handleStorage);
      };
    }

    // 2. Register Service Worker & Immediately Update to Bust Cache
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          reg.update();
        })
        .catch(() => {});
    }

    // 3. Check if already running in PWA / Standalone mode
    const isStandalone =
      (typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches) ||
      (typeof window !== 'undefined' && (window.navigator as any).standalone === true);

    if (isStandalone) {
      setIsInstalled(true);
      return () => {
        window.removeEventListener('storage', handleStorage);
      };
    }

    // 4. Detect iOS device
    const userAgent = typeof window !== 'undefined' ? window.navigator.userAgent : '';
    const iosDevice = /iPad|iPhone|iPod/.test(userAgent) && !(window as any).MSStream;
    setIsIOS(iosDevice);

    // 5. Android / Desktop PWA install prompt handler
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      const dismissed = localStorage.getItem('moodflip_pwa_dismissed');
      if (!dismissed && currentSettings.enabled) {
        setShowBanner(true);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);

    // 6. Automatic banner display for iOS or browsers
    const delay = currentSettings.showDelay || 2000;
    const timer = setTimeout(() => {
      const dismissed = localStorage.getItem('moodflip_pwa_dismissed');
      if (!dismissed && !isInstalled && currentSettings.enabled) {
        setShowBanner(true);
      }
    }, delay);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('storage', handleStorage);
      clearTimeout(timer);
    };
  }, [isInstalled]);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setShowBanner(false);
      }
      setDeferredPrompt(null);
    } else if (isIOS) {
      setShowIOSModal(true);
    } else {
      alert('To install MoodFlip on your device:\n\n• On Mobile: Open browser menu (⋮ or ⎋) and tap "Add to Home Screen" or "Install App".\n• On Desktop: Click the install icon in your address bar.');
    }
  };

  const handleDismiss = () => {
    setShowBanner(false);
    localStorage.setItem('moodflip_pwa_dismissed', 'true');
  };

  if (!settings.enabled || isInstalled || (!showBanner && !showIOSModal)) return null;

  return (
    <InstallBanner
      settings={settings}
      showBanner={showBanner}
      showIOSModal={showIOSModal}
      handleInstallClick={handleInstallClick}
      handleDismiss={handleDismiss}
      onCloseIOS={() => setShowIOSModal(false)}
    />
  );
}
