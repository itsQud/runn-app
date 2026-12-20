import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'tech.holymoly.runn',
  appName: 'RUNN',
  webDir: '../dist',
  // Bundle RUNN's Vite output. Never load a remote page into the privileged WebView.
  server: {hostname:'localhost', androidScheme:'https', iosScheme:'capacitor', cleartext:false, allowNavigation:[]},
  plugins: { CapacitorHttp: {enabled:false}, CapacitorCookies: {enabled:false} },
};
export default config;
