MODDCRAFT — CORREÇÃO DE ENTRADA (TECLADO E MOUSE)

Este ZIP é um overlay para a raiz do projeto minemodd. Não publica o jogo e não altera o GitHub automaticamente.

O que muda:
- client/main.ts: captura WASD/setas e os botões esquerdo/direito do mouse diretamente pelos eventos do navegador no desktop, além de manter a entrada por toque/joystick do SDK em celulares e tablets.
- client/index.html: mantém o caminho correto do CSS (client/style.css).
- sim.ts e package.json: preservam as correções anteriores do Rapier (enabledRotations) e do SDK (moddio 0.13.0).

Como aplicar:
1. Faça uma cópia de segurança dos arquivos atuais.
2. Extraia o conteúdo deste ZIP na raiz do projeto, mantendo a estrutura client/.
3. Substitua os arquivos correspondentes: client/main.ts, client/index.html, sim.ts e package.json.
4. Não substitua client/renderer.ts, client/ui.ts, client/items.ts nem a pasta npm/.

IMPORTANTE SOBRE A VALIDAÇÃO:
- A sintaxe de client/main.ts foi validada com o parser TypeScript do Node.
- Este ambiente não conseguiu executar o fluxo completo de publicação nem confirmar a movimentação/mineração dentro do editor autenticado do modd.io. Portanto, esta é uma correção preparada e validada sintaticamente, não uma confirmação de que o jogo publicado já está corrigido.
- Como client/index.html carrega main.js, a plataforma/fluxo de build precisa recompilar client/main.ts para que a alteração chegue ao jogo executado. Apenas trocar o arquivo-fonte sem atualizar o bundle usado pelo jogo não aplica a mudança.
