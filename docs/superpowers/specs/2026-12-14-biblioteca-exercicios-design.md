# Biblioteca de exercícios BlazePod — desenho

Data: 2026-12-14 · Pedido: Mário ("quero conseguir montar vários exercícios") · Aprovado: 2026-12-14

## Intenção
Os TEF montam, guardam e reutilizam vários exercícios com os pods, como na app oficial (exemplo: "5-way first step drill" — 5 pods em arco, toca no pod da cor certa).

## Decisões (aprovadas)
- **Biblioteca "Os meus exercícios"** no ecrã Treino: lista com nome, nº de pods e esquema; Começar, Editar, Duplicar, Apagar; Novo exercício; vem com exercícios exemplo.
- **Editor**: nome, descrição, disposição (nº pods, leque/linha/círculo, distância), **como acendem**, pontuação, blocos/descanso, individual ou duelo.
- **Como acendem**:
  - `um` — um pod de cada vez (o que já existe; inclui precisão verde/vermelho).
  - `cores` — todos os pods da disposição acendem em cores diferentes; a cor-alvo aparece em grande no ecrã; pod certo conta, outro pod aceso é erro; depois as cores baralham.
  - `sequencia` — acendem um a um pela ordem definida (por omissão 1→n), em ciclo.
  - `todos` — acendem todos; cada toque apaga um; quando estão todos apagados, voltam a acender.
- Guardado no telemóvel (localStorage), sem Firebase. *Nota dada ao Mário: outro TEF não vê os exercícios.*

## Decisões do Claude (a confirmar ao ler)
- Pontuação por modo: `um` → toques_tempo / tempo_n / precisao; `cores` → toques_tempo (acertos − erros, mín. 0) / tempo_n (tempo até N acertos); `sequencia` e `todos` → toques_tempo / tempo_n.
- Duelo só com `um` + toques_tempo (como hoje).
- Paleta de `cores` (até 6 pods, todas diferentes): verde, vermelho, azul, amarelo, roxo, branco.
- Exercícios exemplo: Reação 30 s; 5 direções — primeiro passo (5 pods, leque 1 m, cores); Sprint 20 toques; Sequência 1-6; Apaga tudo; Verde sim, vermelho não.
- Apagar pede confirmação no próprio botão (sem janelas do browser).

## Abordagens
Única sensata: estender o modelo de exercício e o motor existentes (já testados) e guardar uma lista em localStorage. Alternativas rejeitadas: Firebase agora (adiado pelo Mário); motor novo por modo (duplicaria contagem, blocos e duelo).
