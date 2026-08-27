const { withGradleProperties } = require('expo/config-plugins');

/**
 * Ships one set of native libraries instead of four.
 *
 * React Native's template builds every ABI it knows about and packs all of them
 * into one APK: `arm64-v8a`, `armeabi-v7a`, `x86` and `x86_64`. A phone loads
 * exactly one of those and carries the other three as dead weight — and in this
 * app they were the largest thing in the package by a wide margin, 62MB of the
 * 108MB unpacked. `libreactnative.so` alone was in there four times over.
 *
 * What is dropped, and why it is safe to drop:
 *
 * - **x86 / x86_64** — emulators and Chromebooks. No phone has ever run these,
 *   and 35MB of the APK existed to serve a device nobody is installing this on.
 * - **armeabi-v7a** — 32-bit ARM, which is to say phones older than about 2016.
 *   Every 64-bit Android device since has run `arm64-v8a`, and Play has
 *   required a 64-bit build since 2019.
 *
 * The cost of being wrong is loud rather than subtle: an APK with no matching
 * ABI refuses to install, with `INSTALL_FAILED_NO_MATCHING_ABIS`. It does not
 * install and then misbehave. If that ever appears, add the ABI back to the
 * list below and rebuild.
 *
 * Written into gradle.properties rather than the build file because that is
 * where the React Native gradle plugin reads it from, and as a plugin rather
 * than an edit because `expo prebuild` regenerates `android/` from templates
 * every time — a hand-edited property survives exactly until the next one.
 */

const KEY = 'reactNativeArchitectures';

/** Every 64-bit ARM phone, which is every phone this app will be installed on. */
const ARCHITECTURES = 'arm64-v8a';

module.exports = function withArm64Only(config) {
  return withGradleProperties(config, (cfg) => {
    const existing = cfg.modResults.find((item) => item.type === 'property' && item.key === KEY);
    if (existing) existing.value = ARCHITECTURES;
    else cfg.modResults.push({ type: 'property', key: KEY, value: ARCHITECTURES });
    return cfg;
  });
};
