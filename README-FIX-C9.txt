MODDCRAFT — PACOTE COMPLETO C9

Este ZIP contém o projeto inteiro para substituir/importar manualmente, não é um overlay parcial. Ele não modifica o GitHub e não publica o jogo.

O que foi corrigido após revisar os arquivos do projeto:

1. Foco/entrada no início: client/main.ts mostra um botão CLICK TO PLAY para receber um gesto real do usuário e ativar o frame incorporado; o primeiro WASD/Space também inicia o jogo caso o frame já esteja com foco. O canvas recebe tentativas de foco ao carregar, depois que playInWorker inicia e no primeiro frame recebido. O evento de focus não limpa mais as teclas entre keydown e a leitura de entrada. Isso substitui a tentativa de usar a troca de aba como mecanismo de ativação.
2. Terreno inacessível: sim.ts gerava algumas bordas de dois blocos por diferenças de arredondamento do heightmap, mas o controlador de movimento não conseguia subir essas faces. O terreno agora limita a diferença entre superfícies adjacentes a um bloco e o controlador faz step-up de um bloco quando está no chão e há uma superfície caminhável acima.
3. Pulo: mantidos o buffer de pulo, o coyote-time e a gravidade própria da movimentação voxel; o step-up só é permitido quando o jogador está no chão e não está subindo.
4. Teletransportes visuais: client/renderer.ts aplica amortecimento apenas a correções abruptas pequenas (incluindo step-up/prediction corrections); movimento normal continua direto. Teletransportes grandes, como respawn, continuam instantâneos em vez de a câmera atravessar o mapa.
5. Estilo do cliente: client/index.html referencia client/style.css, caminho usado pelo pacote atual do modd.io.

Como aplicar:
- Faça uma cópia de segurança do projeto atual.
- Extraia este ZIP sobre a pasta/projeto Moddcraft e substitua os arquivos correspondentes mantendo as pastas client/ e npm/.
- Reimporte/recompile sim.ts e o cliente no modd.io. Clique uma vez em CLICK TO PLAY se o navegador não entregar o primeiro comando de teclado; depois teste WASD sem trocar de aba. Confira o rótulo V0.1 ALPHA.9 e o painel FULL MOTION FIX C9.
- Teste WASD logo ao abrir, Space, subida de terreno e caminhada contínua. Não é necessário mudar de aba para ativar a entrada.

Verificações feitas nesta sessão:
- Sintaxe TypeScript: 8 arquivos .ts processados, 0 erros de sintaxe.
- Lógica de movimento extraída de sim.ts testada sobre o terreno gerado: 12.000 ticks, caminhada até a borda do mapa, 5 subidas de um bloco, deslocamento horizontal por tick limitado a ~0,1033 unidade e sem NaN/queda para fora do mundo.
- Pulo em piso plano: 2.400 ticks, 20 pulos aceitos, pico aproximado 1,436 bloco acima do piso e aterrissagem estável.
- O heightmap jogável foi verificado: diferença máxima entre superfícies de blocos vizinhos = 1 bloco.
- Integridade do ZIP: conferida após empacotamento final, sem entradas corrompidas.

Limitação importante:
Não foi possível executar o editor autenticado nem o multiplayer publicado do modd.io neste ambiente, e o teste oficial `moddio test` não foi executado porque as dependências da plataforma não estavam instaladas localmente e o ambiente não tem acesso à rede. Os testes acima validam a sintaxe e a lógica isolada de movimento, não substituem a confirmação final dentro do modd.io. Não alterei o GitHub nem publiquei o jogo.
