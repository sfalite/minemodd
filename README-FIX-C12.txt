MODDCRAFT — INPUT FOCUS C12 (ALPHA 0.1.12) — SUPERSEDIDO

Tentativa anterior: esta versão não resolveu o problema segundo o teste do usuário. Use a C13; nela o aviso inicial deixa o primeiro clique chegar diretamente ao canvas.

O que mudou:
- O início do jogo agora é tratado no pointerdown, antes do navegador transferir o foco para o botão temporário.
- O primeiro gesto só ativa o jogo e foca o canvas; não tenta capturar o mouse no mesmo instante.
- Um clique posterior no mundo ainda pode ativar a captura do mouse para olhar ao redor.
- O canvas recupera o foco quando o iframe retorna ao foco, quando a página é exibida e depois de sair do pointer lock com Esc.
- Mantém o render suave C11 e a simulação/movimentação C10, sem alterações na física.

Como verificar:
1. Importe o ZIP completo e recompile cliente e simulação no modd.io.
2. Confirme no cabeçalho V0.1 ALPHA.12 e no painel INPUT FOCUS C12.
3. Entre no jogo e tente WASD e Espaço sem trocar de aba e sem usar Esc.

Esta tentativa foi supersedida pela C13 e não deve ser tratada como corrigida.
