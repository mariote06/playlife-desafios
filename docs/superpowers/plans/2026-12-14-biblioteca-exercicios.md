# Biblioteca de exercícios Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Save/edit/reuse several BlazePod exercises with four lighting modes.
**Architecture:** Extend `modelo.js` (fields, validation, examples, library storage), `motor.js` (modes), and the training UI.
**Tech Stack:** as v1 (vanilla ES modules, node:test, Python Playwright e2e).
**Spec:** `docs/superpowers/specs/2026-12-14-biblioteca-exercicios-design.md`

## Global Constraints
- UI PT-PT; code/comments/commits English. Storage key `pd-biblioteca` (array of exercises). Max 6 pods.
- Palette for `cores` (name, rgb): Verde [0,255,0], Vermelho [255,0,0], Azul [0,0,255], Amarelo [255,200,0], Roxo [160,0,255], Branco [255,255,255].

## Review Focus
1. Corrupt/old localStorage → library falls back to examples, no crash (Task A).
2. Deleting the last exercise → empty list with "Novo exercício" still usable (Task C).
3. Editing pods count below a `sequencia` order's numbers → order resets to 1..n (Task A).
4. In `cores`, a tap on an unlit pod or after the round changed → ignored (Task B).
5. Duel selected with a non-`um` mode → blocked with message (Task A).

### Task A: model, validation, library storage
**Files:** Modify `src/desafios/modelo.js`; Create `src/desafios/biblioteca.js`; Tests `tests/modelo.test.js`, `tests/biblioteca.test.js`
**Produces:** `ACENDIMENTOS` (labels), `PALETA`, `novoExercicio()` adds `id`, `descricao:''`, `acendimento:'um'`, `sequencia:null`; `pontuacoesPermitidas(acendimento) -> string[]`; `ordemSequencia(ex) -> number[]` (valid custom order else 1..n); `validarExercicio` adds `'Pontuação não disponível neste modo'`, `'Cores precisa de pelo menos 2 pods'`; `validarDuelo` (moved here) adds `'Duelo só com "um de cada vez"'`. `criarBiblioteca(storage)` → `{ listar(), obter(id), guardar(ex) -> id, duplicar(id) -> id, apagar(id) }`; seeds `EXEMPLOS` (6) when storage empty or unreadable.
- [ ] Failing tests → implement → pass → commit.

### Task B: engine modes
**Files:** Modify `src/desafios/motor.js`; Test `tests/motor-modos.test.js`
**Produces:** `estado`/`toque` events unchanged; new event `alvo` `{ cor:[r,g,b], nome }` in `cores` mode.
- `cores`: each round sets every layout pod to a distinct palette colour (shuffled, `offOnTap:false`), picks target among them; tap on target pod → hit, other lit pod → error; new round after any counted tap.
- `sequencia`: lights `ordemSequencia` in a loop, one at a time.
- `todos`: lights all in `corAlvo` with `offOnTap:true`; each tapped lit pod → hit; when none left, relight all.
- [ ] Failing tests (cores hit/error/reshuffle/ignore stale; sequencia order loop; todos relight; tempo_n works in each) → implement → pass → commit.

### Task C: UI — library and editor
**Files:** Modify `index.html`, `css/app.css`, `src/ui/app.js`; Test `tests/e2e/test_app.py`
- Treino screen: kit panel + list `#biblioteca` of `.exercicio` items (name, pods, mode; buttons Começar/Editar/Duplicar/Apagar→"Confirmar?"); `#btn-novo`.
- Editor screen `#editor`: existing fields + `#nome`, `#descricao`, `#acendimento`, `#ordem` (sequencia, e.g. "1 3 2 4"); `#btn-guardar`; pontuação options filtered by mode.
- Execution: `#alvo` big colour swatch + name in `cores` mode.
- [ ] Failing e2e (6 examples listed; create/edit/duplicate/delete; run "5 direções" with correct/wrong taps → score = hits − errors; persists after reload) → implement → pass → commit, merge, publish.
