# offlinekzn no Railway

Este serviço entrega o site Unity e faz a sinalização WebRTC no mesmo domínio. Ele registra o host, valida o token do convite e encaminha SDP/ICE entre host e convidados. O tráfego da partida segue pelo `RTCDataChannel` depois que a conexão é estabelecida.

## Implantação no Railway

1. Crie um serviço a partir do repositório `MRLana69/QQpenguin`.
2. Use a raiz do repositório, sem definir `server/` como Root Directory. O arquivo `/railway.json` já aponta o build e o start para `server/`.
3. Faça um novo deploy usando a branch `main`.
4. Gere um domínio público em **Settings → Networking → Generate Domain**.
5. O serviço deve responder `200` em:

```text
https://SEU-DOMINIO.up.railway.app/healthz
```

A resposta esperada é semelhante a:

```json
{"ok":true,"service":"offlinekzn","signaling":true,"static":true}
```

O Railway fornece automaticamente `PORT`; não crie uma porta fixa. O servidor escuta `0.0.0.0` e usa essa variável.

## Serviço WebSocket separado

Para separar a sinalização do site, crie um segundo serviço no mesmo projeto Railway apontando para este repositório e defina **Root Directory** como `server`. Nesse serviço, use `server/railway.json`, ou configure manualmente `npm ci` como build e `npm start` como start. Gere um domínio próprio, por exemplo `offlinekzn-signal.up.railway.app`, e use `wss://offlinekzn-signal.up.railway.app` no parâmetro `signal` da URL do site.

## Configuração do site

O site já usa automaticamente o mesmo domínio Railway como WebSocket seguro. Não é necessário usar `?signal=`. Se quiser apontar para outro servidor de sinalização, ainda é possível usar:

```text
https://SEU-DOMINIO.up.railway.app/?signal=wss%3A%2F%2FOUTRO-DOMINIO.up.railway.app
```

Use exatamente `wss://`, sem `/healthz`. O parâmetro é mantido nos links de convite gerados pelo jogo.

## Execução local

```bash
cd server
npm ci
npm start
```

Por padrão, escuta em `ws://localhost:8080` e responde em `http://localhost:8080/healthz`.

## Variáveis opcionais

```text
MAX_GUESTS=9
```

`PORT` é obrigatório em produção, mas é fornecido automaticamente pelo Railway.

## Segurança implementada

- salas identificadas por código curto;
- token de convite obrigatório e comparado no servidor;
- no máximo dez participantes por sala (um host e até nove convidados);
- encaminhamento apenas entre host e convidados da mesma sala;
- fechamento da sala quando o host sai;
- expiração de salas abandonadas;
- nenhum dado de vitória ou recompensa é persistido pelo cliente multiplayer.
