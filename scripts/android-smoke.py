"""Repeatable Android UI smoke test; uses only the named QA emulator."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

sys.stdout.reconfigure(encoding='utf-8')
parser = argparse.ArgumentParser()
parser.add_argument('--package', default='us.raw1.personaltracker.qa')
parser.add_argument('--launch-uri')
parser.add_argument('--offline', action='store_true')
parser.add_argument('--samples', action='store_true')
args = parser.parse_args()
if args.offline and not args.package.endswith('.qa'):
    raise RuntimeError('Offline testing is restricted to the separate QA install')

root = Path(__file__).resolve().parents[1]
adb_path = Path(os.environ['LOCALAPPDATA']) / 'Android/Sdk/platform-tools/adb.exe'
folder = root / 'artifacts/android-smoke'
folder.mkdir(parents=True, exist_ok=True)
checks = []
marker = f'QA_EMULATOR_{int(time.time())}'

def adb(*command):
    return subprocess.check_output([str(adb_path), '-s', 'emulator-5554', *command], timeout=30)

def labels():
    for attempt in range(3):
        adb('shell', 'rm', '-f', '/sdcard/journal-smoke.xml')
        status = adb('shell', 'uiautomator', 'dump', '/sdcard/journal-smoke.xml')
        if b'dumped to:' in status:
            tree = ET.fromstring(adb('shell', 'cat', '/sdcard/journal-smoke.xml'))
            return '\n'.join((n.get('text', '') + ' ' + n.get('content-desc', '')) for n in tree.iter('node'))
        if attempt < 2:
            time.sleep(0.5)
    raise RuntimeError('The emulator did not return a fresh accessibility tree')

def wait_for(text):
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        current = labels()
        if text in current:
            return current
        time.sleep(1)
    raise AssertionError(f'App never showed {text!r}')

def step(action, value='', name='', expect=(), absent=(), selected=None):
    command = [sys.executable, str(root / 'scripts/android-qa.py'), action]
    if value:
        command.append(value)
    command += ['--name', name, '--brief', '--package', args.package]
    for text in expect:
        command += ['--expect', text]
    for text in absent:
        command += ['--absent', text]
    if selected:
        command += ['--selected', selected]
    subprocess.run(command, check=True, timeout=45, cwd=root)

def launch():
    if args.launch_uri:
        adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.VIEW', '-d', args.launch_uri, args.package)
    else:
        adb('shell', 'am', 'start', '-W', '-n', f'{args.package}/us.raw1.personaltracker.MainActivity')

def passed(name):
    checks.append({'test': name, 'passed': True})
    print('PASS:', name, flush=True)

def reveal(text):
    # Private questions precede templates/routines, so saved rows can be below
    # the viewport after repeated copies. Scroll the observed emulator body.
    for _ in range(10):
        if text in labels():
            return
        adb('shell', 'input', 'swipe', '660', '2540', '660', '950', '400')
    raise AssertionError(f'Could not find {text!r} in the private library')

wifi = data = stylus = None
try:
    # API 37's stylus tutorial steals input from the app. Use the normal IME
    # for this emulator-only run, then restore its previous preference below.
    stylus = adb('shell', 'settings', 'get', 'secure', 'stylus_handwriting_enabled').decode().strip()
    adb('shell', 'settings', 'put', 'secure', 'stylus_handwriting_enabled', '0')
    launch()
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        screen = labels()
        if 'Browse the public library' in screen or 'RA1 Life' in screen:
            break
        time.sleep(1)
    else:
        raise AssertionError('App did not finish opening')

    if 'Browse the public library' in screen:
        step('tap', 'Browse the public library', 'smoke-01-public')
        screen = wait_for('Public library')
        deadline = time.monotonic() + 20
        while 'Nothing shared yet' not in screen and 'Preview ' not in screen and time.monotonic() < deadline:
            time.sleep(1)
            screen = labels()
        if 'Nothing shared yet' not in screen and 'Preview ' not in screen:
            raise AssertionError('Community library did not finish loading')
        if 'could not be reached' in screen or 'needs an account' in screen:
            raise AssertionError('Community browsing failed without sign-in')
        step('snapshot', name='smoke-02-public-loaded', expect=['Public library'])
        passed('Community library opens without signing in')
        step('tap', 'Back', 'smoke-03-auth')
        step('tap', 'Continue on this device', 'smoke-04-local')
        wait_for('RA1 Life')

    if args.offline:
        wifi = adb('shell', 'settings', 'get', 'global', 'wifi_on').decode().strip()
        data = adb('shell', 'settings', 'get', 'global', 'mobile_data').decode().strip()
        adb('shell', 'svc', 'wifi', 'disable')
        adb('shell', 'svc', 'data', 'disable')

    step('tap', 'Professional', 'smoke-05-professional', expect=['Any new project ideas?'])
    step('tap', 'Any new project ideas?', 'smoke-06-focus')
    # Close the emulator's IME onboarding before injecting test text.
    step('back', name='smoke-07-keyboard')
    step('type', marker, 'smoke-08-draft', expect=[marker])
    step('tap', 'Save idea', 'smoke-09-saved', expect=[marker, 'Any new project ideas?'])
    passed('Typed entry saves and the capture field clears' + (' while offline' if args.offline else ''))

    adb('shell', 'am', 'force-stop', args.package)
    launch()
    screen = wait_for('RA1 Life')
    if 'Continue on this device' in screen:
        raise AssertionError('Cold startup lost the local-mode choice')
    passed('Cold startup restores local mode without a sign-in prompt')
    step('tap', 'Professional', 'smoke-10-persisted', expect=[marker])
    passed('Saved entry survives a process kill and cold restart')

    for tab in ['Personal', 'Insights', 'Timeline']:
        step('tap', tab, 'smoke-tab-' + tab.lower(), expect=['RA1 Life'], selected=tab)
    passed('Main tabs remain usable after restoring saved data')

    if args.samples:
        def public_sample(kind, title):
            slug = title.lower().replace(' ', '-')
            adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d',
                f'exp+raw1:///library/sample-{kind}-{slug}', args.package)
            wait_for('Use this in my journal')
            step('snapshot', name='sample-' + slug + '-public', expect=[title, 'RA1 samples'])
            step('tap', 'Use this in my journal', 'sample-' + slug + '-profile')
            wait_for('Use this in my journal')

        for kind, title in [('routine', 'Workday'), ('template', 'Meeting')]:
            public_sample(kind, title)
            step('tap', 'Use this in my journal', 'sample-' + kind + '-filing', expect=['Add it to yours'])
            step('tap', 'Add it to yours', 'sample-' + kind + '-added')
            step('tap', 'Private', 'sample-' + kind + '-private-open')
            reveal(title)
            step('snapshot', name='sample-' + kind + '-private', expect=[title])
            passed(f'Public {title} sample copies into the local profile')

        adb('shell', 'am', 'force-stop', args.package)
        launch()
        wait_for('RA1 Life')
        public_sample('routine', 'Workday')
        step('tap', 'Close preview', 'sample-restored-library')
        step('tap', 'Private', 'sample-restored-private-open')
        for title in ['Meeting', 'Workday']:
            reveal(title)
            step('snapshot', name='sample-restored-' + title.lower(), expect=[title])
        passed('Copied routine and template survive a cold restart')

    pid = adb('shell', 'pidof', args.package).decode().strip()
    log = adb('logcat', '-d', '--pid=' + pid, '-t', '500', 'AndroidRuntime:E', 'ReactNativeJS:E', '*:S').decode(errors='replace')
    (folder / 'runtime-errors.log').write_text(log, encoding='utf-8')
    if 'FATAL EXCEPTION' in log or 'ReactNativeJS: Error:' in log:
        raise AssertionError('Runtime errors were recorded during the smoke test')
    passed('No fatal Android or React Native errors during the tested flows')
except Exception as error:
    checks.append({'test': 'smoke completion', 'passed': False, 'error': str(error)})
    raise
finally:
    if stylus is not None:
        if stylus == 'null':
            adb('shell', 'settings', 'delete', 'secure', 'stylus_handwriting_enabled')
        else:
            adb('shell', 'settings', 'put', 'secure', 'stylus_handwriting_enabled', stylus)
    if wifi is not None:
        adb('shell', 'svc', 'wifi', 'enable' if wifi == '1' else 'disable')
    if data is not None:
        adb('shell', 'svc', 'data', 'enable' if data == '1' else 'disable')
    (folder / 'results.json').write_text(json.dumps({
        'package': args.package, 'release': not bool(args.launch_uri),
        'offline': args.offline, 'entry': marker, 'checks': checks,
    }, indent=2), encoding='utf-8')
