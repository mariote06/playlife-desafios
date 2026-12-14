# Bases e modo de apagar — desenho

Data: 2026-12-14 · Pedido: Mário · Aprovado: 2026-12-14 ("avança")

## Decisões aprovadas
- **Bases** 0–3: os últimos pods do kit; no esquema ficam junto ao cliente, a branco. Depois de cada alvo, acendem todas as bases a branco; o cliente toca em qualquer uma para acender o alvo seguinte. O toque na base não pontua. Ecrã: "Volta à base".
- **Como apagam** os alvos: `toque` (só ao toque) · `delay` (fica aceso X s e apaga sozinho, tocado ou não) · `toque_delay` (o que vier primeiro). X entre 1 e 20 s.
- Alvo que apaga por delay sem ser tocado = **falhado** (mostrado no resultado; pontuação continua = toques certos).
- Bases com "um de cada vez" e "sequência". Modo de apagar e delay também em "cor certa".

## Decisões do Claude
- `delay` puro: o toque conta uma vez, o pod não apaga ao toque (fica até ao fim do delay).
- Sem bases no duelo; sem delay em "apagar todos".
- Com delay, um falhado também manda voltar à base.
