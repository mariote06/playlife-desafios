# Playlife Desafios

Plataforma de desafios da Playlife Fitness Center: os clientes escolhem desafios (BlazePods, RM, ergómetros, ergathlon) e os TEF conduzem e registam os resultados.

Estado: em desenho. Primeira versão focada nos desafios BlazePod para treino personalizado.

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
