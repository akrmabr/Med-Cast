import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.medcast.studio',
  appName: 'MED CAST',
  webDir: 'dist',
  // Keep the web application on the existing production origin so API,
  // LiveKit token and broadcast endpoints continue to use the deployed backend.
  server: {
    url: 'https://med-cast.vercel.app',
    cleartext: false,
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
