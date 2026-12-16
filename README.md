# Playlife Desafios

Plataforma de desafios da Playlife Fitness Center: os clientes escolhem desafios (BlazePods, RM, ergómetros, ergathlon) e os TEF conduzem e registam os resultados.

Estado: app de treino com BlazePods a funcionar; desafios aparecem como "Em breve".

## App

https://mariote06.github.io/playlife-desafios/

1. No Android, no Chrome: ativa `chrome://flags/#enable-experimental-web-platform-features` e reinicia o Chrome. Para os pods ligarem sozinhos nas vezes seguintes, ativa também `chrome://flags/#enable-web-bluetooth-new-permissions-backend`.
2. Fecha a app oficial BlazePod (o pod só aceita 1 ligação).
3. Treino com BlazePods → **Ligar pod** uma vez por pod (o pod pisca a laranja ao ligar) → **Identificar pods** (o pod n pisca n vezes) → escolhe o exercício → **Começar**.

Da segunda vez em diante, ao abrir o Treino a app liga sozinha os pods que já conhece, cada um com o mesmo número de sempre. Pods desligados ou longe são indicados pelo número.

**Os meus exercícios**: lista guardada neste telemóvel (Começar, Editar, Duplicar, Apagar, + Novo), com 6 exemplos.
**Editor de treinos**: arrasta os pods para qualquer posição (grelha de 0,5 m) e toca num pod para escolher o que faz — Alvo, Base, Distrator (só vermelho, tocar é erro) ou Não usado —, a cor fixa e a ordem na sequência. "Usar um modelo" (leque, linha, círculo) serve de ponto de partida.

Navegação em baixo: Início · Rápido · Exercícios · Resultados · Pods.

Como acendem: um de cada vez · cor certa entre várias (a cor-alvo aparece no ecrã) · sequência (ordem à escolha) · apagar todos.
Pontuação: mais toques em tempo fixo, menor tempo para N toques, precisão (verde/vermelho). Blocos de trabalho/descanso. Duelo (azul vs laranja).

## Testes

- `npm test` — protocolo, kit, motor, duelo, esquema (Node 20+).
- `python3 -I tests/e2e/test_app.py` — app completa com Bluetooth simulado (Python Playwright + Chromium).

## Página de teste BlazePod

`blazepod-teste.html` liga a 1 BlazePod por Web Bluetooth, muda a cor e faz um teste de reação de 10 toques.

Endereço: https://mariote06.github.io/playlife-desafios/blazepod-teste.html

Requisitos:
- Chrome (Android ou PC) com `chrome://flags/#enable-experimental-web-platform-features` ativo, para ler o anúncio do pod.
- App oficial BlazePod e nRF Connect fechadas (o pod só aceita 1 ligação).

Notas do protocolo (verificadas com pods reais, 2026-12-14):
- ID de empresa 0x09D7 (Coyotta).
- Os dados de fabricante mudam sempre que o pod reinicia: a autenticação tem de ser calculada no momento da ligação.
- No Chrome em Windows os dados de fabricante chegam vazios; usar a caixa manual com o valor lido na nRF Connect.

Protocolo BLE obtido por engenharia inversa: https://github.com/sasodoma/blazepod-hacking. Projeto não afiliado à BlazePod / Play Coyotta Ltd.

## Gestão (PC) e biblioteca partilhada

- Gestão: https://mariote06.github.io/playlife-desafios/gestao.html — login; só o administrador e quem ele aprovar ("Pode editar") criam, editam e apagam jogos. Separadores: Jogos · Pessoas (só administrador) · Importar.
- App de treino (TEF): sem conta; mostra a biblioteca da Playlife, atualizada em tempo real, com cópia local para usar sem internet. Só ▶ Começar.
- Segurança: `firestore.rules` (leitura pública dos jogos; escrita só de editores aprovados; só o administrador dá permissões). Testes: `npm run test:regras` (emulador do Firestore).
- Configuração: `src/dados/config.js` (`FIREBASE`, `ADMIN_EMAIL`). Com `FIREBASE = null` a app de treino funciona como antes, com a lista de cada telemóvel.
