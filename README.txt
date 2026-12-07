MODDCRAFT — CORREÇÃO V3: MOVIMENTO SEM TELETRANSPORTE

Este overlay substitui apenas o arquivo sim.ts na raiz do projeto.

O problema da versão anterior é que ela removeu totalmente a subida de obstáculos; isso pode ter deixado a locomoção ruim e não resolveu a regressão dos comandos. Esta versão preserva os comandos já existentes e troca o teletransporte vertical por um pequeno salto físico quando há um bloco de um nível acima no caminho. Ela não altera p.jumpRequested, o sistema de mineração, a câmera ou os arquivos do cliente.

Como aplicar:
1. Faça uma cópia do sim.ts atual.
2. Extraia este ZIP e substitua o sim.ts da raiz (não deixe o arquivo dentro de uma subpasta).
3. Recompile/reimporte a simulação pelo fluxo normal do modd.io para que o jogo use o novo código. O código-fonte sim.ts não substitui sozinho o sim.js já compilado.

Validação desta versão do código: `moddio test --no-engines` passou com 11 sessões de cliente, 18.367 comparações de estado e zero divergências; `moddio publish --local --skip-test` gerou um bundle local. O teste do navegador ficou bloqueado por travamentos de GPU ReadPixels no ambiente headless, portanto a movimentação/mineração dentro do jogo publicado ainda não está confirmada. Nenhuma publicação nem alteração no GitHub foi feita.
