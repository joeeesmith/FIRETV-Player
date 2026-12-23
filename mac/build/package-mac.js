// Packages Halo Play.app for macOS. Test credentials are never bundled.
//   node build/package-mac.js [arm64|x64|universal]
// With SIGN_IDENTITY set it is signed; with ASC_KEY_FILE as well, Apple notarises it (see .github/workflows/mac.yml).
const { packager } = require('@electron/packager');
const path = require('path'), env = process.env, ent = path.join(__dirname, 'entitlements.plist');
(async () => {
  for (const arch of (process.argv[2] || 'arm64').split(',')) {
    const out = await packager({
      dir: path.join(__dirname, '..'), out: path.join(__dirname, '..', 'dist'), overwrite: true,
      platform: 'darwin', arch, name: 'Halo Play', executableName: 'Halo Play',
      appBundleId: 'com.iptvplayer.mac', appCategoryType: 'public.app-category.entertainment',
      icon: path.join(__dirname, 'icon.icns'), asar: true, prune: true,
      ignore: [/^\/dist/, /^\/release/, /^\/test/, /^\/build/, /LocalTestConfig.*\.json$/, /^\/\.git/, /node_modules\/(hls\.js|mpegts\.js|@electron|electron)\b/],
      extendInfo: {
        NSAppTransportSecurity: { NSAllowsArbitraryLoads: true },
        LSMinimumSystemVersion: '12.0',
        NSHumanReadableCopyright: 'Halo Play is a media player only. No content included.',
      },
      osxSign: env.SIGN_IDENTITY ? { identity: env.SIGN_IDENTITY, optionsForFile: () => ({ hardenedRuntime: true, entitlements: ent }) } : undefined,
      osxNotarize: env.ASC_KEY_FILE ? { appleApiKey: env.ASC_KEY_FILE, appleApiKeyId: env.ASC_KEY_ID, appleApiIssuer: env.ASC_ISSUER_ID } : undefined,
    });
    console.log('Packaged:', out.join(', '));
  }
})().catch((e) => { console.error(e); process.exit(1); });
