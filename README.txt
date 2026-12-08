MODDCRAFT — PATCH DE MOVIMENTO / PULO / COLISÃO
Versão da simulação: 0.1-alpha.7

ARQUIVO
- sim.ts: substituir o sim.ts da raiz do projeto.

O QUE MUDA
1. Grounding: deixa de exigir que a velocidade vertical esteja quase exatamente em zero para considerar o jogador apoiado. Isso podia alternar grounded/airborne durante contatos e tornar o pulo irregular. O teste agora consulta o bloco logo abaixo dos pés e só bloqueia o grounding enquanto o jogador está claramente subindo.
2. Movimento em degraus: remove o pulo automático ao encontrar um bloco. A rotina anterior tentava saltar sem o jogador apertar espaço e colocava um cooldown de 45 ticks, o que podia provocar trancos e competir com o pulo manual. Degraus de um bloco agora exigem um pulo deliberado.
3. Colisor do jogador: desativa CCD (continuous collision detection) somente na cápsula do jogador. A velocidade máxima faz o jogador avançar cerca de 0,1–0,15 m por tick de 60 Hz, abaixo do diâmetro da cápsula, então a varredura contínua não é necessária para o movimento normal e adicionava custo nas colisões com a malha do terreno.
4. Atrito: reduz o atrito da cápsula do jogador a zero para evitar que ela fique presa/oscile contra faces verticais de blocos quando a velocidade horizontal é controlada diretamente pela simulação.
5. Mantém o colisor de terreno com RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES e mantém CCD nos itens dropados.

COMO APLICAR
1. Faça uma cópia do sim.ts atual.
2. Extraia este ZIP e substitua somente o sim.ts na raiz do projeto.
3. Reimporte/recompile a simulação no modd.io e confirme que a versão carregada mostra 0.1-alpha.7.
4. Teste caminhar em terreno plano, subir um bloco pulando, pular parado e continuar andando por pelo menos 1–2 minutos.

VERIFICAÇÃO
- A sintaxe TypeScript foi transpilada localmente sem erros de sintaxe.
- Isto não é um teste dentro do jogo publicado: não tenho uma sessão de gameplay publicada instrumentada nesta execução e não vou afirmar que o congelamento completo está resolvido sem essa confirmação.
- O patch mira causas concretas no código para os trancos de movimento e pulo; se a aba inteira ainda congelar, o próximo passo correto é medir o tempo do tick de simulação versus o tempo do renderer, em vez de fazer outra alteração aleatória.
