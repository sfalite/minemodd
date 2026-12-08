MODDCRAFT — FIRST-CLICK FOCUS C13 (ALPHA 0.1.13)

Problema alvo: ao entrar no jogo, o primeiro clique no aviso inicial não ativava a entrada de teclado de modo confiável; era necessário clicar novamente no mundo ou trocar de aba.

Correção em C13:
- O aviso CLICK TO PLAY agora é somente visual (pointer-events:none), não um botão que captura o primeiro clique.
- O primeiro clique real chega ao canvas, ativando o jogo e permitindo que o navegador foque o iframe.
- O mesmo gesto também alcança o listener mousedown do canvas, que solicita pointer lock para o mouse. WASD e Espaço não dependem de pointer lock.
- Mantém a renderização suave C11, a simulação/movimentação C10 e a física existente.

Como verificar:
1. Importe o ZIP completo e recompile cliente e simulação no modd.io.
2. Confirme V0.1 ALPHA.13 e o painel FIRST-CLICK FOCUS C13.
3. Entre e clique uma única vez no mundo/aviso visual; teste WASD e Espaço sem trocar de aba nem apertar Esc.

Limitação: a alteração foi inspecionada e validada estaticamente neste ambiente; não foi possível confirmar o comportamento no jogo publicado no modd.io.
