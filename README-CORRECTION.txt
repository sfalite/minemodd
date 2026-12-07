MODDCRAFT — CORREÇÃO DO SECURITY CHECK (OVERLAY)

Este ZIP é um overlay para aplicar sobre a pasta raiz existente do projeto minemodd.
Ele NÃO contém o jogo inteiro e NÃO publica nada automaticamente.

Arquivos incluídos:
- sim.ts: corrigido o método do RigidBodyDesc do Rapier 3D: enabledRotations(...), em vez de setEnabledRotations(...).
- package.json: substitui dependências SDK antigas/indisponíveis por moddio 0.13.0 conforme o fluxo atual do SDK.

Como aplicar:
1. Faça uma cópia de segurança da pasta atual do projeto.
2. Extraia os arquivos deste ZIP diretamente na raiz do projeto, substituindo sim.ts e package.json.
3. Mantenha npm/package.json e npm/package-lock.json atuais; eles contêm as dependências externas do jogo (Rapier, Three.js e PixiJS).
4. Não importe a pasta node_modules do computador de teste.
5. Rode npx moddio test antes de publicar e confirme que o teste passou. Depois, confira o jogo em modo de teste antes de publicar.

Validação feita nesta cópia temporária:
- moddio test --no-engines: PASS; 18.367 comparações de estado, zero divergências.
- moddio publish --local --skip-test: gerou bundle completo sem upload.
- moddio play --players 1 --seconds 10: sessão do navegador concluída, zero erros não capturados.

Limitação: o editor autenticado do modd.io não foi acessível, então o Security Check da interface não foi confirmado diretamente. O teste e o bundle local validam as correções de código, mas não substituem uma publicação/teste final no editor.
