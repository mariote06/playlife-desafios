"""End-to-end test of the management app (gestao.html) and the shared library in the
training app, with an in-memory fake of the Firebase connection (window.__ligacaoFalsa).

Run: python3 -I tests/e2e/test_gestao.py
"""
import asyncio
import importlib.util
import pathlib
import sys

from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('base', ROOT / 'tests' / 'e2e' / 'test_app.py')
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)

FAKE = r"""
(() => {
  const S = JSON.parse(localStorage.getItem('__fake') || 'null') || {
    jogos: {}, pessoas: { ana: { email: 'ana@x.pt', nome: 'Ana', podeEditar: false } },
    contas: { 'ana@x.pt': { senha: 'segredo1', uid: 'ana' } }, sessao: null,
  };
  const gravar = () => localStorage.setItem('__fake', JSON.stringify(S));
  const ouvintesJogos = [];
  const ouvintesAuth = [];
  const listaJogos = () => Object.values(S.jogos).sort((a, b) => a.nome.localeCompare(b.nome));
  const avisar = () => ouvintesJogos.forEach((cb) => cb(JSON.parse(JSON.stringify(listaJogos()))));
  const ADMIN = 'mario@test.pt';
  const editor = () => S.sessao && (S.sessao.email === ADMIN || S.pessoas[S.sessao.uid]?.podeEditar);
  const negar = () => { const e = new Error('permission-denied'); e.code = 'permission-denied'; throw e; };
  window.__fake = S;
  window.__fakeEmpurrar = (j) => { S.jogos[j.id] = j; gravar(); avisar(); };
  window.__ligacaoFalsa = {
    adminEmail: ADMIN,
    repo: {
      jogos: {
        async listar() { return listaJogos(); },
        ouvir(cb) { ouvintesJogos.push(cb); setTimeout(() => cb(listaJogos()), 0); return () => {}; },
        async guardar(ex) { if (!editor()) negar(); S.jogos[ex.id] = JSON.parse(JSON.stringify(ex)); gravar(); avisar(); },
        async apagar(id) { if (!editor()) negar(); delete S.jogos[id]; gravar(); avisar(); },
      },
      pessoas: {
        async registar(uid, email, nome) { S.pessoas[uid] = { email, nome, podeEditar: false }; gravar(); },
        async perfil(uid) { return S.pessoas[uid] ? { uid, ...S.pessoas[uid] } : null; },
        async listar() { if (S.sessao?.email !== ADMIN) negar(); return Object.entries(S.pessoas).map(([uid, p]) => ({ uid, ...p })); },
        async definirPermissao(uid, v) { if (S.sessao?.email !== ADMIN) negar(); S.pessoas[uid].podeEditar = v; gravar(); },
      },
    },
    auth: {
      async entrar(email, senha) {
        const c = S.contas[email];
        if (!c || c.senha !== senha) { const e = new Error('x'); e.code = 'auth/invalid-credential'; throw e; }
        S.sessao = { uid: c.uid, email }; gravar(); ouvintesAuth.forEach((cb) => cb(S.sessao)); return S.sessao;
      },
      async registar(email, senha, nome) {
        if (S.contas[email]) { const e = new Error('x'); e.code = 'auth/email-already-in-use'; throw e; }
        const uid = 'u' + Object.keys(S.contas).length;
        S.contas[email] = { senha, uid };
        S.pessoas[uid] = { email, nome, podeEditar: false };
        S.sessao = { uid, email }; gravar(); ouvintesAuth.forEach((cb) => cb(S.sessao)); return S.sessao;
      },
      async sair() { S.sessao = null; gravar(); ouvintesAuth.forEach((cb) => cb(null)); },
      async recuperar() {},
      aoMudar(cb) { ouvintesAuth.push(cb); setTimeout(() => cb(S.sessao), 0); return () => {}; },
    },
  };
})();
"""


async def main():
    srv = base.serve()
    url = f'http://127.0.0.1:{srv.server_port}/'
    failures = []

    def check(name, cond, info=''):
        print(('ok   ' if cond else 'FAIL ') + name + (f'  ({info})' if info and not cond else ''))
        if not cond:
            failures.append(name)

    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1366, 'height': 860})
        await ctx.add_init_script(base.MOCK)
        await ctx.add_init_script(FAKE)
        pg = await ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))

        # --- Management app on a PC ---
        await pg.goto(url + 'gestao.html')
        await pg.wait_for_selector('#login', state='visible')
        check('management opens on the login screen', await pg.is_visible('#login'))
        check('no bottom navigation in management', not await pg.is_visible('#nav'))
        await pg.fill('#login-email', 'mario@test.pt')
        await pg.fill('#login-senha', 'segredo1')
        await pg.fill('#login-nome', 'Mário')
        await pg.click('#btn-registar')
        await pg.wait_for_selector('#treino', state='visible')
        check('admin lands on the games list', await pg.is_visible('#treino'))
        check('admin sees the People tab', await pg.is_visible('#tab-pessoas'))
        check('shared library starts empty', await pg.locator('#biblioteca .exercicio').count() == 0)

        await pg.click('#btn-novo')
        check('editor opens beside the list on a wide screen', await pg.is_visible('#editor') and await pg.is_visible('#treino'))
        await pg.fill('#nome', 'Leque Playlife')
        await pg.dispatch_event('#nome', 'change')
        await pg.click('#btn-guardar')
        await pg.wait_for_timeout(200)
        n = await pg.evaluate('Object.keys(__fake.jogos).length')
        check('saving writes to the shared library', n == 1, str(n))
        check('saved game is listed', await pg.locator('#biblioteca .exercicio', has_text='Leque Playlife').count() == 1)

        await pg.click('#tab-pessoas')
        linha = pg.locator('#pessoas-lista .pessoa', has_text='ana@x.pt')
        check('people list shows Ana without permission', await linha.count() == 1 and not await linha.locator('input').is_checked())
        await linha.locator('input').check()
        await pg.wait_for_timeout(150)
        check('admin grants Ana permission', await pg.evaluate('__fake.pessoas.ana.podeEditar') is True)

        await pg.click('#tab-importar')
        n_local = await pg.locator('#importar-lista .imp input').count()
        check('import lists this browser\'s exercises', n_local == 6, str(n_local))
        await pg.locator('#importar-lista .imp input').nth(0).check()
        await pg.locator('#importar-lista .imp input').nth(1).check()
        await pg.click('#btn-importar')
        await pg.wait_for_timeout(200)
        n = await pg.evaluate('Object.keys(__fake.jogos).length')
        check('import sends the selected exercises', n == 3, str(n))
        await pg.screenshot(path=str(ROOT / 'test-results' / 'gestao.png'))

        await pg.click('#tab-sair')
        await pg.wait_for_selector('#login', state='visible')
        # A person without permission waits for approval
        await pg.fill('#login-email', 'rui@x.pt')
        await pg.fill('#login-senha', 'segredo2')
        await pg.fill('#login-nome', 'Rui')
        await pg.click('#btn-registar')
        await pg.wait_for_selector('#login-espera', state='visible')
        check('new account waits for approval', 'administrador' in await pg.inner_text('#login-espera'))
        check('waiting account cannot see the editor list', not await pg.is_visible('#treino'))
        await pg.click('#btn-sair-espera')
        # Wrong password
        await pg.fill('#login-email', 'ana@x.pt')
        await pg.fill('#login-senha', 'errada')
        await pg.click('#btn-entrar')
        await pg.wait_for_timeout(150)
        check('wrong password message', 'Email ou senha errados' in await pg.inner_text('#login-msg'))
        # Approved editor (Ana) can edit but not manage people
        await pg.fill('#login-senha', 'segredo1')
        await pg.click('#btn-entrar')
        await pg.wait_for_selector('#treino', state='visible')
        check('approved editor reaches the games', await pg.is_visible('#treino'))
        check('editor does not see People', not await pg.is_visible('#tab-pessoas'))

        # --- Training app (TEF phone) with the shared library ---
        tef = await ctx.new_page()
        await tef.set_viewport_size({'width': 412, 'height': 915})
        tef.on('pageerror', lambda e: errors.append(str(e)))
        await tef.goto(url + 'index.html')
        await tef.click('#card-treino')
        await tef.wait_for_timeout(200)
        nomes = await tef.locator('#biblioteca .exercicio .ex-nome').all_inner_texts()
        check('TEF sees the shared games', 'Leque Playlife' in nomes and len(nomes) == 3, str(nomes))
        check('TEF cards only have Start', await tef.locator('#biblioteca .editar').count() == 0 and await tef.locator('#biblioteca .comecar').count() == 3)
        check('TEF has no new-game button', not await tef.is_visible('#btn-novo'))
        await tef.evaluate("__fakeEmpurrar({ ...JSON.parse(JSON.stringify(Object.values(__fake.jogos)[0])), id: 'novo-1', nome: 'Acabado de criar' })")
        await tef.wait_for_timeout(200)
        check('TEF list updates live', await tef.locator('#biblioteca .exercicio', has_text='Acabado de criar').count() == 1)
        await tef.screenshot(path=str(ROOT / 'test-results' / 'tef-partilhado.png'))

        check('no page errors', not errors, '; '.join(errors))
        await b.close()
    srv.shutdown()
    print(f'\n{"PASS" if not failures else "FAIL"}: {len(failures)} failure(s)')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    (ROOT / 'test-results').mkdir(exist_ok=True)
    asyncio.run(main())
