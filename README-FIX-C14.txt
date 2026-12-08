MODDCRAFT — MULTIPLAYER STABILITY C14 (ALPHA 0.1.14)

Este é o pacote completo do projeto para importação manual. Não altera o GitHub nem publica o jogo.

O que mudou nesta versão
- A movimentação continua colidindo com os blocos, mas deixa de bloquear o movimento contra outros jogadores. Essa dependência entre as posições de vários clientes pode divergir durante previsão/rollback; os pontos de spawn continuam separados. Jogadores agora podem atravessar uns aos outros.
- O cliente usa o callback `game.onFrame` do modd.io diretamente, pois ele já fornece frames interpolados a cada frame de tela. Foi removida a segunda fila `requestAnimationFrame` adicionada na C11.
- Correções de posição grandes são suavizadas em vez de causar um snap instantâneo. Um respawn explicitamente anunciado continua podendo reposicionar instantaneamente.
- O painel exibe `MP STABILITY C14`, ping, lead e um resumo do contador de desync quando a API `game.inspect()` está disponível.
- Mantém a correção de foco C13, a renderização Three.js, a colisão com voxels e os itens físicos.

Como aplicar e verificar
1. Faça uma cópia da versão atual do projeto.
2. Extraia e importe o ZIP completo; recompile o cliente e a simulação.
3. Confira `V0.1 ALPHA.14` e `MP STABILITY C14`.
4. Em dois clientes, caminhem cruzando-se e em direções opostas; também testem pular, parar e reiniciar o movimento.
5. Observem as linhas `NET PING`, `LEAD` e `DESYNC` no painel.

Validação local
- Sintaxe TypeScript e integridade do ZIP verificadas; marcadores de versão e alterações importantes validados estaticamente.
- Não foi possível testar partidas publicadas no modd.io nesta execução. A confirmação final precisa ser feita no multiplayer real.

Limitação conhecida
A versão C14 desativa a colisão física entre jogadores para evitar divergências de predição; a colisão dos jogadores com blocos do mundo continua ativa.
