

## Auditoria integral do ZIP e neutralização de multiplayer

A busca em toda a árvore extraída localizou no WASM/data os símbolos e classes `BrowserGuard`, `OnlineLoginGate`, `OnlineDirectWindow`, `MpDirectStart`, `MpDirectState`, `MpDirectStop`, `MpDirectInvite`, `MpDirectLink`, `MpSocketConnect` e `MultiplayerSocket`. Também foi encontrada a URL literal `https://ss.randomkzn.com/` no runtime. Esses elementos fazem parte do player Unity antigo; não são arquivos externos independentes que possam ser apagados sem risco de quebrar o ABI do WebAssembly.

O ZIP não contém `room.js`, `direct.js`, `page.js` nem o player atual `WebGL-site.wasm.br`; portanto não havia um arquivo de sala ausente para adicionar à build antiga. O arquivo `RGCClZxW.js` existia apenas como parte da captura arquivada, mas já não é injetado pelo `h9oMsbVm.js` corrigido.

A cópia corrigida agora bloqueia com HTTP 410 os caminhos de scripts de salas/direct e a injeção `RGCClZxW.js`. O servidor continua preservando os arquivos arquivados em `original/` para auditoria e reversão, sem servi-los no fluxo offline.

O `index.html` passou a executar uma auditoria local sem acessar o site oficial. Ela verifica os arquivos `v4/player`, catálogo, shaders e bundles `shared`/`spacestationcn`, registrando no console qualquer ausência e qualquer script multiplayer servido. O teste do servidor confirmou HTTP 200 para os recursos da build e HTTP 410 para `/js/RGCClZxW.js`, `/room.js` e `/direct.js`.


## Atualização do teste solo — 2026-12-04

A cópia v4 agora carrega `offline/room.js` e `offline/direct.js`. O host foi adaptado para criar uma sessão local sem sinalização; o WebSocket do jogo para o endpoint externo é redirecionado ao transporte em memória local. A rota `/offline/` foi adicionada ao servidor de teste, mantendo as rotas antigas `/player/room.js` e `/player/direct.js` bloqueadas.

Teste visual em `http://127.0.0.1:8173/spacestationcn?offline=3`: a tela Unity `ENTER` foi superada e a build avançou até o aviso de consentimento de publicidade da Kiloo. Esse aviso requer escolha explícita do jogador (marcar “I ACCEPT” e depois “OK”); a build não marca consentimento automaticamente. As chamadas HTTP opcionais de configurações e torneios ainda falham offline, portanto este teste confirma a navegação além do ENTER, mas não confirma que todas as funções do jogo ou modos de corrida iniciem sem serviços externos.

Para executar: `python3 start.py --host 127.0.0.1 --port 8173` e abrir `http://127.0.0.1:8173/spacestationcn`. O ZIP original recebido permanece intacto, e os ajustes estão apenas nesta cópia.
