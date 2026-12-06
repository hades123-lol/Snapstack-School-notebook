import json, sys, base64, re, time
from playwright.sync_api import sync_playwright
URL = 'http://127.0.0.1:5199/'
only = sys.argv[1].split(',') if len(sys.argv) > 1 and sys.argv[1] else None
thorough = 'thorough' in sys.argv[2:]
cases = json.load(open('cases.json'))
if only: cases = [c for c in cases if c['name'] in only]

def words(s): return re.findall(r"[A-Za-z0-9']+", s.lower().replace('’', "'"))
def wer(ref, hyp):
    r, h = words(ref), words(hyp)
    d = list(range(len(h)+1))
    for i in range(1, len(r)+1):
        p, d = d, [i] + [0]*len(h)
        for j in range(1, len(h)+1):
            d[j] = min(p[j]+1, d[j-1]+1, p[j-1] + (r[i-1] != h[j-1]))
    return 1 - d[len(h)]/max(1, len(r))

JS = """
async ({b64, thorough}) => {
  const m = await import('/src/recognize.ts')
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0))
  const file = new File([bytes], 'x.jpg', {type: 'image/jpeg'})
  const t0 = performance.now()
  globalThis.__dbg = []
  globalThis.__ocrDebug = (p, q, c) => globalThis.__dbg.push({url: globalThis.__dump ? c.toDataURL('image/jpeg', .8) : '', q: Math.round(q*10)/10, conf: p.confidence, text: p.text.replace(/\\n+/g, ' | ')})
  const [r] = await m.recognizePhotos([file], {signal: new AbortController().signal, thorough, progress: () => {}})
  return {dbg: globalThis.__dbg, parts: r.parts, ms: performance.now() - t0, text: r.parts.map(p => p.text).join('\\n')}
}
"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page()
    pg.on('pageerror', lambda e: print('PAGEERR', e))
    pg.goto(URL); pg.wait_for_timeout(1500)
    tot = 0; n = 0
    for c in cases:
        b64 = base64.b64encode(open(c['file'], 'rb').read()).decode()
        pg.evaluate('globalThis.__dump = %s' % ('true' if '-img' in sys.argv else 'false'))
        res = pg.evaluate(JS, {'b64': b64, 'thorough': thorough})
        acc = wer(c['truth'], res['text'])
        styles = [x['style'] for x in res['parts']]
        tot += acc; n += 1
        print(f"{c['name']:14s} acc={acc:5.1%} {res['ms']/1000:5.1f}s  layout={styles}  want={c['layout']}")
        if '-d' in sys.argv:
            for k, d in enumerate(res['dbg']):
                if d['url']: open(f"/tmp/{c['name']}_pass{k}.jpg", 'wb').write(base64.b64decode(d['url'].split(',')[1]))
                pass
            for d in res['dbg']: print(f"     pass q={d['q']} conf={d['conf']:.0f} acc={wer(c['truth'], d['text']):.0%}")
        if '-v' in sys.argv: print('   ', res['text'].replace('\n', ' | ')[:400])
    print(f'MEAN acc={tot/n:.1%}')
    b.close()
