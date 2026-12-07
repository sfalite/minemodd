MODDCRAFT — CORREÇÃO DE SINCRONIZAÇÃO DOS COMANDOS

Este ZIP é um overlay mínimo e contém somente client/main.ts.

O que muda: playInWorker agora usa sendEveryBeat: true. Isso faz o cliente continuar enviando o estado atual dos comandos enquanto a simulação/sala inicializa, evitando que um comando mantido durante esse intervalo seja perdido. A captura atual de WASD, Espaço, clique esquerdo e clique direito foi preservada.

Como aplicar:
1. Extraia o ZIP.
2. Substitua o arquivo existente em client/main.ts.
3. Mantenha sim.ts, client/index.html e os demais módulos intactos.
4. Recompile/reimporte o cliente no modd.io, porque client/index.html executa main.js compilado, não o TypeScript diretamente.
5. Teste o jogo antes de publicar.

Teste local: o teste determinístico passou com 18.367 comparações de estado e zero divergências. Em teste de navegador, manter W pressionado durante a inicialização fez o jogador começar a andar quando a simulação ficou pronta; um clique esquerdo também chegou à mineração e quebrou um bloco.

Limitação: não consegui verificar este overlay no jogo publicado/editor autenticado do modd.io, e não publiquei nada.
