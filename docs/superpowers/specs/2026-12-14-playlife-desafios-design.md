# Playlife Desafios — desenho (v1: BlazePods no treino personalizado)

Data: 2026-12-14 · Autor do pedido: Mário Teixeira · Estado: para aprovação (perguntas do construtor respondidas)

## 1. Intenção

A Playlife quer uma plataforma de desafios que dê aos clientes motivo para voltar, repetir e melhorar (gamificação), e que mostre resultados e espírito de grupo no ginásio.
Os clientes escolhem desafios num catálogo; os TEF (técnicos de exercício físico) da sala conduzem a tentativa no seu dispositivo; o resultado vai para a conta do cliente e alimenta recordes, níveis e classificações.

A v1 foca o **treino personalizado com BlazePods**: os desafios BlazePod funcionam de ponta a ponta, com os pods controlados diretamente pela app (sem a app oficial).
Os outros tipos de desafio (força, repetições máximas, ergómetros, ergathlon) já existem no modelo de dados e no catálogo, com resultado registado à mão pelo TEF.

## 2. Objetivos

- Catálogo de desafios criado e mantido pelo administrador (Mário).
- Cliente escolhe desafios no telemóvel e vê recordes, níveis e classificações.
- TEF corre desafios BlazePod no seu telemóvel/tablet: liga os pods, mostra o esquema de montagem, identifica cada pod, conduz a tentativa e grava o resultado na conta do cliente.
- Três modos de competição sobre o mesmo desafio:
  - **Contra si próprio**: recorde pessoal e níveis bronze/prata/ouro.
  - **Contra o ginásio**: classificação por desafio, com filtros por sexo e escalão (os mesmos escalões do PlayRide, M20 em vez de Elite).
  - **Frente a frente (duelo)**: dois clientes, uma cor cada, nos mesmos pods; ganha quem pontuar mais; histórico de vitórias/derrotas.
- Resultados comparáveis: o desafio fixa regras, disposição e intervalos; quem valida fica registado.

## 3. Não-objetivos (v1)

- Ligação Bluetooth aos ergómetros (Concept2 PM5, Echo Bike FTMS, etc.). Fica para a v2; na v1 o TEF escreve o resultado.
- Classificação de duelos (ranking ELO ou similar).
- Apps de loja (App Store / Play Store).
- Qualquer integração com o PlayRide (contas, medalhas, dados).

## 4. Anti-objetivos (falha mesmo que funcione)

- Recordes que não são comparáveis (desafio alterado depois de haver resultados, disposição diferente, regras vagas).
- Resultados que o cliente consegue inserir sozinho, sem TEF.
- O TEF precisar da nRF Connect ou de colar códigos para ligar os pods.
- Pontuação que premeia jogar pelo seguro (p. ex. só tempo médio de reação).

## 5. Restrições e factos verificados

Protocolo BLE dos BlazePods (engenharia inversa: github.com/sasodoma/blazepod-hacking), verificado com os pods da Playlife a 2026-12-14:

- Anúncio: nome `BlazePod`, serviço `50c928bd-…`, dados de fabricante com ID de empresa **0x09D7 (Coyotta)**.
- Autenticação: ao ligar, escrever 7 bytes (`sea` + CRC derivado dos **últimos 5 bytes** dos dados de fabricante) na característica UART RX. Sem autenticação válida o pod desliga-se ao fim de ~10 s.
- **Os dados de fabricante mudam sempre que o pod reinicia** (8C011437FBA1 → AD01654AEFB9 no mesmo pod). O código tem de ser calculado no momento da ligação, a partir do anúncio; não pode ser guardado.
- Cor: 3 bytes G-B-R (+ `0x01` para apagar ao toque). Toque: notificação de 8 bytes com estado e milissegundos medidos pelo próprio pod.
- Um pod aceita uma só ligação de cada vez (a app oficial tem de estar fechada).

Browsers:

| Ambiente | Ler anúncio (watchAdvertisements) | Estado |
|---|---|---|
| Chrome Android + flag "Experimental Web Platform features" | Sim | Verificado (ligação automática, teste de 10 toques) |
| Bluefy (iPhone) | Assumido que sim | **Não verificado** — sem iPhone para testar |
| Chrome Windows | Não (dados de fabricante chegam vazios) | Verificado; só serve com introdução manual |

Outras restrições:
- Os TEF usam Android e iPhone.
- **Um kit de 6 pods**, usado por um TEF de cada vez (sem necessidade de separar kits).
- **Dados num projeto Firebase próprio: `playlife-desafios`** (plano Spark, sem Google Analytics). Isolado do PlayRide: regras, dados e quotas separados. Decisão do Mário (exceção à regra geral Go/Rust + PostgreSQL).
- Repositório: `mariote06/playlife-desafios`. Página de teste publicada em GitHub Pages.

## 6. Abordagens consideradas

| | Descrição | Prós | Contras |
|---|---|---|---|
| **A. App web (PWA) — escolhida** | HTML/JS, Web Bluetooth, instalável; Chrome no Android, Bluefy no iPhone | Rápida; mesmo stack do PlayRide; sem lojas | Depende de uma flag experimental do Chrome; iPhone por verificar |
| B. App de computador (Electron) | Bluetooth nativo no PC | Lê o anúncio sozinha | TEF preso a um portátil na sala |
| C. Nativa Android/iPhone | Apps de loja | Bluetooth sem limitações | Custo alto, duas plataformas, lojas |
| D. Web "embrulhada" (Capacitor) | O código de A dentro de uma app nativa com plugin BLE | Resolve o iPhone sem reescrever | Conta Apple de programador, distribuição por TestFlight/lojas |

Escolha: **A**, com a camada Bluetooth isolada atrás de uma interface (`PodTransport`) para poder passar a **D** sem mexer no resto se o Bluefy falhar ou a flag do Chrome deixar de existir.

## 7. Decisões tomadas

### Utilizadores e acessos
- **Administrador** (Mário): cria/edita desafios, níveis, TEF; vê tudo.
- **TEF**: corre desafios e grava resultados; não edita o catálogo.
- **Cliente**: vê catálogo, escolhe desafios, vê os seus resultados e as classificações; nunca grava resultados.
- **Contas de cliente próprias desta app** (PIN próprio), separadas do PlayRide. Juntar as duas num perfil único fica para mais tarde, por migração ou ponte entre projetos. *Decisão do Mário.*

### O desafio
Um desafio tem:
1. **Tipo** — `blazepod`, `forca` (kg), `repeticoes` (reps), `ergometro` (tempo para distância, ou distância/calorias em tempo fixo), `combinado` (soma de estações, p. ex. ergathlon).
2. **Pontuação** (BlazePod): *mais toques em tempo fixo*, *menor tempo para N toques*, ou *precisão go/no-go* (tocar só na cor-alvo; erros descontam). Tempo médio de reação é estatística, nunca a pontuação principal.
3. **Disposição** (BlazePod): número de pods, posições e distâncias, guardada como esquema; cada posição tem um número.
4. **Intervalos**: blocos de trabalho/descanso (p. ex. 3 × 30 s / 20 s); pontuação = soma; cada bloco guardado à parte.
5. **Níveis**: limites bronze/prata/ouro definidos pelo administrador.
6. **Critérios de validação** escritos (relevante sobretudo para força e repetições).

Um desafio com resultados não pode mudar regras, disposição ou intervalos: muda-se criando uma nova versão, com a sua classificação.

### Fluxo de uma tentativa BlazePod
1. Cliente escolhe o desafio no telemóvel (ou o TEF escolhe por ele).
2. TEF abre o desafio, escolhe o(s) cliente(s) (1 a solo, 2 em duelo).
3. TEF liga os pods (um seletor por pod, com leitura automática do anúncio).
4. Ecrã de montagem: esquema da disposição; botão *Identificar* faz cada pod piscar o seu número de posição.
5. Contagem decrescente → blocos de trabalho/descanso → resultado.
6. Resultado mostrado (pontuação, nível, recorde?, posição na classificação) e gravado na conta do cliente com o TEF que validou.

### Resultado gravado
Cliente, desafio (e versão), modo (solo/duelo, adversário), pontuação, blocos, toques (estado e ms), erros, TEF, data/hora, dispositivo.

## 8. Deixado ao construtor

- Estrutura de dados no Firebase e regras de segurança (respeitando os papéis acima).
- Ecrãs e navegação, no estilo visual do PlayRide.
- Ligação a vários pods em sequência no Web Bluetooth (um `requestDevice` por pod) e reconexão quando um cai a meio.
- Como o cliente obtém acesso (proposta: o TEF cria a ficha — nome, sexo, ano de nascimento para o escalão — e dá o PIN).
- Comportamento sem internet na sala (fila local e envio posterior, ou exigir ligação).
- Testes do protocolo (vetores de CRC já validados) e um pod simulado para testes automáticos.

## 9. Riscos

- **iPhone/Bluefy por verificar.** Mitigação: `PodTransport` isolado; plano D pronto.
- **Flag experimental do Chrome** pode mudar ou desaparecer. Mesma mitigação.
- **Protocolo não oficial**: uma atualização de firmware da BlazePod pode quebrá-lo. Manter a página de teste como diagnóstico rápido.
- Termos de utilização da BlazePod não verificados para uso comercial no ginásio.
