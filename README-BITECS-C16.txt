MODDCRAFT — BIT ECS C16 (HISTORICAL ALPHA 0.1.16)

Pacote completo para importação manual. Não altera GitHub e não publica o jogo.

O que foi integrado
- Dependência `bitecs` 0.4.0 adicionada a `npm/package.json` e `npm/package-lock.json`.
- ECS separado dos dados serializáveis do jogo por meio de um `WeakMap`, para não guardar o objeto interno do ECS em `ModdcraftState`.
- Entidades de jogador com componentes de identidade, posição (Position), velocidade (Velocity), entrada (Input) e vida/fome (Vitals).
- Criação/remoção automática de entidades ao entrar/sair da sala.
- A simulação consulta os jogadores via `query()` do bitECS, mantendo os IDs ordenados para preservar a ordem determinística usada no multiplayer.
- O cálculo de movimento voxel lê posição e comandos de movimento dos componentes ECS; o resultado oficial continua sendo copiado para os registros `Player` serializáveis.

O que foi preservado
- Three.js e PixiJS no cliente.
- Rapier para os objetos físicos e o SDK do modd.io para rede/servidor.
- Colisão atual do jogador com blocos, pulo, mineração, crafting e os ajustes da C15.
- Simulação a 20 ticks/s.

Nota importante
Esta é uma primeira integração gradual do bitECS, não uma reescrita completa. A maior parte das regras de sobrevivência ainda usa `Player` como registro autoritativo. O objetivo agora é introduzir uma camada ECS consultável sem arriscar substituir toda a física e rede de uma vez. Não significa, por si só, que FPS aumentará nem que teletransportes ou a recuperação de foco estejam resolvidos.

Como aplicar
1. Faça backup da versão atual.
2. Importe o ZIP completo mantendo `moddio.json`, `sim.ts`, `server.ts`, `client/` e `npm/` na raiz do projeto.
3. Recompile cliente e simulação pelo fluxo oficial do modd.io.
4. Confirme `V0.1 ALPHA.16` e o marcador `BIT ECS C16`.
5. Teste dois clientes: entrar/sair, caminhar em direções diferentes, pular, mudar de aba e voltar. Observe erros de compilação/runtime antes de medir desempenho.

Validação local
- JSONs validados e pacote verificado por `unzip -t`.
- O lockfile inclui a versão fixa 0.4.0 e o hash de integridade publicado.
- O ambiente local não conseguiu completar a instalação do npm nem executar o build oficial do modd.io; por isso a compatibilidade final precisa ser confirmada no editor após importar.
