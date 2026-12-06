from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(); pg.on('pageerror', lambda e: print('ERR', e)); pg.on('console', lambda m: print('LOG', m.text) if m.type=='error' else None)
    pg.goto('http://127.0.0.1:5199/'); pg.wait_for_timeout(800)
    print(pg.evaluate("""async () => {
      const m = await import('/src/spell.ts'); const t0 = performance.now(); const s = await m.loadSpeller(); const load = performance.now() - t0
      const tests = [['photosyrnthesis',60],['chlorophyl',55],['rnitochondria',50],['activitles',60],['hel1o',50],['Pilipinas',50],['kaya',40],['recieve',50],['H2O',40],['cel1',45],['enerqy',55],['proteins',90],['NASA',50],['velocitv',58]]
      const t1 = performance.now()
      const out = tests.map(([w,c]) => w + '→' + (m.repairWord(s, w, c) ?? '·'))
      return {load: Math.round(load), repairMs: Math.round(performance.now()-t1), out}
    }"""))
    b.close()
