import json, sys, base64, re
from playwright.sync_api import sync_playwright
sys.argv += []
exec(open('bench.py').read().split("with sync_playwright")[0].split("JS = ")[0])  # reuse helpers
names = sys.argv[1].split(','); variants = sys.argv[2].split(',')
extra = json.loads(sys.argv[3]) if len(sys.argv) > 3 else {}
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(); pg.on('pageerror', lambda e: print('PAGEERR', e))
    pg.goto(URL); pg.wait_for_timeout(1200)
    for c in json.load(open('cases.json')):
        if c['name'] not in names: continue
        b64 = base64.b64encode(open(c['file'], 'rb').read()).decode()
        row = []
        for v in variants:
            r = pg.evaluate("async ([b64, v, extra]) => { const m = await import('/tools/bench/lab.ts'); return m.variant(b64, v, extra) }", [b64, v, extra])
            row.append(f"{v}={wer(c['truth'], r['text']):.0%}")
        print(f"{c['name']:16s}", '  '.join(row))
    b.close()
