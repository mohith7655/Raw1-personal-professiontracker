const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

/**
 * Folders Metro never bundles from, kept out of its crawl and its watcher.
 *
 * Windows has no Watchman, so every `npm run web` walks all of node_modules
 * and hangs a watcher on each directory before it will serve a byte. Half of
 * node_modules is native code Metro never reads — each package's android/,
 * ios/ and the rest, and React Native's own C++ — and every APK build leaves
 * about 28,000 more files of Gradle output under node_modules/<pkg>/android/
 * build. Walking them cost most of a 20-second start, and a Gradle build
 * churning them under a running server could wedge it outright.
 *
 * Only a package's top-level native folders, never a folder of the same name
 * deeper in: expo-modules-autolinking keeps TypeScript in
 * src/platforms/android. Checked 30 Sep: nothing in these folders is
 * JavaScript the app imports. Expo's own entries — this app's android/ build
 * output, __tests__ — are kept.
 */
const nativeOnly = [
  /[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+[\\/](?:android|ios|windows|macos|apple)(?:[\\/].*)?$/,
  /[\\/]node_modules[\\/]react-native[\\/](?:React|ReactAndroid|ReactApple|ReactCommon|sdks|third-party-podspecs|gradle)(?:[\\/].*)?$/,
];

const expoBlocked = config.resolver.blockList;
config.resolver.blockList = [
  ...(Array.isArray(expoBlocked) ? expoBlocked : expoBlocked ? [expoBlocked] : []),
  ...nativeOnly,
];

module.exports = config;
