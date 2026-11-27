import type { CapacitorConfig } from '@capacitor/cli';

// إعداد Capacitor: عمل محلي كامل دون أي خادم أو CDN خارجي (Offline-First)
const config: CapacitorConfig = {
  appId: 'com.omniconverter.app',
  appName: 'أومني كونفرتر',
  webDir: 'dist',
  android: {
    allowMixedContent: false,
  },
};

export default config;
