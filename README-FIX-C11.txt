MODDCRAFT — SMOOTH RENDER C11 (ALPHA 0.1.11)

Este ZIP parte da base C10, que reduziu os teletransportes e congelamentos. Não altera o GitHub e não publica nada automaticamente.

O que muda
- client/main.ts: coleta o estado do SDK e o desenha em um requestAnimationFrame independente. Se a simulação continuar em 20 ticks/s, o movimento visual e a câmera ainda podem avançar em todos os frames do monitor, em vez de desenhar só quando chega um estado novo.
- client/renderer.ts: a suavização visual das correções locais/remotas continua avançando a cada frame; jogadores remotos também giram gradualmente, e os itens largados suavizam deslocamentos pequenos.
- Não muda o controlador voxel, a física de colisão, gravidade, velocidade do jogador nem o mapeamento de teclas. Não adiciona fila de inputs nem atrasa o clique do mouse.
- Grandes relocations/respawns continuam instantâneos para não criar um efeito de deslizar pelo mapa.
- O painel agora exibe SMOOTH RENDER C11; o cabeçalho mostra V0.1 ALPHA.11.

Como aplicar
1. Faça uma cópia da versão C10.
2. Extraia o ZIP completo e reimporte/recompile a simulação e o cliente no modd.io.
3. Confirme V0.1 ALPHA.11 e SMOOTH RENDER C11 no jogo publicado.
4. Teste caminhar continuamente, parar/começar, saltar repetidamente e observar outro jogador e itens dropados.

Verificações locais
- O ZIP completo tem uma cópia coerente do projeto C10 com os ajustes C11 acima.
- Os arquivos TS passaram pelo transpile/syntax check; manifests JSON foram parseados; o ZIP passou no teste de integridade.
- A simulação e o input de jogo foram preservados; somente o render loop e a suavização visual foram alterados em runtime.

Limitação
Não foi possível testar a experiência no editor autenticado do modd.io nesta execução. Os ajustes são renderização visual; não aumentam a frequência de simulação do servidor acima dos 20 ticks/s observados, mas escondem melhor os passos visuais entre ticks. Só a validação na partida publicada confirma a sensação final.
