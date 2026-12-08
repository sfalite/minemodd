MODDCRAFT — INPUT RECOVERY C15 (ALPHA 0.1.15)

Pacote completo para importação manual. Não altera o GitHub e não publica o jogo.

Mudanças desta versão
- Recuperação de foco em tentativas limitadas por até 2 segundos ao entrar no jogo, retornar à aba, retomar a página ou sair da captura do mouse; tenta focar o iframe e o canvas, quando o navegador permite.
- Ao perder foco, limpa teclas, mouse e botões de toque presos. No primeiro ciclo de entrada após esse evento, envia um estado neutro; o movimento volta no próximo ciclo sem exigir trocar de aba ou apertar Esc.
- No PC, WASD/setas usa o estado direto do teclado, sem reaproveitar um vetor antigo do SDK. O vetor do SDK só dirige o jogador enquanto existe um toque real no joystick virtual do lado esquerdo.
- Campo de heartbeat da entrada atualizado em intervalo baixo (250 ms). Se o cliente ficar suspenso e parar de enviar atualizações, a simulação solta movimento e ações após 1,25 s, evitando o personagem continuar andando com um comando antigo.
- Recria o corpo-âncora sem colisão do jogador caso um rollback restaure um handle de física inválido, em vez de pular toda a atualização do jogador.
- Mantém colisão com blocos, movimento, pulo, previsão local `self` e simulação a 20 ticks/s.

Como aplicar
1. Faça backup da versão atual.
2. Importe o ZIP completo e recompile cliente e simulação.
3. Confira `V0.1 ALPHA.15` e `INPUT RECOVERY C15` no painel.
4. Teste entrar e mover imediatamente; depois caminhe, mude de aba por alguns segundos, volte e aperte WASD. O personagem deve soltar comandos antigos e responder no primeiro ciclo de entrada válido.

Validação local
- Configurações JSON e integridade do ZIP verificadas.
- A sintaxe TypeScript é validada separadamente quando há compilador disponível.
- Não foi possível testar uma partida publicada no modd.io nesta execução; a confirmação precisa ser feita dentro do jogo.
