import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.betgistics.app',
  appName: 'Betgistics',
  webDir: 'dist',
  server: {
    // In production, the app loads from the bundled web assets.
    // For development, uncomment the url below to use live reload:
    // url: 'http://10.0.2.2:5173',
    androidScheme: 'https',
    allowNavigation: [
      'betgistics.com',
      '*.betgistics.com',
      'accounts.google.com',
      '*.google.com',
      '*.stripe.com',
    ],
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 2000,
      launchAutoHide: true,
      launchFadeOutDuration: 500,
      backgroundColor: '#7cc8f0',
      androidScaleType: 'CENTER_CROP',
      showSpinner: true,
      spinnerColor: '#101820',
      splashFullScreen: true,
      splashImmersive: true,
    },
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#7cc8f0',
    },
    Keyboard: {
      resize: 'body',
      style: 'LIGHT',
      resizeOnFullScreen: true,
    },
    Haptics: {
      enabled: true,
    },
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#7cc8f0',
    buildOptions: {
      keystorePath: 'release-key.jks',
      keystoreAlias: 'betgistics',
    },
  },
};

export default config;
