"""run.py <android|ios> <app file> <round name> <full|short> <new|old> [device id]: every case against the made-up server, with pictures."""
import json, os, subprocess, sys, time
plat, app, name, how, age = sys.argv[1:6]; dev = sys.argv[6] if len(sys.argv) > 6 else None
here = os.path.dirname(os.path.abspath(__file__)); tmp = os.environ['RUNNER_TEMP']; out = f'{tmp}/out/{name}'; os.makedirs(out, exist_ok=True)
log = f'{out}/server.jsonl'; faults = []
def sh(*a, t=120):
    r = subprocess.run(a, capture_output=True, text=True, errors='replace', timeout=t)
    if r.returncode: print('!', a[:6], (r.stdout + r.stderr)[-500:], flush=True)
    return r.stdout
def lines(): return [json.loads(x) for x in open(log)] if os.path.exists(log) else []
def check(ok, what): print(('ok    ' if ok else 'FAULT ') + what, flush=True); ok or faults.append(what)
def shot(n):
    p = f'{out}/{n}.png'
    if plat == 'android':
        with open(p, 'wb') as f: f.write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True).stdout)
    else: sh('xcrun', 'simctl', 'io', dev, 'screenshot', p)
def launch(**v):
    if plat == 'android':
        sh('adb', 'shell', 'am force-stop com.nutai.app'); e = ' '.join(f'--es {k} {x}' for k, x in {'PUBLIK_DEMO_PROFILE': '1', 'DO_NOT_TRACK': '1', 'PUBLIK_API_BASE_URL': 'http://127.0.0.1:8787/api/v1', **v}.items())
        sh('adb', 'shell', f'am start -W -n com.nutai.app/.MainActivity {e}')
    else:
        os.environ.update({f'SIMCTL_CHILD_{k}': '' for k in ('NUT_CASE', 'NUT_PAGE', 'NUT_ASK', 'NUT_PHOTO')})
        os.environ.update({f'SIMCTL_CHILD_{k}': x for k, x in {'PUBLIK_DEMO_PROFILE': '1', 'DO_NOT_TRACK': '1', 'PUBLIK_API_BASE_URL': 'http://127.0.0.1:8787/api/v1', **v}.items()})
        sh('xcrun', 'simctl', 'launch', '--terminate-running-process', dev, 'com.nutai.app')
def wait(f, seconds):
    end = time.time() + seconds
    while time.time() < end:
        for x in lines():
            if f(x): return x
        time.sleep(0.5)
def flow(n, steps, needed=True):
    p = f'{out}/{n}.yaml'; open(p, 'w').write('appId: com.nutai.app\n---\n' + steps)
    r = subprocess.run(['maestro', '--device', dev or 'emulator-5554', 'test', p], capture_output=True, text=True, errors='replace', cwd=out, timeout=300)
    open(f'{out}/{n}.log', 'w').write(r.stdout[-6000:] + r.stderr[-2000:])
    if needed: check(r.returncode == 0, f'{n}: the steps work'); r.returncode and shot(f'zz-{n}')
    return r.returncode == 0
def case(c, **v):
    """Starts a case. Returns the line of the request at the server, and waits for it."""
    have = len(lines()); launch(NUT_CASE=c, **v)
    x = wait(lambda l: l.get('case') == c and 'requestKB' in l and lines().index(l) >= have, 90)
    check(bool(x), f'{c} {v}: the request came: {json.dumps(x)}'); return x
def sees(n, *texts): return flow(n, ''.join(f'- extendedWaitUntil:\n    visible: {json.dumps(t)}\n    timeout: 15000\n' for t in texts))

srv = subprocess.Popen(['node', f'{here}/server.mjs', log, f'{tmp}/photos'], stdout=open(f'{out}/server.out', 'w'), stderr=subprocess.STDOUT)
pub = subprocess.Popen(['node', f'{here}/../apps/mobile/scripts/fake-publik.mjs', '8787', 'plan'], stdout=open(f'{out}/publik.out', 'w'), stderr=subprocess.STDOUT)
try:
    check(bool(wait(lambda l: l.get('ready'), 20)), 'the made-up server is up')
    if plat == 'android':
        for p in (8787, 8791, 8792): sh('adb', 'reverse', f'tcp:{p}', f'tcp:{p}')
        sh('adb', 'uninstall', 'com.nutai.app'); print(sh('adb', 'install', app, t=300)[-200:])
    else:
        sh('xcrun', 'simctl', 'uninstall', dev, 'com.nutai.app'); sh('xcrun', 'simctl', 'install', dev, app)
    launch(); flow('0-start', '- extendedWaitUntil:\n    visible: "Got It"\n    timeout: 90000\n- tapOn: "Got It"\n', needed=False); shot('0-home')
    # The question before the first photo.
    launch(NUT_CASE='good', NUT_ASK='1'); time.sleep(14); shot('1-ai-question')
    x = case('good'); time.sleep(5); shot('2-good')
    if age == 'new': check('Indonesia' in (x or {}).get('eats', ''), 'the country of the phone is in the request')
    # An answer that never comes.
    case('never'); time.sleep(2); shot('3-wait-3s'); time.sleep(7); shot('4-wait-10s'); time.sleep(16); shot('5-wait-26s')
    if age == 'new':
        flow('stop', '- tapOn: "Stop"\n- extendedWaitUntil:\n    visible: "The scan did not finish"\n    timeout: 10000\n'); shot('6-stopped')
        check(bool(wait(lambda l: l.get('case') == 'never' and 'hungUpAfterS' in l, 15)), 'Stop ends the call at the server')
    case('minute'); time.sleep(3); shot('7-minute-limit')
    if age == 'new':
        time.sleep(40); flow('again', '- tapOn: "Try again"\n'); time.sleep(5); shot('8-minute-again'); check(len([l for l in lines() if l.get('case') == 'minute' and 'requestKB' in l]) == 2, 'Try again sends the photo again')
    case('day'); time.sleep(3); shot('9-day-limit')
    case('cut'); time.sleep(6); shot('a-cut')
    for p in ('p12', 'p50', 'long'):
        x = case('good', NUT_PHOTO=p); print('PHOTO', p, json.dumps(x), flush=True)
    time.sleep(4); shot('b-long')
    if age == 'new':
        launch(NUT_PAGE='profile'); time.sleep(4)
        flow('place', '- scrollUntilVisible:\n    element: "Where you eat"\n    direction: DOWN\n    centerElement: true\n- takeScreenshot: c-profile\n- tapOn: "Indonesia"\n- waitForAnimationToEnd\n- takeScreenshot: d-profile-keyboard\n- eraseText: 20\n- inputText: "Yogyakarta, Indonesia"\n- takeScreenshot: e-profile-typed\n- pressKey: Enter\n- waitForAnimationToEnd\n- takeScreenshot: f-profile-done\n')
        x = case('good'); check('Yogyakarta' in (x or {}).get('eats', ''), 'the typed place is in the next request')
    if how == 'full':
        t = time.time(); case('never'); time.sleep(122 if age == 'new' else 243); shot('g-never-end'); print('END', wait(lambda l: l.get('case') == 'never' and 'hungUpAfterS' in l and l['at'] / 1000 > t, 5))
        if plat == 'android' and age == 'new':
            sh('adb', 'shell', 'pm clear com.nutai.app'); sh('adb', 'shell', 'cmd locale set-app-locales com.nutai.app --locales de-DE'); x = case('good'); check('Germany' in (x or {}).get('eats', ''), 'a phone in German (Germany) sends Germany')
            sh('adb', 'shell', 'cmd locale set-app-locales com.nutai.app --locales id-ID'); x = case('good'); check('Indonesia' in (x or {}).get('eats', ''), 'a phone in Indonesian sends Indonesia')
    check(not [l for l in lines() if 'error' in l], 'no error in the test page: ' + json.dumps([l for l in lines() if 'error' in l]))
finally:
    srv.terminate(); pub.terminate()
pics = sorted(f'{out}/{p}' for p in os.listdir(out) if p.endswith('.png'))
if pics: sh('python3', f'{here}/sheet.py', f'{tmp}/out/sheet-{name}.png', '230', *pics)
print('FAULTS', name, faults, flush=True); sys.exit(bool(faults))
