# offlinekzn WebRTC signaling

Este serviço faz somente a sinalização WebRTC: registra o host, valida o token do convite e encaminha SDP/ICE entre host e convidados. O tráfego da partida segue pelo `RTCDataChannel` depois que a conexão é estabelecida.

## Executar localmente

```bash
cd server
npm install
npm start
```

Por padrão, escuta em `ws://localhost:8080`.

## Configuração do site

Abra o site com o parâmetro `signal` apontando para o servidor WebSocket:

```text
https://offlinekzn.vercel.app/?signal=wss%3A%2F%2Fseu-servidor.example
```

O parâmetro é mantido no link de convite. Em produção, use sempre `wss://`.

## Implantação

O servidor precisa de uma hospedagem Node.js que mantenha WebSocket ativo, como Render, Railway, Fly.io, um VPS ou hospedagem Reserved. Configure:

```text
PORT=8080
MAX_GUESTS=7
```

A Vercel deste repositório continua servindo os arquivos estáticos; ela não executa este processo WebSocket.

## Segurança implementada

- salas identificadas por código curto;
- token de convite obrigatório e comparado no servidor;
- no máximo oito participantes por sala;
- encaminhamento apenas entre host e convidados da mesma sala;
- fechamento da sala quando o host sai;
- expiração de salas abandonadas;
- nenhum dado de vitória ou recompensa é persistido pelo cliente multiplayer.
