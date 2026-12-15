"""End-to-end test of the training app with a simulated Web Bluetooth.

Run: python3 -I tests/e2e/test_app.py   (needs Python Playwright with Chromium)
Serves the repo over http://localhost so ES modules load.
"""
import asyncio
import functools
import http.server
import pathlib
import sys
import threading

from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]

MOCK = r"""
(() => {
  const COMPANY = 0x09D7;
  window.__devices = [];
  window.__noAds = false;
  window.__writes = [];
  let seq = 0;
  window.__requests = 0;
  const known = () => JSON.parse(localStorage.getItem('__known') || '[]');
  function makeDevice(fixedIdx) {
    const idx = fixedIdx ?? seq++;
    const dev = { id: 'dev-' + idx, name: 'BlazePod', lit: false, offOnTap: false, _l: {}, idx,
      addEventListener(t, f) { (this._l[t] ||= []).push(f); },
      removeEventListener(t, f) { this._l[t] = (this._l[t] || []).filter((x) => x !== f); },
      fire(t, ev) { (this._l[t] || []).forEach((f) => f(ev)); },
      async watchAdvertisements() {
        if (window.__noAds || (window.__offline || []).includes(idx)) return;
        setTimeout(() => this.fire('advertisementreceived', { manufacturerData: new Map([[COMPANY,
          new DataView(new Uint8Array([0xAC, 0x01, 0x65, 0x4A, 0xEF, 0xB9 + idx]).buffer)]]) }), 50);
      },
    };
    const tapChar = { _l: [], addEventListener(t, f) { this._l.push(f); }, async startNotifications() {} };
    const chars = {
      '6e400002-b5a3-f393-e0a9-e50e24dcca9e': { async writeValueWithResponse(v) { window.__writes.push(['auth', idx, [...v]]); } },
      '50c912a2-4cb8-4c84-b745-0e58a0280cd6': { async writeValueWithoutResponse(v) {
        const b = [...v]; window.__writes.push(['color', idx, b]);
        dev.lit = b[0] + b[1] + b[2] > 0; dev.offOnTap = b[3] === 1; dev.color = b.slice(0, 3); } },
      '50c9727e-4cb8-4c84-b745-0e58a0280cd6': tapChar,
    };
    dev.gatt = { connected: false,
      async connect() { this.connected = true; return { getPrimaryService: async () => ({ getCharacteristic: async (c) => chars[c] }) }; },
      disconnect() { this.connected = false; dev.fire('gattserverdisconnected', {}); } };
    dev.tap = (ms = 300) => {
      const b = new Uint8Array(8); b[0] = dev.lit ? (dev.offOnTap ? 0x25 : 0x21) : 0x00;
      new DataView(b.buffer).setUint32(1, ms, true);
      if (dev.lit && dev.offOnTap) dev.lit = false;
      tapChar._l.forEach((f) => f({ target: { value: new DataView(b.buffer) } }));
    };
    window.__devices.push(dev);
    return dev;
  }
  window.__bips = [];
  window.AudioContext = class {
    constructor() { this.currentTime = 0; this.destination = {}; }
    resume() { return Promise.resolve(); }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (d) => d }; }
    createOscillator() {
      const o = { type: '', frequency: { value: 0 }, connect: (g) => g, start: () => window.__bips.push(o.frequency.value), stop() {} };
      return o;
    }
  };
  navigator.bluetooth = {
    requestDevice: async () => {
      window.__requests++;
      const d = makeDevice();
      localStorage.setItem('__known', JSON.stringify([...new Set([...known(), d.idx])]));
      return d;
    },
    getDevices: async () => known().map((i) => makeDevice(i)),
  };
  seq = Math.max(0, ...known().map((i) => i + 1));
  // GBR: green target = [255,0,0] in pod byte order
  window.__tapTarget = () => { const d = window.__devices.find((x) => x.gatt.connected && x.lit && x.color.join() === '255,0,0'); if (d) { d.tap(280); return true; } return false; };
})();
"""


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    handler = functools.partial(Quiet, directory=str(ROOT))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


async def main():
    srv = serve()
    base = f'http://127.0.0.1:{srv.server_port}/index.html'
    failures = []

    def check(name, cond, info=''):
        print(('ok   ' if cond else 'FAIL ') + name + (f'  ({info})' if info and not cond else ''))
        if not cond:
            failures.append(name)

    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={'width': 412, 'height': 915})
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        await pg.add_init_script(MOCK)
        await pg.goto(base)

        # Home: training card + "Em breve" challenge cards
        check('home shows training card', await pg.is_visible('#card-treino'))
        n_soon = await pg.locator('.card.em-breve').count()
        check('home shows >= 10 coming-soon cards', n_soon >= 10, str(n_soon))
        await pg.locator('.card.em-breve').first.click()
        check('coming-soon card does not navigate', await pg.is_visible('#inicio'))

        await pg.click('#card-treino')
        check('training screen opens', await pg.is_visible('#treino'))
        n_ex = await pg.locator('#biblioteca .exercicio').count()
        check('six example exercises listed', n_ex == 6, str(n_ex))
        ex = lambda i: f'#biblioteca .exercicio[data-id="{i}"]'

        async def editar(i, campos):
            await pg.click(ex(i) + ' .editar')
            await pg.wait_for_selector('#editor', state='visible')
            for sel, val in campos:
                if sel in ('#modo', '#pontuacao', '#nPods', '#preset', '#acendimento'):
                    await pg.select_option(sel, val)
                else:
                    await pg.fill(sel, val)
                    await pg.dispatch_event(sel, 'change')
            await pg.click('#btn-guardar')
            await pg.wait_for_selector('#treino', state='visible')

        await pg.click(ex('exemplo-reacao') + ' .comecar')
        check('start blocked without pods', 'Faltam 3 pods ligados (0/3)' in await pg.inner_text('#lista-msg'))
        check('still on training screen', await pg.is_visible('#treino'))

        await pg.click('#nav [data-ecra="pods"]')
        for _ in range(3):
            await pg.click('#btn-ligar')
            await pg.wait_for_timeout(300)
        check('kit chip shows 3/6', (await pg.inner_text('#kit-chip-txt')) == '3/6')
        check('3 pods listed', await pg.locator('#lista-pods .pod').count() == 3)
        auth = await pg.evaluate("__writes.filter(w => w[0]==='auth').length")
        check('auth written to each pod', auth == 3, str(auth))
        await pg.click('#nav [data-ecra="treino"]')

        # Edit an example to 5 s and run it, tapping the lit target every 250 ms
        await editar('exemplo-reacao', [('#trabalhoS', '5')])
        check('edited exercise shows 5 s', '5 s' in await pg.inner_text(ex('exemplo-reacao')))
        await pg.click(ex('exemplo-reacao') + ' .comecar')
        check('execution screen', await pg.is_visible('#execucao'))
        hits = 0
        for _ in range(40):
            await pg.wait_for_timeout(250)
            if await pg.is_visible('#resultado'):
                break
            if await pg.evaluate('__tapTarget()'):
                hits += 1
        await pg.wait_for_selector('#resultado', state='visible', timeout=10000)
        score = int(await pg.inner_text('#res-pontuacao'))
        check('score equals hits made', score == hits and hits > 0, f'score={score} hits={hits}')
        check('state concluded', 'Concluída' in await pg.inner_text('#res-estado'))
        await pg.wait_for_timeout(100)
        bips = await pg.evaluate('__bips')
        check('countdown beeps 3-2-1', bips.count(880) == 3, str(bips))
        check('start beep', bips.count(1320) == 1, str(bips))
        check('almost-over beeps in last 3 s', bips.count(988) == 3, str(bips))
        check('end beep', bips.count(440) == 1, str(bips))
        await pg.screenshot(path=str(ROOT / 'test-results' / 'resultado.png'), full_page=True)

        # Interrupted attempt: pod 2 disconnects; sound switched off meanwhile
        await pg.evaluate('__bips.length = 0')
        await pg.click('#btn-repetir')
        await pg.click('#btn-som')
        check('sound toggle shows off', 'desligado' in await pg.inner_text('#btn-som'))
        await pg.wait_for_timeout(4000)
        await pg.evaluate('__devices[1].gatt.disconnect()')
        await pg.wait_for_selector('#resultado', state='visible', timeout=5000)
        check('interrupted state shown', 'Interrompida' in await pg.inner_text('#res-estado'))
        check('reason names pod 2', 'Pod 2 desligou-se' in await pg.inner_text('#res-estado'))
        check('no beeps after sound off', await pg.evaluate('__bips.filter(f => f !== 880).length') == 0, str(await pg.evaluate('__bips')))

        # Reconnect into slot 2 via manual data when ads are unavailable
        await pg.click('#btn-config')
        await pg.evaluate('window.__noAds = true')
        await pg.click('#nav [data-ecra="pods"]')
        await pg.click('#btn-ligar')
        await pg.wait_for_selector('#manual', state='visible', timeout=15000)
        await pg.fill('#mfr-input', '0x09D7 0xAD01654AEFB9')
        await pg.click('#btn-manual')
        await pg.wait_for_timeout(300)
        check('manual connect fills the kit again', await pg.locator('#lista-pods .pod').count() == 3)
        nums = await pg.locator('#lista-pods .pod .num').all_inner_texts()
        check('reconnected pod takes number 2', sorted(nums) == ['1', '2', '3'], str(nums))
        await pg.evaluate('window.__noAds = false')
        await pg.click('#nav [data-ecra="treino"]')

        # Duel on the edited example
        await editar('exemplo-reacao', [('#modo', 'duelo'), ('#trabalhoS', '4')])
        await pg.click(ex('exemplo-reacao') + ' .comecar')
        await pg.wait_for_timeout(3300)
        check('duel shows blue and orange score boxes', await pg.locator('#placar .caixa.a').count() == 1 and await pg.locator('#placar .caixa.b').count() == 1)
        lit = await pg.evaluate("__devices.filter(d => d.gatt.connected && d.lit && d.offOnTap).map(d => d.color.join())")
        check('duel lights one pod per player', sorted(lit) == ['120,255,0', '90,0,255'], str(lit))
        await pg.evaluate("__devices.find(d => d.gatt.connected && d.lit && d.color.join() === '120,255,0').tap(300)")
        await pg.wait_for_selector('#resultado', state='visible', timeout=8000)
        check('duel result names blue as winner', (await pg.inner_text('#res-pontuacao')) == '1–0' and 'Azul' in await pg.inner_text('#res-unidade'))
        await pg.click('#btn-config')

        # Editor validation: duel + tempo_n is blocked
        await pg.click(ex('exemplo-reacao') + ' .editar')
        await pg.select_option('#pontuacao', 'tempo_n')
        check('duel + tempo_n blocked', 'Duelo só com' in await pg.inner_text('#erros'))
        check('save disabled on invalid config', await pg.is_disabled('#btn-guardar'))
        check('lighting mode offers 4 options', await pg.locator('#acendimento option').count() == 4)
        await pg.select_option('#acendimento', 'todos')
        opts = await pg.locator('#pontuacao option').all_inner_texts()
        check('precision hidden outside one-at-a-time', not any('Precisão' in o for o in opts), str(opts))
        await pg.click('#btn-cancelar')

        # Colour-choice exercise with 5 pods: 3 right, 1 wrong -> 2
        await pg.click('#nav [data-ecra="pods"]')
        for _ in range(2):
            await pg.click('#btn-ligar')
            await pg.wait_for_timeout(300)
        await pg.click('#nav [data-ecra="treino"]')
        await editar('exemplo-5-direcoes', [('#trabalhoS', '6')])
        await pg.click(ex('exemplo-5-direcoes') + ' .comecar')
        await pg.wait_for_timeout(3300)
        gbr = {'Verde': '255,0,0', 'Vermelho': '0,0,255', 'Azul': '0,255,0', 'Amarelo': '200,0,255', 'Roxo': '0,255,160', 'Branco': '255,255,255'}
        check('target colour shown', await pg.is_visible('#alvo'))
        caixa = await pg.locator('#alvo').bounding_box()
        check('target colour fills >= 3/4 of the screen height', caixa and caixa['height'] >= 0.75 * 915 - 1, str(caixa))
        check('target colour spans the screen width', caixa and caixa['width'] >= 412 - 2, str(caixa))
        await pg.screenshot(path=str(ROOT / 'test-results' / 'alvo.png'))
        for i in range(4):
            nome = (await pg.inner_text('#alvo-nome')).strip()
            certo = i != 2
            js = (f"__devices.find(d => d.gatt.connected && d.lit && d.color.join() === '{gbr[nome]}')" if certo
                  else f"__devices.find(d => d.gatt.connected && d.lit && d.color.join() !== '{gbr[nome]}')")
            await pg.evaluate(js + '.tap(350)')
            await pg.wait_for_timeout(150)
        await pg.wait_for_selector('#resultado', state='visible', timeout=10000)
        check('colour-choice score = right - wrong', await pg.inner_text('#res-pontuacao') == '2', await pg.inner_text('#res-pontuacao'))
        await pg.screenshot(path=str(ROOT / 'test-results' / 'cores.png'))
        await pg.click('#btn-config')

        # Stroop: word says the target, background shows another colour
        rgb_css = {'Verde': 'rgb(0, 255, 0)', 'Vermelho': 'rgb(255, 0, 0)', 'Azul': 'rgb(0, 0, 255)', 'Amarelo': 'rgb(255, 200, 0)', 'Roxo': 'rgb(160, 0, 255)', 'Branco': 'rgb(255, 255, 255)'}
        await pg.click(ex('exemplo-5-direcoes') + ' .editar')
        check('stroop option visible for colour choice', await pg.is_visible('#stroop'))
        await pg.select_option('#stroop', 'palavra')
        await pg.click('#btn-guardar')
        await pg.wait_for_selector('#treino', state='visible')
        await pg.click(ex('exemplo-5-direcoes') + ' .comecar')
        await pg.wait_for_timeout(3300)
        certos = 0
        for i in range(3):
            nome = (await pg.inner_text('#alvo-nome')).strip()
            fundo = await pg.evaluate("getComputedStyle(document.getElementById('alvo')).backgroundColor")
            check(f'stroop round {i}: background differs from the word', fundo != rgb_css[nome], f'{nome} / {fundo}')
            await pg.evaluate(f"__devices.find(d => d.gatt.connected && d.lit && d.color.join() === '{gbr[nome]}').tap(350)")
            certos += 1
            await pg.wait_for_timeout(150)
        await pg.screenshot(path=str(ROOT / 'test-results' / 'stroop.png'))
        await pg.wait_for_selector('#resultado', state='visible', timeout=10000)
        check('stroop: tapping the written colour scores', await pg.inner_text('#res-pontuacao') == str(certos), await pg.inner_text('#res-pontuacao'))
        await pg.click('#btn-config')
        await pg.click(ex('exemplo-5-direcoes') + ' .editar')
        await pg.select_option('#acendimento', 'um')
        check('stroop hidden outside colour choice', not await pg.is_visible('#stroop'))
        await pg.click('#btn-cancelar')

        # Bases: 2 targets + 1 base; after a target the client must tap the base
        await pg.click('#btn-novo')
        await pg.fill('#nome', 'Base e volta')
        await pg.click('details.modelo summary')
        await pg.select_option('#nPods', '2')
        await pg.select_option('#bases', '1')
        await pg.click('#btn-modelo')
        await pg.fill('#trabalhoS', '6')
        await pg.dispatch_event('#trabalhoS', 'change')
        check('editor shows 3 pods with 1 base in the drawing', await pg.locator('#esquema .esq-base').count() == 1 and await pg.locator('#esquema .esq-pod').count() == 3)
        await pg.click('#btn-guardar')
        await pg.wait_for_selector('#treino', state='visible')
        item = pg.locator('#biblioteca .exercicio', has_text='Base e volta')
        check('list shows the base', '1 base' in await item.inner_text(), await item.inner_text())
        await item.locator('.comecar').click()
        await pg.wait_for_timeout(3300)
        await pg.evaluate('__tapTarget()')
        await pg.wait_for_timeout(150)
        check('back-to-base message shown', 'Volta à base' in await pg.text_content('#fase'))
        base_lit = await pg.evaluate("__devices.filter(d => d.gatt.connected && d.lit).map(d => d.color.join())")
        check('only the base is lit, in white', base_lit == ['255,255,255'], str(base_lit))
        await pg.evaluate("__devices.find(d => d.gatt.connected && d.lit && d.color.join() === '255,255,255').tap(200)")
        await pg.wait_for_timeout(150)
        check('next target lit after the base', await pg.evaluate("__devices.some(d => d.gatt.connected && d.lit && d.color.join() === '255,0,0')"))
        await pg.evaluate('__tapTarget()')
        await pg.wait_for_selector('#resultado', state='visible', timeout=10000)
        check('base taps do not score', await pg.inner_text('#res-pontuacao') == '2', await pg.inner_text('#res-pontuacao'))
        await pg.click('#btn-config')

        # Delay: hit-or-timeout 1 s, no taps -> missed targets shown
        await pg.locator('#biblioteca .exercicio', has_text='Base e volta').locator('.editar').click()
        check('delay field hidden for lights-out by tap', not await pg.is_visible('#delayS'))
        await pg.click('details.modelo summary')
        await pg.select_option('#nPods', '2')
        await pg.select_option('#bases', '0')
        await pg.click('#btn-modelo')
        await pg.select_option('#apagar', 'toque_delay')
        check('delay field shown', await pg.is_visible('#delayS'))
        await pg.fill('#delayS', '25')
        await pg.dispatch_event('#delayS', 'change')
        check('delay over 20 s rejected', 'Delay entre 1 e 20 s' in await pg.inner_text('#erros'))
        await pg.fill('#delayS', '1')
        await pg.dispatch_event('#delayS', 'change')
        await pg.fill('#trabalhoS', '4')
        await pg.dispatch_event('#trabalhoS', 'change')
        await pg.click('#btn-guardar')
        await pg.wait_for_selector('#treino', state='visible')
        await pg.locator('#biblioteca .exercicio', has_text='Base e volta').locator('.comecar').click()
        await pg.wait_for_selector('#resultado', state='visible', timeout=12000)
        falh = await pg.locator('#res-detalhe div', has_text='Falhados').locator('b').inner_text()
        check('missed targets reported', int(falh) >= 3, falh)
        await pg.click('#btn-config')

        # Search and filters
        await pg.fill('#pesquisa', 'sprint')
        nomes = await pg.locator('#biblioteca .exercicio .ex-nome').all_inner_texts()
        check('search finds by name', nomes == ['Sprint 20 toques'], str(nomes))
        await pg.fill('#pesquisa', '')
        await pg.dispatch_event('#pesquisa', 'input')
        await pg.click('#btn-filtros')
        await pg.click('#filtro-pods button[data-valor="5"]')
        pods5 = await pg.locator('#biblioteca .exercicio .ex-pods').all_inner_texts()
        check('pods filter keeps only 5-pod exercises', pods5 and all(t.endswith('5') for t in pods5), str(pods5))
        await pg.click('#filtro-pods button[data-valor=""]')

        # Quick training from the bottom bar, then the results tab lists it
        await pg.click('#nav [data-ecra="rapido"]')
        await pg.select_option('#rapido-pods', '3')
        await pg.fill('#rapido-tempo', '5')
        await pg.dispatch_event('#rapido-tempo', 'change')
        await pg.click('#btn-rapido')
        await pg.wait_for_timeout(3300)
        for _ in range(3):
            await pg.evaluate('__tapTarget()'); await pg.wait_for_timeout(300)
        await pg.wait_for_selector('#resultado', state='visible', timeout=10000)
        check('quick training result', 'Treino rápido' in await pg.inner_text('#res-estado'))
        await pg.click('#btn-inicio')
        check('home shows last result', 'Treino rápido' in await pg.inner_text('#ultimo-resultado'))
        await pg.click('#nav [data-ecra="resultados"]')
        check('results tab lists the attempt', await pg.locator('#historico .res-item', has_text='Treino rápido').count() == 1)
        await pg.screenshot(path=str(ROOT / 'test-results' / 'resultados.png'), full_page=True)
        await pg.click('#nav [data-ecra="treino"]')

        # Library: duplicate, delete with confirmation, create new
        total = await pg.locator('#biblioteca .exercicio').count()
        await pg.click(ex('exemplo-sprint') + ' .duplicar')
        check('duplicate adds a copy', await pg.locator('#biblioteca .exercicio').count() == total + 1)
        copia = pg.locator('#biblioteca .exercicio', has_text='Sprint 20 toques (cópia)')
        await copia.locator('.apagar').click()
        check('first delete click asks to confirm', 'Confirmar' in await copia.locator('.apagar').inner_text())
        await copia.locator('.apagar').click()
        check('confirmed delete removes it', await pg.locator('#biblioteca .exercicio').count() == total)
        await pg.click('#btn-novo')
        await pg.fill('#nome', 'Meu exercício')
        await pg.dispatch_event('#nome', 'change')

        # Free layout editor: add, drag, tap to set role and colour, sequence order
        await pg.click('#btn-add-pod')
        check('add pod gives 4 pods', await pg.locator('#esquema .esq-pod').count() == 4)
        check('new pod panel opens', await pg.is_visible('#pod-painel') and 'Pod 4' in await pg.inner_text('#pod-titulo'))
        circ = pg.locator('#esquema .esq-pod[data-n="4"] circle').first
        cx0 = float(await circ.get_attribute('cx'))
        box = await circ.bounding_box()
        await pg.mouse.move(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
        await pg.mouse.down()
        await pg.mouse.move(box['x'] + box['width'] / 2 + 80, box['y'] + box['height'] / 2, steps=6)
        await pg.mouse.up()
        cx1 = float(await pg.locator('#esquema .esq-pod[data-n="4"] circle').first.get_attribute('cx'))
        check('drag moves the pod right, snapped to 0.5 m', cx1 > cx0 and (cx1 * 2) == int(cx1 * 2), f'{cx0} -> {cx1}')
        await pg.locator('#esquema .esq-pod[data-n="4"]').click()
        await pg.click('#pod-papeis button[data-papel="distrator"]')
        check('distractor drawn red', await pg.locator('#esquema .esq-pod.esq-distrator').count() == 1)
        check('no fixed colour for a distractor', not await pg.is_visible('#pod-cor-bloco'))
        await pg.locator('#esquema .esq-pod[data-n="1"]').click()
        await pg.click('#pod-cores button[data-cor="Azul"]')
        fill1 = await pg.locator('#esquema .esq-pod[data-n="1"] circle').first.get_attribute('fill')
        check('fixed colour shown on the pod', fill1 == 'rgb(0,0,255)', fill1)
        await pg.locator('#esquema .esq-pod[data-n="2"]').click()
        await pg.click('#pod-papeis button[data-papel="off"]')
        check('unused pod drawn dashed', await pg.locator('#esquema .esq-pod.esq-off').count() == 1)
        await pg.screenshot(path=str(ROOT / 'test-results' / 'editor-livre.png'), full_page=True)
        await pg.click('#btn-guardar')
        check('new exercise listed', await pg.locator('#biblioteca .exercicio', has_text='Meu exercício').count() == 1)
        info = await pg.locator('#biblioteca .exercicio', has_text='Meu exercício').locator('.ex-info').inner_text()
        check('summary counts targets and the distractor', info.startswith('2 pods + 1 distrator'), info)
        await pg.reload()
        await pg.click('#card-treino')
        check('library persists after reload', await pg.locator('#biblioteca .exercicio', has_text='Meu exercício').count() == 1)
        await pg.click('#btn-novo')
        await pg.screenshot(path=str(ROOT / 'test-results' / 'editor.png'), full_page=True)
        await pg.click('#btn-cancelar')

        await pg.screenshot(path=str(ROOT / 'test-results' / 'treino.png'), full_page=True)

        # Auto-connect: after a reload, known pods reconnect with their numbers, without the chooser
        await pg.evaluate("localStorage.setItem('__known', JSON.stringify([0, 2, 3]))")
        await pg.reload()
        await pg.click('#card-treino')
        await pg.wait_for_function("document.querySelectorAll('#lista-pods .pod').length === 3", timeout=8000)
        nums = sorted(await pg.locator('#lista-pods .pod .num').all_inner_texts())
        check('known pods reconnect automatically', nums == ['1', '2', '3'], str(nums))
        check('no chooser used for known pods', await pg.evaluate('__requests') == 0)

        # A known pod that is off is skipped with a message, the others still connect
        await pg.evaluate("localStorage.setItem('__known', JSON.stringify([0, 2, 3]))")
        await pg.add_init_script("window.__offline = [2]")
        await pg.reload()
        await pg.click('#card-treino')
        await pg.wait_for_function("document.getElementById('kit-msg').textContent.includes('não respondeu')", timeout=20000)
        check('offline pod reported by its number', 'Pod 3 não respondeu' in await pg.inner_text('#kit-msg'), await pg.inner_text('#kit-msg'))
        check('other known pods connected', await pg.locator('#lista-pods .pod').count() == 2)
        check('manual box not shown in automatic mode', not await pg.is_visible('#manual'))
        check('no page errors', not errors, '; '.join(errors))
        await b.close()
    srv.shutdown()
    print(f'\n{"PASS" if not failures else "FAIL"}: {len(failures)} failure(s)')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    (ROOT / 'test-results').mkdir(exist_ok=True)
    asyncio.run(main())
