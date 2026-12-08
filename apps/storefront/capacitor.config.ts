import type { CapacitorConfig } from '@capacitor/cli';

// Android shell for the storefront. The web build in dist/ is bundled into the app;
// API calls go to VITE_API_BASE_URL (set it to the public API URL, e.g. https://api.example.com/api/v1, before `npm run build`).
const config: CapacitorConfig = {
  appId: 'com.zolopacking.app',
  appName: 'Zolo Packing',
  webDir: 'dist',
  android: {
    // Never allow mixed http content in a release build.
    allowMixedContent: false,
  },
};

export default config;
