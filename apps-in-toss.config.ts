import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  // 앱인토스 콘솔에 등록한 appName과 똑같아야 업로드할 수 있어요.
  appName: 'makpan-air',
  permissions: [],
  navigationBar: { withBackButton: true, withHomeButton: true },
  webView: { bounces: false, pullToRefreshEnabled: false },
  webBundleDir: 'dist',
});
