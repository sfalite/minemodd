MODDCRAFT — MOVIMENTO, PULO E SUAVIDADE (OVERLAY)

Arquivos incluídos
- sim.ts — troca a movimentação do jogador de corpo dinâmico do Rapier para um corpo cinemático, com movimento e colisão resolvidos por voxel em subpassos pequenos.
- client/main.ts — mantém o painel de diagnóstico atual, mas renderiza a cena em cada requestAnimationFrame e interpola as poses recebidas entre snapshots.

O que corrige no código
1. O solver dinâmico do Rapier não é mais a autoridade das coordenadas do jogador. Antes, o código escrevia a velocidade horizontal e depois lia a posição já corrigida pelo solver; isso podia lutar contra o terreno de triângulos e produzir trancos ou resets de posição.
2. O movimento do jogador agora é calculado em subpassos de no máximo 0,04 unidade, com verificação de espaço nos eixos separados, gravidade própria e colisão vertical. A física do Rapier continua sendo usada para os itens dropados.
3. O chão é detectado apenas pela camada logo abaixo dos pés, não pela caixa inteira do personagem; o pulo continua com buffer curto e coyote time.
4. A cena Three.js deixa de ser desenhada somente quando chega um estado do SDK. Ela passa a desenhar a cada frame do navegador, interpolando jogadores remotos e itens entre estados. A posição local recebe apenas uma pequena extrapolação, e grandes saltos entre snapshots não são interpolados através do mapa.
5. A colisão entre jogadores é mantida no código de movimento para evitar que eles atravessem uns aos outros por dependerem do solver dinâmico.

Como aplicar
1. Faça uma cópia dos arquivos atuais.
2. Extraia este ZIP na raiz do projeto, mantendo os caminhos.
3. Substitua `sim.ts` na raiz.
4. Substitua `client/main.ts`.
5. Recompile/reimporte a simulação e o cliente no modd.io; confirme que a simulação carregada indica a versão `0.1-alpha.8`.
6. Teste em área plana, saltos repetidos, bordas de terreno e perto de paredes. Não publique até testar no modo de desenvolvimento/prévia.

Validações feitas nesta cópia
- Transpilação TypeScript de `sim.ts` e `client/main.ts`: sem erros de sintaxe.
- Teste dos helpers de colisão/movimento extraídos do `sim.ts` corrigido: 12.000 ticks, 100 pulos, altura estável no chão, bloqueio de parede sem atravessar e deslocamento máximo por tick de aproximadamente 0,179 unidade.
- Verificação da interpolação visual por análise do código; não foi possível executar o jogo dentro do editor autenticado do modd.io nesta sessão.

Limitação importante
O teste de 12.000 ticks é um teste isolado da lógica de colisão por voxel, não um teste multiplayer completo do SDK/Rapier. Eu não consigo confirmar o resultado no jogo publicado sem executar essa versão dentro do modd.io. Este ZIP não altera GitHub e não publica automaticamente.
