MODDCRAFT — CORREÇÃO DE ESTILO E ÁREA DE CONTROLES

Importe somente o arquivo client/index.html deste ZIP sobre o arquivo de mesmo caminho no projeto.
A única alteração é o caminho do CSS:
  antes: href="style.css"
  depois: href="client/style.css"

Causa confirmada no teste local: o navegador tentava carregar /style.css e recebia 404, embora o bundle contenha client/style.css. Isso fazia o layout não ser aplicado corretamente. Depois da correção, o erro 404 desapareceu; o teste automatizado voltou a registrar W movendo as coordenadas do jogador e o clique esquerdo chegando como mineAction=true.

Não altera sim.ts, package.json, física nem publica nada. É um overlay para importar manualmente.
