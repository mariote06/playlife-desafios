# Bases e delay Implementation Plan
> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** home-base pods and hit/timeout/hit+timeout lights-out. **Spec:** `docs/superpowers/specs/2026-12-14-bases-e-delay-design.md`

## Global Constraints
- Fields: `bases` 0..3, `apagar` 'toque'|'delay'|'toque_delay', `delayS` 1..20. Base pods carry `base: true` in `disposicao.pods`. Base colour white [255,255,255].
- Messages: 'Bases entre 0 e 3'; 'Tem de haver pelo menos 1 pod alvo'; 'Bases só com "um de cada vez" ou "sequência"'; 'Duelo sem bases'; 'Delay entre 1 e 20 s'; 'Delay não disponível em "apagar todos"'.

## Review Focus
1. Tap on a target while waiting for the base → ignored (Task B).
2. Delay timer must be cancelled when the target is tapped in toque_delay (no false miss) (Task B).
3. Block ending while waiting for base → clean end, bases off (Task B).
4. Changing bases count in the editor regenerates the layout with bases last (Task A).
5. Old saved exercises without the new fields keep working (defaults) (Task A).

### Task A: model + layout — `modelo.js` (`APAGAR`, defaults, validation, `podsAlvo(ex)`, `podsBase(ex)`), `esquema.js` (`disposicaoPreset(tipo, n, dist, bases=0)` adds bases near the client; base pods drawn white). Tests first.
### Task B: engine — `motor.js`: base wait (`estado.fase` stays 'trabalho'; event `base` {aguardar}), delay timers, `falhados` per block and total. Tests first (`tests/motor-bases.test.js`).
### Task C: UI — editor fields `#bases`, `#apagar`, `#delayS`; "Volta à base" message; result shows Falhados. e2e first.
