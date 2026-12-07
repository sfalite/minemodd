MODDCRAFT — CORREÇÃO DE ENTRADA (TECLADO E MOUSE)

Este ZIP é um overlay para a raiz do projeto minemodd. Não publica o jogo e não altera o GitHub automaticamente.

O que muda:
- client/main.ts: captura WASD/setas e os botões esquerdo/direito do mouse diretamente pelos eventos do navegador; teclado físico tem prioridade mesmo se o navegador informar suporte a toque, e o joystick do SDK continua como fallback.
- client/main.ts: inicia a câmera levemente apontada para o chão, para que blocos próximos fiquem dentro do alcance de mineração sem precisar corrigir a câmera antes do primeiro clique.
- client/index.html: mantém o caminho correto do CSS (client/style.css).
- sim.ts e package.json: preservam as correções anteriores do Rapier (enabledRotations) e do SDK (moddio 0.13.0).

Como aplicar:
1. Faça uma cópia de segurança dos arquivos atuais.
2. Extraia o conteúdo deste ZIP na raiz do projeto, mantendo a estrutura client/.
3. Substitua os arquivos correspondentes: client/main.ts, client/index.html, sim.ts e package.json.
4. Não substitua client/renderer.ts, client/ui.ts, client/items.ts nem a pasta npm/.

IMPORTANTE SOBRE A VALIDAÇÃO:
- O teste de simulação oficial passou (16 jogadores, 18.367 comparações de estado, zero divergências).
- Em um teste isolado de navegador, a tecla W alterou as coordenadas do jogador e o clique esquerdo aumentou o progresso de mineração até quase quebrar o bloco, com a mira apontada para o chão.
- A renderização WebGL do navegador de teste travou por limitação da GPU virtual; não foi possível confirmar o pacote corrigido dentro do editor autenticado do modd.io. A publicação também não foi enviada. Portanto, a lógica de entrada/mineração foi reproduzida localmente, mas o resultado no jogo publicado ainda depende de recompilar e aplicar o overlay.
- Como client/index.html carrega main.js, a plataforma/fluxo de build precisa recompilar client/main.ts para que a alteração chegue ao jogo executado. Apenas trocar o arquivo-fonte sem atualizar o bundle usado pelo jogo não aplica a mudança.
