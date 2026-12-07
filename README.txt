MODDCRAFT — FOCO DOS CONTROLES + MOVIMENTO MAIS RÁPIDO

Este ZIP é um overlay para aplicar ao projeto existente. Ele contém somente:
- client/main.ts: corrige o foco do canvas/teclado ao clicar no mundo e ao voltar para a aba do jogo.
- sim.ts: aumenta a velocidade de caminhada, deixa o impulso do pulo mais forte e aumenta a gravidade para uma queda mais firme.

Valores de movimento:
- Velocidade: 4,2 -> 6,2
- Impulso do pulo: 7,4 -> 9,2
- Gravidade: -20 -> -28

Como aplicar:
1. Extraia o ZIP.
2. Copie client/main.ts para a pasta client/ do projeto, substituindo o arquivo existente.
3. Copie sim.ts para a raiz do projeto, substituindo o arquivo existente.
4. Recompile/reimporte o CLIENTE e a SIMULAÇÃO no modd.io, para que ambos os arquivos atualizados sejam realmente usados pelo jogo.
5. Teste: clique dentro do mundo e use WASD; Espaço pula; segure o botão esquerdo mirando em um bloco para minerar.

Importante:
- Não substitua a pasta inteira do projeto; mantenha os demais módulos/assets.
- Nenhuma alteração foi feita no GitHub e o jogo publicado não foi atualizado por este ZIP.
- A verificação feita neste pacote é de integridade dos arquivos e consistência das alterações. O comportamento no jogo publicado precisa ser confirmado após a reimportação no modd.io.
