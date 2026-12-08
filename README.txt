MODDCRAFT — CORREÇÃO DE INÍCIO, ENTRADA E MOVIMENTO VISUAL (B7)

Este é um overlay do projeto `sfalite/minemodd`. Não modifica o GitHub e não publica o jogo.

Arquivos incluídos
- `client/main.ts`: correção da entrada/foco e do caminho de renderização.
- `sim.ts`: a simulação voxel `0.1-alpha.8` usada no pacote anterior, incluída para manter o conjunto coerente; não foi alterada nesta correção.

O que foi corrigido em `client/main.ts`
1. Remove a variável `gameActivated` que fazia o callback de entrada devolver movimento, pulo e ações zerados até um evento de ativação. No iframe do modd.io, essa condição podia ficar falsa até o navegador recuperar o foco.
2. Remove o bloqueio “CLICK TO RESUME” após a troca de abas. Ao voltar para a aba, limpa somente teclas/botões presos e tenta devolver o foco ao canvas; não bloqueia a movimentação.
3. Remove a segunda fila de snapshots e o segundo loop de desenho. A API do modd.io chama `game.onFrame` a cada frame visual e já fornece estado interpolado. Agora o renderer desenha diretamente esse estado uma única vez por callback, sem adicionar uma camada extra de atraso/interpolação.
4. Mantém a medição real por `requestAnimationFrame`. O painel deve mostrar `INPUT/RENDER FIX B7`, para confirmar que o cliente reimportado está sendo executado.

Como aplicar
1. Faça uma cópia de segurança.
2. Extraia o ZIP na raiz do projeto.
3. Substitua `client/main.ts` e `sim.ts` pelos arquivos incluídos.
4. Reimporte/recompile o cliente e a simulação no modd.io, confirme que o painel mostra `INPUT/RENDER FIX B7` e teste WASD/Space imediatamente ao entrar.

Verificações feitas aqui
- Transpilação TypeScript de `client/main.ts`: zero erros de sintaxe reportados.
- Verificações de texto: não restam os bloqueios `gameActivated`/`CLICK TO RESUME`, não há o segundo loop de renderização e o renderer recebe diretamente o frame interpolado do SDK.
- A lógica de movimento voxel da simulação incluída passou em um teste isolado com 12.000 ticks, 100 solicitações de pulo e bloqueio de parede sem atravessamento.

Limitação
Não consegui executar o editor autenticado do modd.io nem validar ao vivo a movimentação publicada. O teste de 12.000 ticks é isolado e não substitui um teste multiplayer real. Este pacote visa diretamente os dois defeitos de cliente que identifiquei — entrada bloqueada por ativação e renderização interpolada duas vezes —, mas ainda é necessário confirmar o comportamento dentro do jogo.
