# KZN WebGL — entregas

## Servidor da build Unity WebGL
- [ ] Servir a build fornecida em `/`, `/spacestationcn` e nas rotas locais da captura sem depender dos hosts externos originais.
- [ ] Manter o catálogo Addressables, os bundles e os scripts offline funcionais, com fallback local para as APIs opcionais.

## Carregamento mais rápido após a primeira visita
- [ ] Fazer a primeira visita baixar a build normalmente e manter os arquivos do jogo no cache persistente do navegador.
- [ ] Entregar assets Brotli e bundles com cache de longa duração, sem recarregar a build completa nas visitas seguintes.
- [ ] Registrar um service worker que faça cache do shell, loader, catálogo e arquivos pequenos; deixar os arquivos grandes sob o cache HTTP nativo para evitar duplicar centenas de megabytes no Cache Storage.

## Correção do erro de WASM em computadores
- [ ] Entregar `.wasm.br`, `.data.br` e `.framework.js.br` com `Content-Encoding: br` e os tipos MIME corretos.
- [ ] Manter `Accept-Ranges`, CORS e `Cross-Origin-Resource-Policy` apropriados para os recursos WebGL.
- [ ] Entregar a página com COOP/COEP compatíveis com builds Unity WebGL que usam recursos compartilhados, sem bloquear os assets locais.

## Verificação e entrega
- [ ] Validar servidor, health check, MIME, Brotli, cache, rotas e integridade do arquivo WASM.
- [ ] Registrar um checkpoint do projeto com o Dockerfile e a configuração de publicação do servidor.
