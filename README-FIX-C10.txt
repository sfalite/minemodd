MODDCRAFT — PACOTE COMPLETO ALPHA 0.1.10 (C10)

Esse ZIP contém o projeto completo, para importar manualmente. Não altera o GitHub e não publica o jogo.

CAUSAS CONCRETAS TRATADAS

1. O painel do jogo publicado reportou SIM 20 ticks/s, enquanto a simulação estava configurada para 60 ticks/s. O pacote agora usa 20 ticks/s de ponta a ponta: simulação, `moddio.json` e passo do Rapier. Gravidade, deslocamento e temporizadores foram ajustados para manter a velocidade do jogo em tempo real.
2. A colisão do mundo era uma única malha gigante; após quebrar/colocar bloco, a simulação reconstruía o mundo inteiro em um tick. Agora a colisão é dividida em chunks 8×8 e apenas os chunks marcados como alterados são reconstruídos. Isso evita pausas longas da simulação após edições do terreno.
3. O movimento do jogador já é resolvido diretamente contra os voxels. A cápsula Rapier redundante foi removida para impedir contatos do solver que poderiam corrigir a posição do jogador; o corpo cinemático sem collider continua disponível para o fingerprint/prediction. A colisão de blocos e a prevenção de sobreposição entre jogadores continuam na simulação voxel.
4. Entrada inicial: o botão `CLICK TO PLAY` recebe o gesto real que dá foco ao iframe; quando um evento de teclado chega ao jogo antes disso, a primeira tecla de movimento/Space também remove a sobreposição. O código não tenta mais forçar foco em loop durante a inicialização, o que os navegadores podem ignorar em iframes sandboxed.
5. Mantidos a renderização por frame, o painel de FPS e a suavização das pequenas correções visuais.

COMO APLICAR
- Faça uma cópia de segurança do projeto atual.
- Importe/substitua o projeto inteiro usando as pastas `client/` e `npm/` do ZIP.
- Recompile/reimporte simulação e cliente no modd.io. Confirme `V0.1 ALPHA.10` e o painel `MOTION/FREEZE FIX C10`.
- Clique em `CLICK TO PLAY` uma vez ao entrar se o navegador não tiver dado foco ao iframe; depois teste WASD e Space, incluindo caminhada contínua e quebra/colocação de blocos. Não deve ser necessário trocar de aba para reativar os controles.

VALIDAÇÃO
- Verificada a integridade do ZIP e a sintaxe dos arquivos TypeScript/JSON.
- Testes isolados verificam movimento e pulo sobre a grade de voxels em 20 ticks/s, atualização de colisão por chunk e ausência de rebuild global ao editar um bloco.
- Limitação: não foi possível acionar a suite oficial `moddio test` nesta execução porque a instalação de dependências não terminou sem acesso ao registry, nem confirmar o comportamento dentro do editor autenticado após essa alteração. Não afirmar sucesso no jogo publicado sem o teste real.
