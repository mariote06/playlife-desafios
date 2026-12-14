# Playlife Desafios v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web app where Playlife TEFs run BlazePod challenges with clients and record results; admin maintains a challenge catalog (all challenge types); clients see records, levels and leaderboards.

**Architecture:** Static ES-module web app (no bundler) served by GitHub Pages from `mariote06/playlife-desafios`. Firebase project `playlife-desafios` for Auth + Firestore. Pure logic (pod protocol, scoring, engine) in small modules tested with `node --test`; Bluetooth behind a `PodTransport` interface so a Capacitor transport can replace Web Bluetooth later.

**Tech Stack:** Vanilla JS (ES2022 modules), Web Bluetooth, Firebase JS SDK v11 (pinned, from gstatic CDN), Firestore security rules, Node 20 `node:test`, `@firebase/rules-unit-testing` + Firebase Emulator, Playwright (Chromium) for e2e with a mocked `navigator.bluetooth`.

**Spec:** `docs/superpowers/specs/2026-12-14-playlife-desafios-design.md`

## Global Constraints

- UI text in Portuguese (PT-PT); code, identifiers, comments and commit messages in English.
- Dates shown as YYYY-MM-DD; time zone Europe/Lisbon.
- No bundler, no framework; every runtime file is served as-is by GitHub Pages.
- Firebase project ID: `playlife-desafios`. No Google Analytics.
- Pod protocol (verified): company ID `0x09D7`; auth = `73 65 61` + CRC of the last 5 bytes of manufacturer data; UART RX `6e400002-b5a3-f393-e0a9-e50e24dcca9e`; colour char `50c912a2-4cb8-4c84-b745-0e58a0280cd6` (G,B,R[,0x01]); tap char `50c9727e-4cb8-4c84-b745-0e58a0280cd6` (state byte, u32 LE ms). Tap states: `0x00` off, `0x21` lit-stay, `0x25` lit-off.
- Auth payload must be computed at connect time from the advertisement; never stored.
- One kit of up to 6 pods, used by one TEF at a time.
- Roles: `admin`, `tef`, client. Clients never write results.
- A challenge with results (`bloqueado: true`) cannot change rules, layout, intervals or levels; only `ativo` may change. Changes create a new challenge doc with `versao + 1` and `origem` = previous id.
- Average reaction time is a statistic, never the primary score.
- Visual style: graphite background `#1f2226`, panels `#2a2e33`, accent orange `#ff7a1a` (same as the test page).

## Review Focus

1. A pod disconnects mid-attempt → the attempt stops, is marked `interrompida`, and is not saved as a valid score (test in Task 4).
2. Taps on unlit pods (`0x00`) or a second tap on an already-scored pod → ignored, never counted (Task 4).
3. Fewer pods connected than the layout needs, or the same pod picked twice → "Começar" stays disabled with the reason shown (Task 2 and Task 8).
4. Network drops while saving a result → result is queued in `localStorage` and retried; the TEF sees "por enviar (n)" and nothing is lost (Task 7).
5. Wrong PIN, another client's PIN, or a client trying to write a result / a TEF editing a locked challenge → denied by Firestore rules (Task 6).

---

## File Structure

```
index.html                 TEF/admin app shell (login + router)
cliente.html               client app shell (PIN login + views)
blazepod-teste.html        existing diagnostic page (keep)
css/app.css                shared styles
src/pods/protocol.js       pure encode/decode/auth
src/pods/transport.js      PodTransport interface + WebBluetoothTransport
src/pods/kit.js            Kit: numbered pods, colours, taps, events
src/desafios/modelo.js     challenge types, defaults, validation
src/desafios/pontuacao.js  score, level, ranking comparators
src/desafios/motor.js      attempt engine (solo + duel, intervals)
src/escaloes.js            age-group from birth year
src/dados/firebase.js      Firebase init (config constant)
src/dados/repo.js          Firestore reads/writes
src/dados/fila.js          offline result queue
src/ui/*.js                screens (one file per screen)
firestore.rules
firebase.json              emulator config only
tests/*.test.js            node:test unit tests
tests/rules.test.js        rules tests (emulator)
tests/e2e/*.spec.js        Playwright with mocked Bluetooth
tests/helpers/fakes.js     FakeTransport, FakeClock
package.json               dev deps + scripts only
```

---

### Task 1: Project scaffold and pod protocol

**Files:**
- Create: `package.json`, `src/pods/protocol.js`, `tests/protocol.test.js`, `.gitignore`

**Interfaces:**
- Produces:
  - `COMPANY_ID = 0x09D7`, `UUID = { UART_SERVICE, UART_RX, COLOR_SERVICE, COLOR_CHAR, TAP_SERVICE, TAP_CHAR }`
  - `computeAuthPayload(mfr: Uint8Array) -> Uint8Array(7)` (throws if `mfr.length < 5`)
  - `encodeColor(r, g, b, offOnTap = false) -> Uint8Array`
  - `decodeTap(view: DataView) -> { state: number, elapsedMs: number, lit: boolean }`
  - `TAP = { OFF: 0x00, LIT_STAY: 0x21, LIT_OFF: 0x25 }`

- [ ] **Step 1: Scaffold.** `package.json` with `"type": "module"`, scripts `test` = `node --test tests/*.test.js`, `test:rules`, `test:e2e`; devDependencies `@playwright/test`, `@firebase/rules-unit-testing`, `firebase-tools`. `.gitignore`: `node_modules/`, `test-results/`.

- [ ] **Step 2: Write the failing tests** (`tests/protocol.test.js`)

```js
test('auth payload matches reference vector', () => {
  const out = computeAuthPayload(Uint8Array.from([0x5A,0x01,0xDE,0xAD,0xBE,0xEF]));
  assert.deepEqual([...out], [0x73,0x65,0x61,0x03,0x48,0x60,0xB6]);
});
test('auth for real pod FD:AC (8C011437FBA1)', () => {
  assert.deepEqual([...computeAuthPayload(hex('8C011437FBA1'))], [0x73,0x65,0x61,0xA1,0x82,0x86,0xED]);
});
test('auth uses only last 5 bytes', () => {
  assert.deepEqual(computeAuthPayload(hex('AC01654AEFB9')), computeAuthPayload(hex('AD01654AEFB9')));
});
test('auth rejects short data', () => assert.throws(() => computeAuthPayload(hex('01020304'))));
test('colour is G,B,R with optional off-on-tap', () => {
  assert.deepEqual([...encodeColor(255,90,0)], [90,0,255]);
  assert.deepEqual([...encodeColor(255,0,0,true)], [0,0,255,1]);
});
test('decodeTap little-endian ms', () => {
  const t = decodeTap(dv('25A8610000000000'));
  assert.deepEqual(t, { state: 0x25, elapsedMs: 25000, lit: true });
  assert.equal(decodeTap(dv('0000000000000000')).lit, false);
});
```

- [ ] **Step 3: Run** `npm test` → FAIL (module missing).
- [ ] **Step 4: Implement `src/pods/protocol.js`** by porting the functions from `blazepod-teste.html` (already verified against 501 vectors).
- [ ] **Step 5: Run** `npm test` → PASS.
- [ ] **Step 6: Commit** `git commit -m "Add pod protocol module with tests"`

---

### Task 2: PodTransport and Kit

**Files:**
- Create: `src/pods/transport.js`, `src/pods/kit.js`, `tests/helpers/fakes.js`, `tests/kit.test.js`

**Interfaces:**
- Consumes: Task 1 protocol.
- Produces:
  - `class PodTransport` (interface): `async pickAndConnect() -> PodLink`; `PodLink = { id: string, name: string, setColor(bytes: Uint8Array): Promise<void>, onTap(cb: (tap) => void), onDisconnect(cb: () => void), disconnect(): Promise<void> }`
  - `class WebBluetoothTransport extends PodTransport` — `requestDevice({ filters:[{name:'BlazePod'}], optionalServices:[3 services], optionalManufacturerData:[0x09D7] })`, reads mfr via `watchAdvertisements` (10 s timeout), throws `Error('SEM_ANUNCIO')` if none; `pickAndConnect(manualMfr?: Uint8Array)` uses `manualMfr` when given.
  - `class FakeTransport` (tests) — `pickAndConnect()` returns fake links; `fakeLink.tap(state, ms)`, `fakeLink.drop()`, `fakeLink.writes`.
  - `class Kit(transport)`: `async addPod() -> number` (assigns next number 1..6; throws `Error('KIT_CHEIO')` at 7, `Error('POD_REPETIDO')` if same `id`), `size`, `async setColor(n, rgb:[r,g,b], {offOnTap})`, `async allOff()`, `async identify()` (pod n blinks n times in white, 300 ms on / 200 ms off), `on('tap', (n, tap) => …)`, `on('disconnect', n => …)`, `missingFor(layoutCount) -> string|null` (PT reason or null).

- [ ] **Step 1: Write failing tests** (`tests/kit.test.js`): numbering 1..n; `POD_REPETIDO`; `KIT_CHEIO`; `setColor(2,[0,255,0],{offOnTap:true})` writes `[255,0,0,1]` to pod 2 only; tap from link 3 emits `('tap', 3, {...})`; `drop()` emits `('disconnect', n)`; `missingFor(5)` with 4 pods → `'Faltam 1 pods ligados (4/5)'`, with 5 → `null`; `identify()` writes to pod 3 exactly 3 on-writes.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `transport.js`, `kit.js`, `fakes.js`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"Add PodTransport, Web Bluetooth transport and Kit"`

---

### Task 3: Challenge model, scoring, levels, age groups

**Files:**
- Create: `src/desafios/modelo.js`, `src/desafios/pontuacao.js`, `src/escaloes.js`, `tests/modelo.test.js`, `tests/pontuacao.test.js`, `tests/escaloes.test.js`

**Interfaces:**
- Produces:
  - `TIPOS = ['blazepod','forca','repeticoes','ergometro','combinado']`
  - `PONTUACOES = ['toques_tempo','tempo_n','precisao']` (BlazePod only)
  - `UNIDADES` per type: forca `kg`, repeticoes `reps`, ergometro `{modo:'tempo_distancia'|'distancia_tempo'|'calorias_tempo'}`, combinado `ms` (sum of stations)
  - `validarDesafio(d) -> string[]` (PT error messages; empty = valid)
  - `sentido(d) -> 'maior'|'menor'` (`tempo_n`, `ergometro.tempo_distancia`, `combinado` → `menor`; others `maior`)
  - `nivel(score, niveis:{bronze,prata,ouro}, sentido) -> 'ouro'|'prata'|'bronze'|null`
  - `ordenar(resultados, sentido) -> resultados` (best first; ties → earlier `data` first)
  - `relativoPeso(kg, pesoCorporal) -> number` (2 decimals)
  - `escalao(anoNascimento, anoAtual) -> 'M20'|'20-29'|'30-39'|'40-49'|'50-59'|'60+'` — **provisional bands, Claude's call, Mário to confirm**

Challenge document shape (`modelo.js` exports `novoDesafio(tipo)` with these defaults):

```js
{ nome:'', descricao:'', tipo, versao:1, origem:null, ativo:true, bloqueado:false,
  criterios:'',
  niveis:{ bronze:null, prata:null, ouro:null },
  blazepod: { pontuacao:'toques_tempo', nToques:20, corAlvo:[0,255,0], corDistrator:[255,0,0],
              ratioDistrator:0.3, distratorMs:1500,
              disposicao:{ pods:[{n:1,x:0,y:0}], distanciaM:3 },
              intervalos:{ blocos:1, trabalhoS:30, descansoS:0 } },
  manual: { unidade:null, modo:null, alvo:null, estacoes:[] } }
```

- [ ] **Step 1: Write failing tests:** `validarDesafio` returns `'Nome obrigatório'`; blazepod with 7 pods → `'Máximo 6 pods'`; duplicate pod numbers → `'Números de pod repetidos'`; `tempo_n` with `blocos>1` → `'Tempo para N toques usa 1 bloco'`; levels not monotonic (for `maior`: bronze<prata<ouro; for `menor`: bronze>prata>ouro) → `'Níveis fora de ordem'`. `nivel(25,{bronze:15,prata:20,ouro:25},'maior') === 'ouro'`; `nivel(14,…) === null`; `nivel(9000,{bronze:12000,prata:10000,ouro:9000},'menor') === 'ouro'`. `ordenar` tie-break by date. `escalao(2008,2026)==='M20'`, `escalao(2006,2026)==='20-29'`, `escalao(1966,2026)==='60+'`. `relativoPeso(100,80)===1.25`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"Add challenge model, scoring rules and age groups"`

---

### Task 4: Attempt engine (solo)

**Files:**
- Create: `src/desafios/motor.js`, `tests/motor.test.js`; extend `tests/helpers/fakes.js` with `FakeClock` (`now()`, `setTimeout`, `clearTimeout`, `advance(ms)`) and `FakeKit` (records colours, `tap(n, state, ms)`, `drop(n)`).

**Interfaces:**
- Consumes: Kit API (Task 2), `modelo`/`pontuacao` (Task 3).
- Produces: `class Motor({ kit, desafio, clock = realClock, rng = Math.random })`
  - `on('estado', ({fase:'contagem'|'trabalho'|'descanso'|'fim', bloco, restanteMs}) => …)`, `on('toque', {n, ms, acerto}) => …`
  - `async iniciar() -> Promise<Tentativa>`; `parar()` → resolves with `estado:'interrompida'`
  - `Tentativa = { estado:'concluida'|'interrompida', pontuacao:number, blocos:[{pontuacao, toques, erros}], toques:[{n, ms, acerto, t}], erros:number, mediaMs:number|null }`
- Rules: 3 s countdown (`contagem`); lights one random layout pod ≠ previous with `offOnTap:true`; a tap counts only if `tap.lit` and `n` is the currently lit target; `toques_tempo` score = hits; `tempo_n` score = ms from block start to Nth hit (cap 120 000 ms → `interrompida`); `precisao`: each light is a distractor with probability `ratioDistrator`, distractor auto-switches after `distratorMs`, tapping it = error, score = hits − errors (min 0); during `descanso` all pods off; pod disconnect → `parar()` with `interrompida`.

- [ ] **Step 1: Write failing tests:** with FakeClock + seeded rng: `toques_tempo` 1×30 s, 12 valid taps → `pontuacao 12`; tap with state `0x00` ignored; tap on non-lit pod ignored; same pod never lit twice in a row; `tempo_n` N=5, taps at +500 ms each → `pontuacao 2500`; `precisao` 4 hits 1 distractor tap → `pontuacao 3, erros 1`; 3×10 s/5 s: per-block scores summed, all-off written during rest; `kit.drop(2)` mid-block → `estado 'interrompida'`; `mediaMs` = mean of hit `ms`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `"Add solo attempt engine"`

---

### Task 5: Duel mode

**Files:**
- Modify: `src/desafios/motor.js`; Test: `tests/motor-duelo.test.js`

**Interfaces:**
- Produces: `new Motor({ kit, desafio, duelo: { cores: [[0,120,255],[255,90,0]] } })`; `Tentativa.duelo = { pontuacoes:[a,b], vencedor: 0|1|null }`.
- Rules: only `toques_tempo` allowed (`validarDuelo(desafio) -> string|null`, `'Duelo só com "mais toques em tempo fixo"'`); layout needs ≥ 3 pods; each player always has one pod lit in their colour, never the same pod; a tap is credited to the player whose colour the pod showed; tie → `vencedor null`.

- [ ] **Step 1: Failing tests:** both players lit on distinct pods at all times; taps credited by colour; tie → null; `validarDuelo` rejects `tempo_n` and 2-pod layouts.
- [ ] **Step 2–4:** run FAIL → implement → PASS.
- [ ] **Step 5: Commit** `"Add duel mode to engine"`

---

### Task 6: Firebase setup and security rules

**Files:**
- Create: `firestore.rules`, `firebase.json` (emulators: firestore 8080, auth 9099), `tests/rules.test.js`, `src/dados/firebase.js`

**Manual steps for Mário (Firebase console, project `playlife-desafios`):**
1. Build → Firestore Database → Create (region `eur3`, production mode).
2. Build → Authentication → enable **Email/Password** and **Anonymous**.
3. Project settings → Your apps → Web (`</>`) → register "Playlife Desafios" → copy `firebaseConfig` into `src/dados/firebase.js`.
4. Authentication → Users → add his admin user; Firestore → create `staff/{his uid}` = `{nome:'Mário Teixeira', papel:'admin'}` (bootstrap, once).
5. Authentication → Settings → Authorized domains → add `mariote06.github.io`.

**Collections:**
- `staff/{uid}`: `{nome, papel:'admin'|'tef', ativo}`
- `clientes/{id}`: `{nome, sexo:'M'|'F', anoNascimento, criadoPor, criadoEm}`
- `clientesPin/{id}`: `{pin}` (6 digits) — readable by nobody
- `ligacoes/{uid}`: `{cliente, pin}` — anonymous client session ↔ client
- `desafios/{id}`: shape from Task 3
- `resultados/{id}`: `{cliente, desafio, versao, modo:'solo'|'duelo', adversario, pontuacao, blocos, toques, erros, mediaMs, pesoCorporal, tef, data, dispositivo, estado}`

**Rule decisions:** staff = `exists(staff/uid) && ativo`; admin writes `desafios`, `staff`; staff writes `clientes`, `clientesPin`, `resultados` (create only, `tef == auth.uid`, `estado == 'concluida'`); `desafios` update by staff limited to `bloqueado:false→true`; when `resource.data.bloqueado`, only `ativo` may change; `ligacoes/{uid}` create only if `request.resource.data.pin == get(clientesPin/cliente).data.pin`, no update; clients read `desafios`, all `resultados` (leaderboards) and `clientes` names; nobody reads `clientesPin`.

- [ ] **Step 1: Failing rules tests** (`tests/rules.test.js`, emulator): anonymous user creates `ligacoes` with correct PIN → allowed; wrong PIN → denied; client creates `resultados` → denied; TEF creates result with `tef` ≠ own uid → denied; TEF updates `nome` of locked challenge → denied; admin sets `ativo:false` on locked challenge → allowed; anyone reads `clientesPin` → denied.
- [ ] **Step 2: Run** `npm run test:rules` (`firebase emulators:exec --only firestore "node --test tests/rules.test.js"`) → FAIL.
- [ ] **Step 3: Write `firestore.rules`.** **Step 4: Run** → PASS.
- [ ] **Step 5: Mário deploys rules:** paste `firestore.rules` in console → Firestore → Rules → Publish (no CLI secrets needed).
- [ ] **Step 6: Commit** `"Add Firestore rules with emulator tests"`

---

### Task 7: Data layer and offline queue

**Files:**
- Create: `src/dados/repo.js`, `src/dados/fila.js`, `tests/fila.test.js`

**Interfaces:**
- Produces (`repo.js`, all async): `entrarStaff(email, pass)`, `sair()`, `meuPerfil() -> {uid, nome, papel}|null`, `listarClientes()`, `criarCliente({nome,sexo,anoNascimento}) -> {id, pin}` (pin = 6 random digits, `crypto.getRandomValues`), `novoPin(id) -> pin`, `listarDesafios({incluirInativos})`, `guardarDesafio(d) -> id` (if `d.bloqueado` → creates new version instead), `gravarResultado(r)` (batch: result + `bloqueado:true` on challenge), `resultadosDesafio(id)`, `resultadosCliente(id)`, `entrarCliente(clienteId, pin)` (anonymous sign-in + `ligacoes`), `clienteAtual()`.
- `fila.js`: `criarFila(storage, enviar)` → `{ adicionar(r), async esvaziar() -> {enviados, restantes}, tamanho() }`; persists in `storage` key `pd-fila`; `esvaziar` stops at first failure, keeps order.

- [ ] **Step 1: Failing tests** for `fila` with in-memory storage: add 3, `enviar` fails on 2nd → `{enviados:1, restantes:2}`, order kept; survives re-creation from same storage.
- [ ] **Step 2–4:** FAIL → implement `fila.js` and `repo.js` → PASS (repo covered by e2e in Task 12).
- [ ] **Step 5: Commit** `"Add data layer and offline result queue"`

---

### Task 8: TEF app — login, clients, run a BlazePod attempt

**Files:**
- Create: `index.html`, `css/app.css`, `src/ui/router.js`, `src/ui/login.js`, `src/ui/clientes.js`, `src/ui/tentativa.js`, `src/ui/esquema.js`

**Interfaces:**
- Consumes: Kit, WebBluetoothTransport, Motor, repo, fila.
- Produces: `desenharEsquema(svgEl, disposicao, {destacar?: number})` (SVG: pods as numbered circles at `x,y` in metres, client star at origin, distance label) — reused by Task 9.

Screens (hash routes): `#/login`, `#/clientes` (list, search, "Novo cliente" shows PIN once with "Anota o PIN"), `#/tentativa` flow:
1. choose challenge (BlazePod, active) → choose client (and opponent for duel);
2. **Kit**: "Ligar pod" button per pod until `kit.size === pods needed`; `SEM_ANUNCIO` → shows manual mfr input (as in test page) and the hint to enable `chrome://flags/#enable-experimental-web-platform-features`;
3. **Montagem**: `desenharEsquema` + "Identificar pods"; "Começar" disabled while `kit.missingFor(n)` returns a reason (shown);
4. **Execução**: big countdown/remaining time, current score, block i/n; "Parar";
5. **Resultado**: score, level badge, "Novo recorde pessoal!" if best, position in leaderboard; "Guardar" → `gravarResultado` or queue; header badge "por enviar (n)" with retry.

- [ ] **Step 1: Write failing e2e** `tests/e2e/tentativa.spec.js` (mock `navigator.bluetooth` from test page `sim.py` approach, mock repo via `window.__repo` override): connect 3 pods, identify, run `toques_tempo` 1×10 s with scripted taps, result screen shows score; "Começar" disabled with 2/3 pods and text `Faltam 1 pods ligados (2/3)`.
- [ ] **Step 2: Run** `npx playwright test tests/e2e/tentativa.spec.js` → FAIL.
- [ ] **Step 3: Implement screens.** **Step 4: Run** → PASS; screenshot at 412×915 (Android phone) reviewed.
- [ ] **Step 5: Commit** `"Add TEF app: login, clients and BlazePod attempt flow"`

---

### Task 9: Admin — challenge editor, versions, staff

**Files:**
- Create: `src/ui/desafios-admin.js`, `src/ui/staff.js`; Modify: `src/ui/router.js`

Editor fields: name, description, type; criteria; levels; for `blazepod`: scoring type, N toques, distractor ratio/ms, intervals (blocos, trabalhoS, descansoS), layout editor (grid 0.5 m steps, tap to add/remove pod, max 6, distance field) with live `desenharEsquema`; for manual types: unit/mode/target, stations list for `combinado`. Save shows `validarDesafio` errors. Editing a locked challenge shows "Este desafio já tem resultados — vai ser criada a versão N+1" before saving. Staff screen: list `staff`, add TEF by uid + name (uid copied from Firebase console after creating the user), toggle `ativo`.

- [ ] **Step 1: Failing e2e** `tests/e2e/admin.spec.js`: create blazepod challenge with 5 pods → saved; 7th pod tap ignored with message `Máximo 6 pods`; editing locked challenge shows version warning and saves `versao 2` with `origem`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `"Add admin challenge editor and staff management"`

---

### Task 10: Manual results for non-BlazePod challenges

**Files:**
- Create: `src/ui/resultado-manual.js`; Modify: `src/ui/router.js`

Form by type: `forca` kg + peso corporal (kg) → stores both, shows `relativoPeso`; `repeticoes` reps; `ergometro` per `modo` (time `mm:ss.d` or metres or kcal); `combinado` one time per station → sum. Shows criteria text with a mandatory checkbox "Critérios verificados" before saving.

- [ ] **Step 1: Failing e2e:** RM supino 100 kg @ 80 kg → saved `pontuacao 100`, `pesoCorporal 80`; ergathlon 3 stations `1:30.0, 2:00.5, 1:45.2` → `pontuacao 315700`; save disabled until checkbox ticked.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `"Add manual result entry"`

---

### Task 11: Client app — PIN login, catalog, records, leaderboards

**Files:**
- Create: `cliente.html`, `src/ui/cliente/*.js`

Views: PIN login (client code + 6-digit PIN; code shown to client by TEF at creation); catalog (active challenges, with own level badge per challenge); challenge page (description, layout image, criteria, own best + history, leaderboard with filters Todos/M/F and escalão; strength shows tabs Absoluto / Relativo (kg/kg)); duel history (wins/losses per opponent). Leaderboard = best result per client per challenge version, via `ordenar`.

- [ ] **Step 1: Failing e2e** with seeded mock repo: wrong PIN → `PIN errado`; leaderboard filter F shows only F clients; one entry per client (best); relative tab orders by `relativoPeso`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** `"Add client app"`

---

### Task 12: End-to-end check, publish, Android verification

**Files:**
- Modify: `README.md` (how to run tests, Firebase setup checklist, Android flag)

- [ ] **Step 1:** `npm test && npm run test:rules && npx playwright test` → all PASS.
- [ ] **Step 2:** Push `main`; GitHub Pages serves `https://mariote06.github.io/playlife-desafios/` and `/cliente.html` (HTTP 200).
- [ ] **Step 3 (Mário, real pods, Android Chrome with flag):** log in as admin → create TEF + client + challenge "Leque 3 m" (5 pods, toques_tempo 3×30 s/20 s) → run attempt → result appears in client app leaderboard. Report Registo/screenshot if any step fails.
- [ ] **Step 4:** Commit `"Document setup and verification"`.

---

## Open items for Mário

- Age-group bands in `escalao()` are provisional: `M20`, `20-29`, `30-39`, `40-49`, `50-59`, `60+`.
- iPhone/Bluefy remains unverified; Task 2 keeps `PodTransport` swappable.
