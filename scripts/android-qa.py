"""Inspect and exercise the QA emulator, keeping screenshots beside the test report."""
import argparse
import os
from pathlib import Path
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

sys.stdout.reconfigure(encoding='utf-8')

ROOT = Path(__file__).resolve().parents[1]
ADB = Path(os.environ['LOCALAPPDATA']) / 'Android/Sdk/platform-tools/adb.exe'
DEVICE = 'emulator-5554'

def adb(*args):
    return subprocess.check_output([str(ADB), '-s', DEVICE, *args], timeout=30)

def tree():
    for attempt in range(3):
        # A failed dump can leave the previous screen's XML behind.
        adb('shell', 'rm', '-f', '/sdcard/journal-qa.xml')
        status = adb('shell', 'uiautomator', 'dump', '/sdcard/journal-qa.xml')
        if b'dumped to:' in status:
            return ET.fromstring(adb('shell', 'cat', '/sdcard/journal-qa.xml'))
        if attempt < 2:
            time.sleep(0.5)
    raise RuntimeError('The emulator did not return a fresh accessibility tree')

def snapshot(name):
    root = tree()
    labels = [n.get('text', '') + ' ' + n.get('content-desc', '') for n in root.iter('node')]
    words = '\n'.join(labels)
    # Keep evidence even when an assertion fails, so a system overlay can be
    # distinguished from an application failure without rerunning the action.
    folder = ROOT / 'artifacts' / 'android-qa'
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f'{name}.png').write_bytes(adb('exec-out', 'screencap', '-p'))
    (folder / f'{name}.xml').write_bytes(ET.tostring(root, encoding='utf-8'))
    for expected in args.expect:
        if expected not in words:
            raise AssertionError(f'{name}: expected visible text {expected!r}')
    for absent in args.absent:
        if absent in words:
            raise AssertionError(f'{name}: unexpected visible text {absent!r}')
    if args.selected and not any(n.get('content-desc') == args.selected and n.get('selected') == 'true' for n in root.iter('node')):
        raise AssertionError(f'{name}: tab {args.selected!r} did not become selected')
    for node in root.iter('node'):
        label = node.get('text') or node.get('content-desc')
        if label and not args.brief:
            print(f"{label!r} {node.get('bounds')} clickable={node.get('clickable')}")
    if args.brief:
        print(f'{name}: PASS; screenshot and accessibility tree saved')

parser = argparse.ArgumentParser()
parser.add_argument('action', choices=['snapshot', 'tap', 'type', 'back', 'swipe', 'restart'])
parser.add_argument('value', nargs='?', default='')
parser.add_argument('--name', default='current')
parser.add_argument('--package', default='us.raw1.personaltracker')
parser.add_argument('--expect', action='append', default=[])
parser.add_argument('--absent', action='append', default=[])
parser.add_argument('--brief', action='store_true')
parser.add_argument('--selected')
parser.add_argument('--slow', action='store_true', help='Pace typing to avoid the debug build double-R reload shortcut')
args = parser.parse_args()
if args.action == 'tap':
    nodes = [n for n in tree().iter('node') if args.value in (n.get('text'), n.get('content-desc'))]
    clickable = [n for n in nodes if n.get('clickable') == 'true']
    if clickable:
        nodes = clickable
    if len(nodes) != 1:
        raise RuntimeError(f'Expected one visible control {args.value!r}, found {len(nodes)}')
    left, top, right, bottom = map(int, re.findall(r'\d+', nodes[0].get('bounds')))
    adb('shell', 'input', 'tap', str((left + right) // 2), str((top + bottom) // 2))
elif args.action == 'type':
    if args.slow:
        for letter in args.value:
            adb('shell', 'input', 'text', '%s' if letter == ' ' else letter)
            time.sleep(0.25)
    else:
        adb('shell', 'input', 'text', args.value.replace(' ', '%s'))
elif args.action == 'back':
    adb('shell', 'input', 'keyevent', '4')
elif args.action == 'swipe':
    coords = args.value.split(',')
    if len(coords) != 4 or not all(c.isdigit() for c in coords):
        raise RuntimeError('A swipe needs four observed screen coordinates')
    adb('shell', 'input', 'swipe', *coords, '400')
elif args.action == 'restart':
    adb('shell', 'am', 'force-stop', args.package)
    adb('shell', 'am', 'start', '-n', f'{args.package}/us.raw1.personaltracker.MainActivity')
if args.action != 'snapshot':
    time.sleep(1)
snapshot(args.name)
