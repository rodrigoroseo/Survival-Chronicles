# Survival Chronicles

## Rodar o jogo

Use Node.js 24 LTS para rodar com a mesma versão principal configurada no Render.

No Windows, abra **Iniciar Survival Chronicles.cmd**. O inicializador executa `npm run dev` e abre o jogo no navegador padrão. Se o servidor já estiver rodando, ele abre o jogo na mesma instância.

Para iniciar pelo terminal:

```sh
npm ci
npm run dev
```

Acesse `http://localhost:5173`. Em outro computador na mesma rede, abra `http://IP-DO-ANFITRIAO:5173`, usando o IP do computador que executa o servidor Node. Todos os jogadores usam o mesmo servidor.

Para rodar o build de produção, mantenha as pastas `src` e `assets` junto ao servidor, pois o jogo carrega a mídia dinamicamente.

```sh
npm run build
npm start
```

A porta de produção padrão é `4173`. O servidor escuta em `0.0.0.0` e usa a porta que a hospedagem fornece em `PORT`.

## Publicar pelo GitHub e pelo Render

1. Suba a pasta do projeto para um repositório no GitHub. Inclua `package-lock.json`, `render.yaml`, `.node-version`, `src/` e `assets/`. O `.gitignore` exclui dependências locais, o build e arquivos `.env`.
2. No Render, crie um **Blueprint**, selecione o repositório e a branch do jogo e confirme o deploy. O `render.yaml` configura um **Web Service** no plano gratuito com WebSocket em `/ws/rooms`.
3. Abra a URL HTTPS do serviço e use o mesmo endereço em todos os navegadores que vão jogar juntos.

Para configurar o Web Service manualmente, use `npm ci --include=dev && npm run build` no build, `npm start` na inicialização e `/health` na verificação de saúde.

Mantenha uma instância do serviço. O processo Node hospeda as salas em memória, então reiniciar ou atualizar o serviço encerra as salas ativas.

## Campanha cooperativa

Crie uma **Nova campanha** e clique no código oculto no lobby para copiá-lo. Use o ícone de olho para mostrá-lo na tela. A sala tem até quatro vagas e sincroniza nomes, ping, escolhas de personagem e mensagens do chat. Ao iniciar, cada jogador acompanha a intro e a perspectiva de seu personagem.

Qualquer jogador pode marcar **Pronto** para reservar seu personagem. O líder pode iniciar sozinho ou com todos os convidados prontos e personagens distintos. Nas configurações da sala, o líder pode combinar publicação, senha e aprovação manual. Os convidados acompanham essas opções em tempo real. O ping do diretório estima o trajeto entre jogador e líder via servidor. O ping do lobby mede o trajeto de cada jogador até o servidor.

As salas e o chat ficam na memória do servidor. Uma queda de conexão reserva a vaga por 30 segundos. Quando o anfitrião sai, outro jogador assume a sala. O banimento vale para a sala atual e usa um cookie assinado do navegador. O seletor de save da opção **Continuar campanha** é uma prévia da interface de carregamento.
