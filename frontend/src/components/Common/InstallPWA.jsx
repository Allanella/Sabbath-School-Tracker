import React, { useEffect, useState } from 'react';
import { Download, Share, X, Smartphone, Monitor } from 'lucide-react';

const isStandaloneMode = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.navigator.standalone === true;

const detectPlatform = () => {
  const ua = navigator.userAgent || '';
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  if (iOS) return 'ios';
  if (android) return 'android';
  return 'desktop';
};

const instructionsFor = (platform) => {
  if (platform === 'ios') {
    return 'Tap Share, then tap Add to Home Screen.';
  }
  if (platform === 'android') {
    return 'Tap the menu (⋮), then tap Install app or Add to Home screen.';
  }
  return 'Click Install, or use the browser menu and choose Install app / Create shortcut.';
};

const InstallPWA = () => {
  const [deferredPrompt, setDeferredPrompt] = useState(() => window.__deferredPwaPrompt || null);
  const [showInstall, setShowInstall] = useState(false);
  const [platform, setPlatform] = useState('desktop');
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const standalone = isStandaloneMode();
    setInstalled(standalone);
    setPlatform(detectPlatform());

    if (standalone) return undefined;

    const dismissed = localStorage.getItem('pwa-install-dismissed');
    const recentlyDismissed = dismissed && Date.now() - parseInt(dismissed, 10) < 3 * 24 * 60 * 60 * 1000;

    const syncPrompt = () => {
      if (window.__deferredPwaPrompt) {
        setDeferredPrompt(window.__deferredPwaPrompt);
      }
      if (!recentlyDismissed) setShowInstall(true);
    };

    const onBeforeInstall = (event) => {
      event.preventDefault();
      window.__deferredPwaPrompt = event;
      setDeferredPrompt(event);
      if (!recentlyDismissed) setShowInstall(true);
    };

    const onInstalled = () => {
      setInstalled(true);
      setShowInstall(false);
      window.__deferredPwaPrompt = null;
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('pwa-install-available', syncPrompt);
    window.addEventListener('appinstalled', onInstalled);

    // iPhone/iPad and many desktop browsers never fire beforeinstallprompt,
    // so still show clear install steps.
    const timer = setTimeout(syncPrompt, 800);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('pwa-install-available', syncPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    const promptEvent = deferredPrompt || window.__deferredPwaPrompt;
    if (promptEvent) {
      promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        setShowInstall(false);
        setInstalled(true);
      }
      window.__deferredPwaPrompt = null;
      setDeferredPrompt(null);
      return;
    }

    alert(instructionsFor(platform));
  };

  const handleDismiss = () => {
    setShowInstall(false);
    localStorage.setItem('pwa-install-dismissed', Date.now().toString());
  };

  if (installed || !showInstall) return null;

  const canNativeInstall = Boolean(deferredPrompt || window.__deferredPwaPrompt);
  const Icon = platform === 'desktop' ? Monitor : platform === 'ios' ? Share : Smartphone;

  return (
    <div className="fixed bottom-4 left-4 right-4 md:left-auto md:right-4 md:w-96 bg-white rounded-xl shadow-2xl border-2 border-indigo-500 p-4 z-[60]">
      <button
        onClick={handleDismiss}
        className="absolute top-2 right-2 text-gray-400 hover:text-gray-600"
        aria-label="Dismiss install prompt"
      >
        <X className="h-5 w-5" />
      </button>

      <div className="flex items-start space-x-4">
        <div className="flex-shrink-0">
          <div className="h-12 w-12 bg-indigo-600 rounded-lg flex items-center justify-center">
            <Icon className="h-6 w-6 text-white" />
          </div>
        </div>

        <div className="flex-1 pr-4">
          <h3 className="text-lg font-semibold text-gray-900 mb-1">Install SS Tracker</h3>
          <p className="text-sm text-gray-600 mb-3">{instructionsFor(platform)}</p>
          <button
            onClick={handleInstallClick}
            className="w-full px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition font-medium text-sm flex items-center justify-center gap-2"
          >
            <Download className="h-4 w-4" />
            {canNativeInstall ? 'Install Now' : 'Show Install Steps'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default InstallPWA;
