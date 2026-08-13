const fs = require('fs');
const path = require('path');
const { withAppBuildGradle, withGradleProperties } = require('expo/config-plugins');

/**
 * Signs release builds with the project's own key instead of the debug one.
 *
 * `expo prebuild` regenerates `android/` from templates, and the template ships
 * a release build type signed with the *debug* keystore — a well-known public
 * key, so anything built that way is unshippable and, worse, silently looks
 * fine. Patching the generated file by hand works right up until the next
 * prebuild throws it away, which is exactly the kind of change that goes
 * missing without anyone noticing. As a plugin it is reapplied every time.
 *
 * ── Where the secrets live ───────────────────────────────────────────────
 * Nothing here holds a password. Both the keystore and its credentials sit in
 * `mobile/credentials/`, which is gitignored, and are read only while prebuild
 * is running. That directory is also outside `android/` so prebuild cannot
 * delete the one file that cannot be regenerated: lose the keystore and you can
 * never ship an update that upgrades an existing install.
 *
 * Expected at `mobile/credentials/signing.json`:
 *
 *   { "alias": "…", "storePassword": "…", "keyPassword": "…" }
 */

const ALIAS = 'HORIZON_KEY_ALIAS';
const STORE_PASSWORD = 'HORIZON_STORE_PASSWORD';
const KEY_PASSWORD = 'HORIZON_KEY_PASSWORD';

const CREDENTIALS = path.join('credentials', 'signing.json');
const KEYSTORE = path.join('credentials', 'release.keystore');

/** EAS sets this on every cloud build worker. */
const isEasBuild = () => process.env.EAS_BUILD === 'true';

const RELEASE_CONFIG = `
        release {
            storeFile file("\${rootProject.projectDir}/../credentials/release.keystore")
            storePassword ${STORE_PASSWORD}
            keyAlias ${ALIAS}
            keyPassword ${KEY_PASSWORD}
        }`;

/**
 * Read lazily, inside the mods, so this only runs during prebuild. Reading at
 * module scope would make a missing file break `expo export` too, and the web
 * build has no business needing an Android signing key.
 */
function readCredentials(projectRoot) {
  const file = path.join(projectRoot, CREDENTIALS);
  const keystore = path.join(projectRoot, KEYSTORE);

  if (!fs.existsSync(file) || !fs.existsSync(keystore)) {
    // On EAS the keystore is deliberately absent: `credentials/` is gitignored,
    // so it is never uploaded, and EAS signs with the key it manages itself.
    // Throwing there would fail every cloud build before it started. Locally
    // the throw stays, because a local release build that cannot find the key
    // would otherwise fall back to the template's debug one and look fine.
    if (isEasBuild()) return null;

    throw new Error(
      `withReleaseSigning: missing ${CREDENTIALS} or ${KEYSTORE}.\n` +
        'Release builds must not fall back to the debug key, so prebuild stops here.\n' +
        'Restore them from your backup, or generate a new key with:\n' +
        '  keytool -genkeypair -v -keystore credentials/release.keystore \\\n' +
        '    -alias horizon -keyalg RSA -keysize 2048 -validity 10000\n' +
        'A new key cannot upgrade an app installed with the old one.',
    );
  }

  const { alias, storePassword, keyPassword } = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!alias || !storePassword || !keyPassword) {
    throw new Error(`withReleaseSigning: ${CREDENTIALS} needs alias, storePassword, keyPassword`);
  }
  return { alias, storePassword, keyPassword };
}

/** Values go to gradle.properties, which lives in the gitignored android/. */
function withSigningProperties(config) {
  return withGradleProperties(config, (cfg) => {
    const creds = readCredentials(cfg.modRequest.projectRoot);
    if (!creds) return cfg; // EAS supplies its own; nothing to write.
    const { alias, storePassword, keyPassword } = creds;

    const set = (key, value) => {
      const existing = cfg.modResults.find((i) => i.type === 'property' && i.key === key);
      if (existing) existing.value = value;
      else cfg.modResults.push({ type: 'property', key, value });
    };

    set(ALIAS, alias);
    set(STORE_PASSWORD, storePassword);
    set(KEY_PASSWORD, keyPassword);
    return cfg;
  });
}

function withSigningConfig(config) {
  return withAppBuildGradle(config, (cfg) => {
    // Leave the gradle file alone on EAS: pointing the release build at a
    // keystore that was never uploaded would break a build EAS can otherwise
    // sign perfectly well on its own.
    if (isEasBuild() && !fs.existsSync(path.join(cfg.modRequest.projectRoot, KEYSTORE))) {
      return cfg;
    }

    let gradle = cfg.modResults.contents;

    if (!gradle.includes('signingConfigs {')) {
      throw new Error('withReleaseSigning: no signingConfigs block in app/build.gradle');
    }

    // Add the release config beside the template's debug one, once.
    if (!gradle.includes('credentials/release.keystore')) {
      gradle = gradle.replace(/(signingConfigs \{[\s\S]*?\n        \}\n)/, `$1${RELEASE_CONFIG}\n`);
    }

    // Point the release build type at it. The template wires release to the
    // debug config, which is the line this plugin exists to correct.
    gradle = gradle.replace(
      /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
      '$1signingConfig signingConfigs.release',
    );

    if (!gradle.includes('signingConfig signingConfigs.release')) {
      throw new Error('withReleaseSigning: could not point the release build at the release key');
    }

    cfg.modResults.contents = gradle;
    return cfg;
  });
}

module.exports = function withReleaseSigning(config) {
  return withSigningConfig(withSigningProperties(config));
};
