import json, sys, base64
from playwright.sync_api import sync_playwright
name, var = sys.argv[1], sys.argv[2]
c = [c for c in json.load(open('cases.json')) if c['name']==name][0]
b64 = base64.b64encode(open(c['file'],'rb').read()).decode()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(); pg.goto('http://127.0.0.1:5199/'); pg.wait_for_timeout(1000)
    r = pg.evaluate("async ([b64, v]) => { const m = await import('/tools/bench/lab.ts'); return m.variant(b64, v) }", [b64, var])
    open(f'/tmp/{name}_{var}.png','wb').write(base64.b64decode(r['url'].split(',')[1]))
    print(r['text'], r['conf'], r['angle'], r['dark'])
    b.close()
