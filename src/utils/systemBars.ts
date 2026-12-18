import { Capacitor, registerPlugin } from '@capacitor/core';

interface SystemBarsPluginInterface {
  sync(options: {
    statusBarColor: string;
    isLightStatusBar: boolean;
    isLightNavBar: boolean;
  }): Promise<void>;
}

const SystemBarsPlugin = registerPlugin<SystemBarsPluginInterface>('SystemBars');

export async function syncSystemBars(options: {
  color: string;
  isLightContent: boolean;
}): Promise<void> {
  const { color, isLightContent } = options;

  // Keep PWA/browser meta theme-color in sync with exact page background
  if (typeof document !== 'undefined') {
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', color);
    }
    document.documentElement.style.backgroundColor = color;
    document.body.style.backgroundColor = color;
  }

  // Sync native Android status bar color & keep bottom navigation bar transparent
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    try {
      await SystemBarsPlugin.sync({
        statusBarColor: color,
        isLightStatusBar: !isLightContent,
        isLightNavBar: !isLightContent,
      });
    } catch {
      // Fallback gracefully if running older APK binary without SystemBars plugin
    }
  }
}
