# 🚀 MastoSky — Relatório de Progresso e Estado do Projeto (PROGRESS.md)

> **Data de atualização:** 2 de Janeiro de 2027  
> **Versão:** v1.9.4  
> **Repositório:** `gjmcosta/MastoSky` (Branch: `main`)  
> **Testes Automatizados:** 235 testes no total (`python3 -m unittest discover -s tests -v` — 232 offline aprovados + 3 que requerem DNS/loopback ativo)

---

## 📌 1. Visão Geral do Projeto
O **MastoSky** é um cliente web local-first unificado para **Bluesky** e **Mastodon**, concebido para permitir leitura e publicação simultânea ou seletiva entre ambas as redes sociais a partir de uma interface moderna, rápida e privada.

### Princípios Fundamentais de Engenharia:
1. **Zero Dependências Externas em Runtime:** Corre exclusivamente com a biblioteca padrão do Python 3 (`http.server`, `urllib`, `sqlite3`, `threading`, etc.). Não requer `pip install`.
2. **Local-first e Privacidade Total:** As credenciais (`config.json`) ficam guardadas exclusivamente no computador do utilizador e nunca passam por servidores de terceiros.
3. **Frontend Autónomo e Ágil:** Interface SPA modularizada (`index.html`, `app.css`, `js/i18n.js`, `js/core.js`, `js/feeds.js`, `js/composer.js`, `js/features.js`) em HTML5, CSS3 moderno e Vanilla JavaScript ES6 (sem frameworks pesadas como React ou Vue).
4. **Bilingue por Omissão (PT/EN):** Sistema de internacionalização integrado com suporte completo a Português e Inglês.

---

## 🏗️ 2. Arquitetura e Ficheiros Principais

| Ficheiro | Função |
| :--- | :--- |
| **`app.py`** | Servidor local multithreaded (`ThreadingHTTPServer`), clientes de API para AT Protocol (Bluesky) e REST API (Mastodon), gestão de cache, compressão, endpoints REST (`/api/*`), verificação CSRF e segurança. |
| **`index.html`** | Estrutura da SPA, sprite de ícones SVG (`#i-*`), colunas do Deck e modais. |
| **`app.css`** | Folha de estilos completa (variáveis de tema claro/escuro, Deck View, Coluna Única, Mobile Tab Bar/FAB e animações). |
| **`js/i18n.js`** | Dicionários `I18N` (`PT`/`EN`), `applyI18n()` e gestão de idioma. |
| **`js/core.js`** | Helpers DOM/API, tema, estado do Deck, guardados/coleções (cache em memória), silenciamentos e vídeo/media. |
| **`js/feeds.js`** | Renderização de publicações (`postCard`), timeline, Catch-Up, pesquisa, listas, notificações, DMs, perfil e threads. |
| **`js/composer.js`** | Compositor, recorte de imagem, GIFs, vídeo, alt-text, rascunhos, sincronização, atalhos/teclado e canvas de cross-post. |
| **`js/features.js`** | Modal de cross-post, agendamentos, definições, *pull-to-refresh* mobile e arranque/polling periódico. |
| **`tests/test_app.py`** | Suite abrangente de testes unitários que cobrem APIs, resolução de URIs, paginação, extração de media, citações, UI e segurança. |
| **`tests/js_lint.py`** | Analisador estático de escopo JavaScript executado na suíte de testes para prevenir `ReferenceError`. |
| **`AGENTS.md`** | Regras de projeto e guia de colaboração automática para assistentes de IA (fluxo UX/UI, i18n, arquitetura e testes). |
| **`config.json`** | Ficheiro local gerado automaticamente com as credenciais do utilizador (ignorado no git por segurança). |
| **`docs/`** | Site oficial GitHub Pages (`docs/index.html` com mockups interativos PT/EN, favicons e `og-card.png`). |
| **`brand/`** | Identidade visual B2 (`logo-lockup-*.svg`, `favicon.svg`, `social-card-*.svg/.png`, `BRAND.md`, `MOTION.md`). |
| **`mobile/`** | Empacotamento Capacitor 7 isolado para iOS e Android (`direct-api.js` / `api-adapter.js`). |

---

## ✅ 3. Funcionalidades Concluídas

### 📝 Caixa de Composição e Publicação Cruzada (*Composer*)
- Publicação simultânea para Bluesky e Mastodon com contadores de caracteres específicos (300 / 500).
- Seletor de alvo: Ambas as redes, apenas Bluesky ou apenas Mastodon.
- Seletor de visibilidade para Mastodon (Público, Não Listado, Seguidores, Direto).
- Suporte a avisos de conteúdo (*Content Warning* / Spoiler).
- Sondagens nativas no Mastodon e renderizadas no Bluesky.
- Upload de imagens (até 4) com pré-visualização, legendas (*alt text*) e colar da área de transferência (`Cmd+V` / arrastar e largar).
- **Upload de Vídeo Nativo:** Suporte completo para vídeos (MP4, WebM, MOV até 50MB e 10 minutos) com publicação no Bluesky e Mastodon:
  - *Bluesky:* Obtenção automática de token JWT com escopo restrito (`com.atproto.server.getServiceAuth` com audiência `did:web:<pds-host>` e `lxm=com.atproto.repo.uploadBlob`), upload binário para o serviço dedicado `video.bsky.app` (com fallback automático de PDS e tratamento de `409 already_exists`) e acompanhamento assíncrono do job de encoding até conclusão (`JOB_STATE_COMPLETED`). Suporte a proporção de aspeto natural (`aspectRatio`) e legenda acessível (`alt`).
  - *Mastodon:* Upload via `/api/v2/media` com polling assíncrono em `/api/v1/media/{id}` até o vídeo estar processado e com URL público antes de submeter o status.
  - *Frontend e Interface:* Pré-visualização com leitor `<video controls>`, indicação de duração formatada, botão de remoção rápida e campo de descrição acessível. Exclusão mútua automática com imagens e sondagens. Suporte a publicação direta ou em fios (*Threads*).
- **Geração de Legendas Acessíveis (Alt-Text) com IA Aprimorada:**
  - Cascata de fallback de modelos Gemini atualizada para a nova geração (`gemini-3.5-flash-lite` $\rightarrow$ `gemini-3.1-flash-lite` $\rightarrow$ `gemini-flash-lite-latest` $\rightarrow$ `gemini-3.5-flash` $\rightarrow$ `gemini-3.8-flash`), eliminando o bloqueio por descontinuação dos modelos 2.0/2.5 antigos (404) e prevenindo exaustão de quota diária por modelo na camada gratuita.
  - Feedback visual no input de alt-text durante o carregamento (`✨ A gerar descrição com IA...`) e indicação imediata de erros caso ocorra algum problema de quota ou conectividade.
  - Desativação de tokens de raciocínio interno (`thinkingBudget: 0`) e teto de saída calibrado para respostas ágeis sem truncamento.
  - Redimensionamento automático de imagens no cliente (máx 1024px) reduzindo tráfego de rede e prevenindo timeouts.
  - Instruções de sistema restritas e sanitização backend (`clean_alt_text()`), garantindo descrições WCAG limpas no idioma escolhido (Português de Portugal por omissão), sem asteriscos ou formatações Markdown indesejadas.
- Suporte a publicação de fios de publicações (*Threads*).
- **Cartão de Publicação Cruzada Renovado (*Cross-post Card*):** Geração dinâmica de cartões visuais para partilhar publicações de uma rede na outra com melhorias substanciais:
  - *Altura dinâmica e formato vertical adaptável:* Em vez de um quadrado 1:1 fixo com grandes espaços vazios, a altura do cartão agora adapta-se com precisão ao volume de texto e anexos (desde ~2:1 compacto para posts curtos até 4:5 vertical — a proporção máxima exibida por inteiro nas timelines e apps do Bluesky e Mastodon sem qualquer corte).
  - *Enquadramento inteligente sem cortes (Dynamic Aspect Ratio & Contain):* Pré-carregamento das imagens em anexo com deteção da relação de aspeto natural. Imagens isoladas (incluindo cartazes, pósteres verticais e ilustrações) utilizam agora renderização `contain` com altura dinâmica (até 760px) e fundo elegante em degradé escuro integrado, garantindo que 100% da imagem, textos e detalhes de topo e base são preservados na íntegra sem qualquer corte. O teto máximo do canvas foi expandido até 1500px para acomodar na perfeição cartazes verticais completos.
  - *Renderização de publicações citadas (*Quote Posts*):* Quando o post original cita outro post, é renderizado um cartão interno embutido elegante com o avatar, nome, handle, link e texto do autor citado.
  - *Preservação de quebras de linha:* Respeita parágrafos manuais, listas, IBANs e dados estruturados sem aglomerar o texto numa só linha.
  - *Céu estrelado enriquecido:* Fundo cósmico com 35+ estrelas e reflexos em cruz subtis sem poluição visual.
  - *Destaque oficial ao MastoSky:* Rodapé enriquecido com o logótipo oficial completo do elefante constelação (`/brand/logo-lockup-dark.svg`).
  - *Botões de tema circulares perfeitos:* Ajuste nos estilos de `.swatch` para eliminar quaisquer contornos ou artefactos quadrados em todos os navegadores.
- **Sistema de Rascunhos (*Drafts*):** Indicador de rascunho guardado automaticamente no `localStorage`.
- **Resposta Integrada Encadeada (*Threaded Reply Composer* à semelhança do Mastodon):** Ao clicar em "Responder" em qualquer publicação da timeline ou notificações, o post original pai passa a ser renderizado de forma destacada no topo da coluna de novo post (com avatar, autor, texto completo e anexos), seguido de uma linha conetora vertical de fio de conversa até ao autor atual e um botão `✕` para cancelar a resposta e voltar imediatamente ao modo de "Novo post" normal. Inclui highlight reativo na timeline (`.is-reply-target`), alternância por clique duplo (*toggle*), preenchimento automático da menção do autor em respostas Mastodon, foco imediato e botão de envio dinâmico ("Responder" / "Publicar").

### 🤖 Acessibilidade e Geração Automática de Alt-Text com IA
- **Fornecedores Múltiplos e Configuráveis:**
  - *Google Gemini (Recomendado / Nuvem Gratuita):* Suporte nativo aos modelos `gemini-2.0-flash` e `gemini-1.5-flash` via Google AI Studio API (gratuito, resposta rápida e excelente compreensão visual em Português).
  - *Ollama (100% Local e Privado):* Execução local no computador do utilizador (porta `11434`) com modelos de visão como `llama3.2-vision` ou `moondream`, sem envio de dados para a nuvem.
  - *Compatível com OpenAI:* Suporte a qualquer endpoint compatível (LocalAI, LM Studio, Groq, etc.).
- **Seletor de Idioma Dedicado:** Opção nas Configurações para escolher o idioma do Alt-Text (*Português (PT)*, *Português (BR)*, *Inglês*, *Espanhol*, *Francês* ou seguir automaticamente o idioma da interface).
- **Prompt Especializado em Acessibilidade (Diretrizes WCAG):** Instruções rigorosas à IA para produzir descrições concisas (1 a 3 frases), focadas na ação e elemento central, sem chavões como "Foto de" ou "Imagem de", e com transcrição precisa de textos visíveis entre aspas.
- **Experiência Fluida no Compositor (UX):**
  - Botão discreto com ícone de varinha mágica `✨` embutido no campo de texto alternativo de cada imagem (tanto na publicação principal como em publicações de fios/threads).
  - Animação de carregamento subtil durante a geração.
  - Opção de automação: *"Gerar Alt-Text automaticamente ao anexar imagens"*, preenchendo as descrições assim que as imagens são carregadas ou coladas via clipboard (`Cmd+V` / drag & drop).
  - Campo 100% editável para que o utilizador possa rever, ajustar ou apagar o texto gerado a qualquer momento antes da publicação.
- **Tradução Instantânea de Publicações com IA (1 clique):**
  - Ícone de ação nativo `ICONS.translate` (globo Feather SVG em stroke 2) integrado diretamente na barra de ações dos posts (`.acts`), alinhado de forma elegante com os restantes ícones (responder, partilhar, gostar, guardar e ver fio).
  - Animação de rotação contínua (`spin-rotate`) durante a tradução assíncrona com feedback visual e tratamento gracioso de erros.
  - Reutilização inteligente do fornecedor de IA configurado (Google Gemini, Ollama ou OpenAI-compatible), com deteção e tradução para o idioma ativo da interface (Português ou Inglês).
  - Suporte resiliente para a API do Google Gemini com modelos atualizados (`gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, `gemini-3.8-flash`), eliminando falhas por descontinuação de modelos antigos ou exaustão de quota.
  - Suporte completo a publicações com citações / reposts citados (*Quote Posts*): tradução independente do cartão citado e da publicação de topo.
  - Caixa de tradução contextual elegante (`.post-translated-box`) com realce luminoso, preservando na totalidade o post original, menções, hashtags, hiperligações e quebras de linha.
  - Opção rápida para alternar / ocultar a tradução a qualquer momento com realce ativo (`.act-translate.on`).
  - Regras estritas de prompt engineering para assegurar que a IA devolve apenas a tradução pura, sem preâmbulos ou aspas desnecessárias.
  - Endpoint seguro e protegido contra CSRF no backend: `/api/translate`.

### 📱 Acesso Móvel, iPad e Otimização para iOS/Android
- **Navegação Inteligente de Hashtags e Menções @Utilizador (In-App):**
  - **Pesquisa Instantânea de Hashtags:** Ao tocar em qualquer `#hashtag` num post, o MastoSky muda automaticamente para a coluna/aba de Pesquisa, define o tipo de filtro como "Publicações" e executa a pesquisa em ambas as redes (`Bluesky` e `Mastodon`), apresentando de imediato os posts correspondentes e rolando com suavidade até à caixa de resultados.
  - **Abertura Interna de Menções (@user):** Clicar em qualquer menção `@utilizador` dentro do texto das publicações agora abre diretamente o perfil nativo no modal interno do MastoSky (`openUserProfile`), resolvendo utilizadores de ambas as redes ou do Fediverso sem encaminhar para o browser externo ou para as aplicações oficiais. Suporte a URLs completos de perfis e resolução remota no Mastodon.
  - **Memória de Posição de Leitura Entre Abas (*Scroll Restoration*):** A posição de scroll de cada feed (`timeline`, `explore`, `search`, `saved`, `notifs`, `profile`) é preservada individualmente via `tabScrolls`. Ao voltar atrás de uma hashtag ou pesquisa para a Timeline (ou ao alternar entre abas e utilizar o gesto de retroceder no iOS/Android via `popstate`), o feed recorda exatamente o post onde o utilizador se encontrava, eliminando o salto indesejado para o topo.
- **Barra de Abas Fixa e Imutável no Topo Mobile (Sem Scroll Instável):**
  - Eliminação do scroll horizontal (`overflow-x: auto`) e efeito elástico (*rubber-banding*) na linha de abas do topo móvel que provocava instabilidade ("dança" ao arrastar com o polegar) e dificultava o toque.
  - Distribuição fixa e proporcional a 100% da largura (`flex: 1 1 0; min-width: 0`), bloqueio de gestos horizontais espúrios com `touch-action: pan-y` e `overflow-x: hidden`.
  - Apresentação em controlo segmentado ergonómico com ícones Feather SVG verticais (18px) centrados e etiquetas inferiores concisas com tamanho adaptativo (10px / 9px em ecrãs muito compactos).
  - Emblema numérico de notificações (*badge*) integrado no canto superior do ícone de sino, com realce ativo e transições suaves ao selecionar qualquer aba.
- **PWA e Otimização para Ecrãs Táteis:**
  - Suporte completo a PWA com `manifest.json`, ícone de aplicação para iOS (`apple-touch-icon`), temas com suporte a `viewport-fit=cover` e respeito integral pelas *Safe Area Insets* (entalhe / Dynamic Island e barra de início inferior).
  - Modo LAN dedicado (`python3 app.py --lan`) com geração automática de QR Code em SVG para emparelhamento instantâneo de telemóveis e tablets na mesma rede Wi-Fi local sem configurações manuais de IP.

### 🎨 Refinamentos Visuais e UX/UI (Tema, Pesquisa e Configurações)
- **Modo Escuro, Modo Claro e Automático (*Dark / Light / Auto*):**
  - Seletor de tema nas Configurações (Preferências: *Automático (Sistema)*, *Modo Escuro*, *Modo Claro*) com persistência no `localStorage`.
  - Botão de alternância rápida no cabeçalho e na barra lateral com ícones reativos (sol, lua e monitor de sistema).
  - Variáveis semânticas CSS completas para ambos os temas (`--bg`, `--card`, `--surface-2`, `--line`, `--ink`, `--muted`, `--accent`), garantindo alto contraste e leitura confortável.
  - Alternância automática dos logótipos oficiais claro e escuro (`.brand-logo-dark` / `.brand-logo-light`) e brilhos da constelação cósmica.
  - Script inline imediato no `<head>` com execução síncrona antes do primeiro render da página para eliminar a 100% qualquer *FOUC* (*Flash of Unstyled Content*).
- **Novo Diálogo Aberto de Configurações (*Settings Screen*):**
  - Transformação do antigo formulário estreito (480px) em coluna única num ecrã aberto e desafogado (`max-width: 960px`) com grelha de 2 colunas responsivas (`.settings-grid`, `.settings-col`), eliminando a necessidade de scroll vertical para aceder às opções de preferências, notificações e contas.
  - Adição de botão de fechar no topo (`✕`), botão secundário "Cancelar" ao lado de "Guardar e Iniciar", e fecho prático com a tecla `Escape` ou clicando no fundo escurecido.
- **Coluna de Pesquisa Otimizada e Alinhada:**
  - Substituição do botão volumoso de texto "Pesquisar" por um botão compacto de ícone de lupa (`#searchBtn` com `#i-search`), libertando espaço para o campo de texto.
  - Pílulas de filtro organizadas em grelhas consistentes: controlo segmentado em 4 colunas iguais para tipos de pesquisa (*Tudo*, *Publicações*, *Utilizadores*, *Hashtags*) e linha dedicada de 3 colunas para redes (*Ambas*, *Bluesky*, *Mastodon*) com as cores das marcas.

### 🗂️ Modos de Visualização: Deck View e Coluna Única
- **Coluna Única:** Layout limpo e focado, com barra lateral flutuante de navegação rápida e alternador de abas.
- **Modo Deck (Multicoluna):** Inspirado no TweetDeck/Deck. Colunas lado a lado com scroll horizontal independente:
  - Novo Post / Compor
  - Timeline Unificada
  - Em Alta (*Explore / Trending*)
  - Pesquisa (Posts, Perfis e Hashtags)
  - Guardados / Favoritos
  - Notificações
  - Perfil
- **Reordenação e Personalização do Deck:** Possibilidade de mover colunas com setas ou arrastar (*drag-and-drop*), fechar colunas e reabri-las através do menu "+ Adicionar Coluna". Persistência da ordem no `localStorage`.
- **Preservação de Posição de Leitura e Scroll Anchoring:** Durante as atualizações automáticas em segundo plano (auto-refresh/polling) na Timeline, Explore e Notificações, a posição do utilizador é mantida 100% estática e congelada no mesmo pixel do ecrã caso esteja a ler posts mais abaixo (`captureScrollAnchor` / `restoreScrollAnchor`), sem saltos visuais (*content jumps*) e sem perder posts carregados via paginação. Quando chegam novos posts ou notificações enquanto o utilizador está abaixo do topo:
  - É exibida uma pílula flutuante animada e com estilo unificado (`↑ X novas publicações` / `↑ X novas notificações`).
  - Clicar na pílula leva o utilizador com suavidade ao topo (`scrollColToTop`), tanto no modo Deck (na respetiva coluna) como no modo de Coluna Única (`window.scrollTo({top: 0, behavior: "smooth"})`).
  - O desaparecimento da pílula é feito via fade gradual com transição CSS para evitar o cancelamento precoce da animação de scroll em navegadores baseados em WebKit/Blink, e inclui auto-dispensa inteligente quando o utilizador faz scroll manual até às imediações do topo (<30px).
- **⚡ Atalhos de Teclado Globais (Experiência Power User / TweetDeck):**
  - *Navegação de Posts:* Teclas `J` / `↓` e `K` / `↑` para navegar continuamente entre publicações na coluna ativa com auto-scroll suave e deteção inteligente do primeiro post visível.
  - *Realce Visual:* Classe `.is-keyboard-focused` com anel luminoso de alto contraste e sombra volumétrica sem sobreposição.
  - *Ações Imediatas no Post em Foco:* `L` para gosto/unlike, `T` para partilhar/repost, `R` para responder encadeadamente (com foco e cursor no compositor), `S` para marcar/guardar nos favoritos e `Enter` / `O` para abrir a conversa completa.
  - *Geral e Compositor:* `N` ou `C` para novo post (rola até ao compositor e foca o texto), `/` para pesquisar, `.` para saltar para o topo da coluna, `1` a `6` para alternar colunas/abas diretamente, `M` para alternar modo claro/escuro e `⌘+Enter` / `Ctrl+Enter` para publicar instantaneamente.
  - *Teclas de Escape Contextual:* Tecla `Escape` para fechar progressivamente modais, o visualizador de imagens, a coluna lateral de conversa, desfazer o foco do post atual ou desfocar caixas de texto.
  - *Modal de Ajuda dos Atalhos (*Cheat Sheet*):* Modal elegante aberto via tecla `?` ou pelos novos botões dedicados na barra de cabeçalho (`#shortcutsBtn`) e barra lateral (`#sideShortcutsBtn`), com suporte bilingue completo (PT/EN) e tags `<kbd>` personalizadas.
  - *Segurança de Digitação:* Desativação automática de atalhos de tecla única sempre que o utilizador está a escrever em qualquer `input`, `textarea`, `select` ou campo editável.

### 💬 Citações e Fios de Conversa (*Threads*)
- **Ícones Claros e Inconfundíveis:** Diferenciação visual total entre "Responder" (seta curva ↩️, padrão Mastodon/web) e "Ver conversa" (fio vertical com nós conetores 🧵).
- **Coluna Lateral Dedicada de Conversa no Modo Deck (*Side Thread Column*) e Coerência Universal de Clique:** À semelhança do Mastodon Web, clicar numa publicação (no texto ou cartão fora de links/botões/media) ou no botão de conversa abre a coluna lateral de conversa (`#colThread`) posicionada dinamicamente imediatamente ao lado da coluna onde a publicação foi vista. Este comportamento é agora **universal e consistente em todas as colunas**:
  - *Timeline, Em Alta, Pesquisa, Guardados, Perfil e Notificações:* Em qualquer uma das colunas, clicar no cartão de um post abre o detalhe e a árvore de respostas.
  - *Coluna de Notificações:* Notificações de resposta, menção, citação, gosto ou partilha associadas a um post abrem diretamente a conversa completa do post e marcam o item como lido; eventos de perfil (como novos seguidores) abrem o perfil do utilizador.
  - A coluna de origem permanece totalmente aberta, ativa e interativa, com realce luminoso suave no post inspecionado (`.is-thread-active`).
- **Navegação Completa e Fecho:** A coluna de conversa possui cabeçalho com botão de retorno para navegação profunda no histórico do fio (`←`), botão de subida ao topo e botão de fechar (`✕`), suportando também a tecla `Escape` para fecho rápido. No modo de coluna única, mantém-se a transição suave no feed com botão de voltar e reposicionamento exato de scroll.
- As publicações citadas abrem diretamente como uma conversa dentro do MastoSky (sem abrir separadores externos).
- Resolução direta de URLs web do Bluesky (`bsky.app/...`) para AT-URIs nativos (`at://...`).
- Histórico de navegação de conversas com botão de retrocesso (`← Voltar ao post anterior`).

### 👤 Perfis de Utilizador e Contas
- Visualização de perfis com avatar, cabeçalho, estatísticas de seguidores/a seguir e feed de publicações.
- Modal dedicado de perfil ao clicar no avatar ou autor de qualquer post, preservando a coluna de Composição intacta.
- **Seguir e Deixar de Seguir (*Follow / Unfollow*):** Suporte nativo completo a seguir e deixar de seguir perfis no Bluesky (`app.bsky.graph.follow` via AT Protocol) e Mastodon (`/api/v1/accounts/:id/follow` e `unfollow`), com deteção fidedigna do estado de relação (`viewer.following` no Bluesky e consulta a `/api/v1/accounts/relationships` com codificação robusta de arrays no Mastodon), botão dinâmico (*Follow* / *Following* com transição para *Unfollow* em *hover*), cores personalizadas por rede (azul `#0085FF` para Bluesky e roxo `#6364FF` oficial para Mastodon), cápsula perfeitamente alinhada e coerente com o botão "Ver na web / View on web ↗", atualização reativa do contador de seguidores e proteção CSRF no endpoint `/api/follow`.
- Gestão de contas ativas e alternância de sessão.
- **Login Direto no MastoSky (Bluesky + Mastodon OAuth 2.0):**
  - *Bluesky:* Autenticação direta por handle/e-mail e palavra-passe normal em `POST /api/auth/bluesky/login` (`authenticate_bluesky_account()`), com suporte interativo a verificação em 2 passos (`AuthFactorTokenRequired` / `#cfgBsky2faWrap`), criação automática de App Password dedicada via `com.atproto.server.createAppPassword` (evitando guardar a palavra-passe principal em disco) e fallback automático para App Passwords manuais.
  - *Mastodon:* Registo dinâmico da aplicação via `POST /api/v1/apps` (`POST /api/auth/mastodon/start`) e autorização OAuth 2.0 em 1 clique (`GET /api/auth/mastodon/callback`), mantendo a introdução manual de token disponível em opção colapsável e suporte a desligar contas em `POST /api/auth/disconnect`.
- **Instalação Simplificada sem Terminal & Releases Multiplataforma:**
  - Suporte nativo em [app.py](file:///Users/gustavocosta/Desktop/MastoSky/app.py) para empacotamento autónomo (`PyInstaller` via `_MEIPASS`, dados graváveis em `~/.mastosky`, abertura automática do browser em modo *frozen* e recuperação limpa se a porta já estiver em uso via `EADDRINUSE`).
  - Workflow [release.yml](file:///Users/gustavocosta/Desktop/MastoSky/.github/workflows/release.yml) atualizado para gerar e publicar automaticamente `MastoSky-macOS.zip` (`.app`), `MastoSky-Windows-x64.zip` (`.exe`), `MastoSky-Linux-x64.tar.gz` e `MastoSky-portable.zip` em cada tag `v*`.
  - Homepage ([docs/index.html](file:///Users/gustavocosta/Desktop/MastoSky/docs/index.html)) e READMEs ([README.md](file:///Users/gustavocosta/Desktop/MastoSky/README.md) / [README.pt.md](file:///Users/gustavocosta/Desktop/MastoSky/README.pt.md)) atualizados com cartões/links de download direto em destaque no topo, opções de terminal/Git/Docker recolhidas em secção avançada e instruções atualizadas para o login direto.
- **Normalização de DIDs e Menções no Perfil:** Decodificação e desaninhamento resiliente de DIDs percent-encoded (`did%3Aplc...` $\rightarrow$ `did:plc...`) no frontend e backend (`Bsky.user_profile` e `Bsky.user_feed`), prevenindo erros 400 (`Invalid AT identifier`) ao clicar em menções de publicações cujos identificadores AT vinham codificados por URLs.
- **Resiliência e Onboarding Mastodon:** Sanitização automática do URL da instância (`sanitize_masto_instance`), aceitando formatos brutos e removendo caminhos acidentais colados pelos utilizadores (ex: `/@utilizador`, `/settings`, `/web`), e captura informativa de respostas HTML no cliente HTTP (`http()`), substituindo o erro padrão e críptico de JSON (`Expecting value: line 1 column 1 (char 0)`) por uma mensagem amigável que explica exatamente o formato esperado da instância. Documentação atualizada para esclarecer o uso do Redirect URI pré-definido (`urn:ietf:wg:oauth:2.0:oob`) e a seleção exclusiva de *Your access token*.

### 🔔 Sistema de Notificações Avançado
- **Sinalética Renovada & Alto Contraste:** Cartões não lidos com destaque notório no tema escuro (`border-left: 5px`, fundo com 18% da cor da rede, borda iluminada e sombra volumétrica). Cada notificação por ler exibe um ponto luminoso pulsante (*unread dot*) no canto superior.
- **Banner de Resumo e Contadores por Filtro:** Barra superior no feed com o número total de notificações pendentes (`🔵 X notificações não lidas`) e botão rápido `Marcar todas como lidas ✓✓`. As pílulas de filtro passam a exibir pequenos crachás numéricos dinâmicos com as não lidas por categoria (Respostas, Gostos, Partilhas, Seguidores).
- **Filtros rápidos compactos por tipo:** Todas, Respostas, Gostos, Partilhas, Seguidores (pílulas compactas com expansão suave).
- **Leitura automática:** As notificações são marcadas como lidas ao fazer scroll sobre elas via `IntersectionObserver` ou ao passar o rato (hover).
- **Marcação manual em lote:** Botão de marcar todas como lidas no cabeçalho da coluna (`✓✓`).
- **Ações Completas nos Cartões de Notificação:** Assim como nos cartões da Timeline, as notificações de publicações (respostas, menções, citações, gostos e partilhas) contam agora com a barra de ações completa:
  - Responder (`↩`) com contador de respostas e pré-preenchimento;
  - Partilhar / Repost (`🔁`) com popover para republicação direta ou geração de cartão de crossposting para a outra rede;
  - Gosto (`❤️`) com contagem reativa e sincronização com a respetiva rede (Bluesky / Mastodon);
  - Guardar / Bookmark (`🔖`) com persistência no armazenamento local;
  - Ver conversa (`🧵`) para inspecionar a árvore do fio na coluna lateral.
- **Apresentação idêntica à Timeline nas Republicações:** As notificações de partilha exibem um banner superior com quem partilhou (`🔁 Nome republicou a tua publicação`) e, em baixo, o post original completo com a autoria real, eliminando qualquer ambiguidade.
- **Sons Espaciais via Web Audio API:** 4 efeitos cósmicos sutis sintetizados 100% em código (zero ficheiros áudio externos):
  - *Respostas / Menções:* Glissando estelar límpido (587Hz $\rightarrow$ 880Hz $\rightarrow$ 1175Hz).
  - *Gostos:* Gota de pulsar suave e aveludada (659Hz $\rightarrow$ 392Hz).
  - *Partilhas:* Acorde harmónico em quinta orbital (440Hz + 659Hz).
  - *Seguidores:* Feixe ascendente de entrada em órbita (392Hz $\rightarrow$ 523Hz $\rightarrow$ 784Hz).
- **Alertas de Desktop:** Notificações nativas do sistema operativo com botão para autorizar no navegador e clique para abrir a coluna diretamente.
- **Deteção inteligente em segundo plano:** Polling de 2 minutos que deteta novas notificações e toca apenas para novos eventos (sem alertas no carregamento inicial).

### 🛠️ Refinamentos de UX, Robustez & Conectividade
- **Pré-visualização de Ligações no Compositor e Cartão Nativo no Bluesky (`GET /api/link_preview`):**
  - Deteção automática da primeira ligação HTTP/HTTPS ao escrever ou colar num novo post (`extractFirstComposerUrl()`, `scheduleComposerLinkPreview()`), exibindo o cartão visual `#composerLinkPreview` com miniatura, domínio, título, descrição e botão `✕` para dispensar sem apagar o link.
  - Endpoint `GET /api/link_preview` (`fetch_link_preview()`, `_validate_remote_http_url()`, `_LinkPreviewParser`) com cache em memória (30 min) e proteção anti-SSRF contra destinos locais, redes privadas e endereços Tailscale.
  - Ao publicar no Bluesky sem imagens/vídeo/citação/sondagem, envia `link_card` em `POST /api/post` e `Bsky.post()` anexa o embed nativo `app.bsky.embed.external` (incluindo upload da miniatura como blob).
- **Publicação Cruzada com Ligações Externas e Cartões de Citação Aprimorados:**
  - Quando a publicação original ou a sua citação contém uma ligação externa (cartão de artigo ou `<a href>` externo), `extractCrossPostExternalUrl()` extrai o URL completo e inclui-o como link clicável (`🌐 <url>`) apenas na publicação enviada para a rede de destino (mantendo a ação nativa na rede original inalterada).
  - Cartão visual (`drawQuotedCard()` e `renderCrossCanvas()`) passa a renderizar também a imagem/cartão da ligação ou media dentro da citação (`getValidCardMedia()`, `measureQuotedCard()`), limpa o prefixo `RE: ...` em citações Mastodon (`plain(..., strip_quote_inline=True, strip_re=True)` e `extractCleanCardText()`) e preserva quebras de linha e listas com marcadores (`<br>` → `\n`).
  - Modal de Publicação Cruzada (`#crossPostOverlay`, `executeCrossPost()`) passa a oferecer dois botões lado a lado: **Publicar só no {dest}** (`#submitCrossPostOnly`, sem republicar na rede original) e **Publicar nas duas redes** (`#submitCrossPost`).
  - Sobreposição de modais a partir do Perfil (`#userProfileOverlay`): `#crossPostOverlay` abre acima do modal de perfil (`z-index: 1020`, com prioridade na tecla `Escape`), enquanto **Citação** (`startQuote()`) e **Responder** (`startReply()`) fecham o modal de perfil automaticamente e focam a caixa de novo post.
- **Alojamento em CasaOS (Docker), Acesso Remoto Tailscale e Sincronização (`user_data.json`):**
  - `Dockerfile` baseado em `python:3.12-alpine` (zero dependências externas), `.dockerignore` (protege `config.json` e `user_data.json` locais) e `docker-compose.yml` pronto para **CasaOS** (metadados `x-casaos`, volume `/DATA/AppData/mastosky:/data` e variável `MASTOSKY_DATA_DIR=/data`).
  - Suporte nativo em `app.py` para `MASTOSKY_DATA_DIR` (guardando `config.json` e `user_data.json` no volume persistente com permissões `0600`) e validação de rede privada alargada em `is_private_or_local_host()` para gama CGNAT Tailscale (`100.64.0.0/10`, incluindo IPv4-mapped IPv6), domínios `.ts.net` (MagicDNS) e `MASTOSKY_ALLOWED_HOSTS`.
  - Deteção automática de URL Tailscale (`get_tailscale_ip()` / `get_tailscale_url()` / `MASTOSKY_TAILSCALE_HOST`) em `GET /api/lan` e secção dedicada **Acesso Remoto (Tailscale)** no modal `#mobileModalOverlay`.
  - Novos endpoints autenticados com CSRF `GET /api/user_data` e `POST /api/user_data` (escrita atómica thread-safe em `user_data.json`) e motor de sincronização automática no `index.html` (`pullUserDataFromServer`, `scheduleServerSync`, `applySyncedUserData`, `initServerSync`) para sincronizar Guardados, Rascunhos, Palavras Silenciadas, Colunas do Deck e Preferências entre dispositivos.
  - **Atualização persistente com 1 clique no CasaOS/Docker (`run_self_update`, `schedule_process_restart`):** Descarrega o código de `main` do GitHub preservando `config.json` e `user_data.json`, persiste uma cópia em `/data/app_update` (restaurada automaticamente no arranque pelo `Dockerfile`), agenda reinício automático do processo Python em `POST /api/self_update` e mantém `#selfUpdateBtn` visível nas Definições (com `GET /api/version?force=1` ao clicar em "Verificar").
- **Experiência Nativa iOS (iPhone) e iPadOS (iPad):**
  - Ícones PNG oficiais (`brand/apple-touch-icon.png` `180×180`, `brand/icon-192.png` e `brand/icon-512.png`) servidos em `/brand/*.png` e `/apple-touch-icon.png` e declarados em `manifest.json` e `index.html`.
  - Modo de vista independente entre iPhone (`<768px`, `mastosky_view_mode_mobile` em Coluna Única) e iPad/Mac (`≥768px`, sincronizando `view_mode` e `deck_columns` via servidor).
  - Modo Deck otimizado para iPad (`768px–1180px` com colunas de `336px`, altura `100dvh` com margens `safe-area-inset` e botões de ação táteis de `32×32px` em `@media (pointer: coarse)`).
  - Gesto tátil *Pull-to-Refresh* (`initTouchPullToRefresh` + `#pullToRefreshIndicator`) para PWA standalone e preenchimento rápido de rascunho por partilha de URL (`handleIncomingShareParams` + `share_target` no `manifest.json`).
- **Cópia de Segurança & Restauro Local (Backup JSON):**
  - Secção dedicada nas Definições (`#setupOverlay`) e atalho no modal de rascunhos para exportar e restaurar todos os dados locais num ficheiro JSON estruturado (`mastosky-backup-YYYY-MM-DD.json`).
  - Cobre rascunhos de publicações, posts guardados nos marcadores, ordem e visibilidade das colunas do Deck, e preferências completas de interface (tema, idioma, modo de navegação e notificações).
  - Importação resiliente com deduplicação automática (por ID de rascunho e chave única de post), garantindo que rascunhos ou posts guardados existentes não são repetidos.
  - Mensagens informativas de feedback em tempo real com contagem exata de itens restaurados.
- **🔇 Silenciamento de Palavras-chave e Filtros de Conteúdo (Muted Words):**
  - Secção dedicada `#mutedWordsSection` nas Definições (`#setupOverlay`) para gerir palavras-chave e `#hashtags` silenciadas.
  - Adição rápida por botão ou tecla `Enter`, com etiquetas removíveis em `.muted-chips-list` / `.muted-chip`.
  - Dois modos configuráveis: *Mostrar aviso colapsável* (`.muted-post-banner` com botão mostrar/ocultar em `.muted-post-content`) e *Ocultar completamente*.
  - Correspondência Unicode com limites de palavra (`getMutedMatch`) aplicada em texto e `cw` na Timeline, Em Alta, Guardados e Pesquisa, e persistida nos backups JSON (`muted_words` e `mute_mode`).
- **🎨 Polimento Visual e Refinamentos de UX/UI:**
  - Definição explícita de `--surface` e `--surface-1` em ambos os temas (claro e escuro).
  - Unificação de todos os botões de fecho (`✕`) dos modais em `.setup-close-btn` e adição do modal customizado `#confirmModalOverlay` (`askConfirm` / `showAppAlert`), eliminando `window.confirm` e `window.alert` nativos.
  - Crachá interativo `ALT` nas imagens do feed (`.media-alt-badge` + `.media-alt-popover`), *Content Warning* (`cw` extraído no backend em `app.py`) colapsável em `.cw-banner` e *tooltips* com data/hora completa (`fullDateStr`) nos carimbos temporais (`.when`, citações, notificações e mensagens).
  - Tradução com IA disponível também nas notificações (`.act-translate` em `renderNotifs`).
  - Melhorias em Mensagens Diretas (correção de altura e duplo scroll em `.msg-thread-wrap`, cabeçalho `#convoPeerInfo` clicável para abrir o perfil do contacto e coluna `messages` sincronizada na configuração do Deck e na Dock Bar mobile com ordens 1–8).
  - Destaque visual da coluna ativa no Deck (`.deck-col.is-active-col`), tabs mobile adaptadas a ecrãs estreitos, menu de topo em modo de coluna única reorganizado em 7 abas simétricas com ícone superior + etiqueta fixa sem quebras de linha nem transbordamento (`flex: 1 1 0`), uniformização do sub-cabeçalho de filtros da coluna de Notificações (`.notif-header-bar` / `.notif-filter-pills` em cartão enquadrado com 5 controlos simétricos sem sobreposição no scroll), atalhos de teclado atualizados para `1 – 7` e internacionalização completa em `renderLoadMore` e `#newConvoModalOverlay`.
  - Correção da atualização em tempo real da coluna de Notificações após alerta sonoro: `dedupSort()` passou a deduplicar notificações pelo identificador único (`getNotifKey`) em vez do URL do post alvo (evitando descartar novos gostos/partilhas sobre o mesmo post), `captureScrollAnchor()` / `restoreScrollAnchor()` priorizam `data-notif-key` e `initNotifObserver()` deixou de limpar automaticamente `.fresh` e os crachás 600ms após renderização passiva no Deck.
- **Sinalização de Conectividade em Tempo Real & Rate Limit:**
  - Pílula flutuante animada (`#netStatusPill`) para alertas contextuais imediatos:
    - *Modo Offline:* Deteta corte de rede via `window.offline` (`📡 Sem ligação à Internet — Modo offline`) e auto-recupera ao restabelecer ligação (`window.online`), recarregando os feeds em background.
    - *Servidor Local Desligado:* Deteta falhas de rede no cliente HTTP (`api()`), informa o utilizador (`⚠️ A aguardar pelo servidor local MastoSky...`) e mantém um *ping* periódico automático na rota de verificação, reconectando e atualizando o token CSRF assim que o servidor `app.py` for reiniciado.
    - *Limite de Taxa (Rate Limit 429):* Captura avisos de taxa limite do Bluesky ou Mastodon e exibe aviso claro e discreto (`⏳ Limite de pedidos temporário atingido — aguarda um momento`).
- **📱 Acesso Móvel (iPhone, Android, iPad), Rede Local & PWA:**
  - *Opção de Rede Local (`--lan` e `--host`):* O servidor pode agora escutar na rede Wi-Fi/LAN com deteção automática do IP local (`get_local_ip()`) e suporte a mDNS (`.local`).
  - *QR Code no Terminal em Puro Python:* Ao arrancar com `--lan`, o terminal imprime a URL local e um **QR Code ASCII** legível pela câmara do telemóvel, implementado de raiz em Python 3 standard (zero dependências externas / sem `pip`).
  - *Segurança Estrita em Rede:* O método `allowed()` valida endereços IP privados (RFC 1918: `10.x.x.x`, `172.16-31.x.x`, `192.168.x.x`), link-local e mDNS, rejeitando qualquer domínio externo ou porta incorreta, e mantém verificação criptográfica de CSRF em todos os pedidos POST.
  - *Progressive Web App (PWA):*
    - Ficheiro `manifest.json` com `display: standalone`, ícones oficiais em SVG (`/brand/app-icon.svg`), cores de tema dinâmicas e scope configurado.
    - Meta-tags específicas para Apple iOS/iPadOS (`apple-mobile-web-app-capable`, `apple-touch-icon`, `viewport-fit=cover`).
    - Ajustes de CSS para áreas de segurança (Safe Area insets) em ecrãs com entalhe (*notch* / *Dynamic Island*) e barras de gestos (`env(safe-area-inset-*)`).
  - *Interface de Ligação Rápida no Frontend:*
    - Botão dedicado `📱` no cabeçalho com crachá luminoso reativo `[LAN]` quando o servidor corre com `--lan`.
    - Diálogo visual com SVG de alta definição do QR Code, botão de cópia de URL em 1 clique e guias passo a passo ilustrados para Safari (iOS) e Chrome (Android).
    - Deteção de estado desligado com botão de copiar comando (`python3 app.py --lan`).
    - Secção de acesso móvel integrada nas Definições (`#setupOverlay`).
  - *Otimização Responsiva para Mobile (iOS / Android):*
    - **Correção do Logótipo Duplo:** Remoção do estilo inline `display:block` e adição de regras com `!important` para o seletor de tema claro/escuro/sistema, garantindo que apenas um logótipo é renderizado independentemente da preferência do sistema operativo.
    - **Header Compacto em Ecrãs Móveis:** Ocultação automática de botões supérfluos no telemóvel (`#mobileConnectBtn` e `#shortcutsBtn`), redução do espaçamento e do tamanho dos ícones na barra de navegação superior para evitar transbordamento horizontal (*overflow*).
    - **Tabs com Scroll Horizontal Suave:** As abas de navegação principal (`.tabs`) passam a ter scroll horizontal touch nativo (`-webkit-overflow-scrolling: touch`) e `white-space: nowrap`, impedindo a quebra feia de linhas de texto (ex: "Em Alta") e prevenindo o encolhimento da coluna de conteúdo no iPhone/Android.
    - **Largura Total de Coluna & Scroll Nativo:** Ajuste do elemento `<main>` para 100% da largura útil e substituição de `overflow-x: hidden` no HTML por `overflow-x: clip` no body, eliminando o bloqueio de scroll vertical do WebKit/iOS Safari.
    - **Topo Fixo e Protegido da Dynamic Island/Notch:** O cabeçalho completo (`#topNavWrap`), contendo o logótipo, os botões de opções (Tema, Alternar Colunas/Única, Atualizar e Definições) e as abas, passa a ser fixo no topo (`position: sticky`) com efeito de desfoque (*backdrop-filter: blur*), margem segura de topo (`env(safe-area-inset-top)`) e estilo de status bar `default`, impedindo que os ícones fiquem ocultos ou sobrepostos pelo relógio/entalhe do iPhone.
    - **Barra Flutuante de Navegação Rápida (Dock Bar) no Mobile:** Reformulação da barra flutuante (`.side-nav-rail`) quando exibida no telemóvel ao fazer scroll:
      - Ocultação dos botões redundantes e de desktop (`#sideThemeBtn`, `#sideRefreshBtn`, `#sideSettingsBtn`, `#sideShortcutsBtn`, `#sideLangBtn`).
      - Limitação da largura a `calc(100vw - 24px)` (máx 380px) centrada no ecrã com margem de segurança contra corte nas laterais.
      - Botão de novo post (`#sideComposeBtn`) destacado e centralizado entre as abas de navegação.
      - Distribuição uniforme das opções com alvos de toque generosos (38-44px) e respeito pela área segura inferior (`env(safe-area-inset-bottom)`).

### 💬 Mensagens Diretas e Conversas Privadas (Concluído: Backend + Frontend)
- **Suporte Nativo ao Serviço de Chat do Bluesky (AT Protocol):**
  - Implementação completa do namespace `chat.bsky.convo.*` com roteamento pelo proxy dedicado (`atproto-proxy: did:web:api.bsky.chat#bsky_chat`).
  - Deteção e resolução dinâmica do PDS específico do utilizador (`#atproto_pds` / `serviceEndpoint` via `didDoc`), direcionando as chamadas de chat para o nó PDS correto (evitando o erro `501 MethodNotImplemented` que a porta genérica `bsky.social` devolve por não ser o host PDS onde a conta está alojada).
  - Listagem de conversas (`list_conversations`), obtenção de mensagens em ordem cronológica (`get_conversation_messages`), envio com extração e parsing automático de facets (`send_message`), marcação como lida (`mark_as_read`) e início de novas conversas (`start_conversation`).
  - Tratamento resiliente e amigável caso a App Password do utilizador não tenha a opção de Direct Messages ativada.
- **Suporte a Conversas Diretas do Mastodon (REST API):**
  - Listagem de conversas agregadas (`GET /api/v1/conversations`) com identificação automática do interlocutor e estado de leitura.
  - Reconstrução completa do histórico de mensagens a partir do contexto de statuses (`/api/v1/statuses/:id/context`: ancestrais + status atual + descendentes) deduplicados e ordenados cronologicamente.
  - Envio de mensagens com visibilidade direta (`visibility: "direct"`), garantia de menção explícita ao destinatário e encadeamento de `in_reply_to_id`.
  - Tratamento de permissões com aviso claro em caso de ausência do escopo `read:conversations`.
- **Endpoints REST Unificados no Backend (`app.py`):**
  - `GET /api/conversations`: agrega conversas de ambas as redes em paralelo com contagem de não lidas (`total_unread`) e ordenação por data da última mensagem.
  - `GET /api/conversation?network=&id=`: obtém o histórico completo de mensagens normalizado.
  - `POST /api/conversation/send`: envio de mensagem protegido contra CSRF.
  - `POST /api/conversation/read`: marcação de conversa como lida.
  - `POST /api/conversation/start`: criação ou procura de nova conversa.
- **Interface e Experiência de Utilizador (Frontend `index.html`):**
  - **Aba e Coluna Dedicada no Deck:** Nova aba "Mensagens" e coluna `#colMessages` com reordenação por drag-and-drop e alternância de visibilidade nas Definições.
  - **Lista de Conversas Agregada:** Exibição com fotos de perfil, nome, handle, crachá da rede social (`Bluesky` / `Mastodon`), pré-visualização do último snippet e data relativa (`ago()`).
  - **Filtros por Rede:** Pílulas de filtro rápido (*Ambas*, *Bluesky*, *Mastodon*) na barra de cabeçalho das mensagens.
  - **Vista de Conversa e Balões de Chat:** Ecrã dedicado de fio de mensagens com balões estilizados (mensagens enviadas à direita com acento de cor, mensagens recebidas à esquerda com fundo suave), carimbos de data/hora, avatares e rolagem suave automática para a mensagem mais recente.
  - **Formulário de Envio Instantâneo:** Campo de digitação com envio via `Enter` ou botão de avião de papel, feedback de estado e sanitização.
  - **Modal de Nova Mensagem:** Acesso pelo botão `+ Nova Mensagem` ou diretamente nos perfis de utilizador ("💬 Mensagem"), permitindo selecionar a rede, introduzir o handle e redigir a mensagem inicial.
  - **Crachás de Mensagens Não Lidas (Badges):** Indicadores numéricos em tempo real na aba móvel/desktop, no dock lateral flutuante e no cabeçalho da coluna do Deck, atualizados no arranque e em polling de segundo plano a cada 2 minutos.
  - **Atalhos e Acessibilidade:** Tecla `6` para saltar diretamente para a coluna/aba de Mensagens, tecla `Escape` para fechar o modal ou voltar à lista a partir de uma conversa aberta, e traduções integrais em Português e Inglês.
  - **Refinamento Visual do Subheader e Estado Vazio:** Barra de ferramentas unificada com pílulas e botão de nova mensagem perfeitamente alinhados (altura exata de 28px, geometria arredondada contínua, adaptação responsiva no Deck View para "Nova" e etiqueta completa em ecrãs largos, sem quebras de linha espúrias), contraste ideal no tema escuro/claro, renderização corrigida do estado vazio com ícone SVG estilizado e adição do botão de ação rápida `+` no cabeçalho superior da coluna do Deck.

### 🧩 Desduplicação, Cross-Posting Avançado, Produtividade e Leitura (Novembro 2026)
- **Desduplicação de Cross-posts na Timeline (*Crosstalk*):**
  - Deteção automática de publicações simultâneas do mesmo autor em Mastodon e Bluesky (`groupCrossPosts()`, `isCrossPostPair()`, `normalizeCrossPostText()`) fundidas num único cartão com seletor `🐘 + 🦋` no topo (prioridade Mastodon por omissão), preservando interações locais e paginação por cursor.
  - Opção configurável nas Definições (`#cfgCrosstalkDedup`), sincronizada em `user_data.json` e backup JSON.
- **Adaptação Inteligente de Limite (300 vs 500), Auto-Thread & Anéis Duplos:**
  - **Modo Híbrido Automático (301–500 caracteres):** Ao publicar para *Ambas as redes*, o servidor aceita `thread_by_network` (`app.py`) para enviar 1 post completo para o Mastodon e um fio numerado (`1/2`, `2/2`, …) para o Bluesky.
  - **Divisão Manual (`✂️ Dividir em fio`):** Botão `#splitThreadBtn` que divide textos longos por parágrafos, linhas, frases ou palavras em caixas editáveis do fio.
  - **Anéis de Progresso Duplos (`#countRings`):** Dois anéis SVG animados (`🦋 300` e `🐘 500`) com transição para âmbar (`≤ 20` restantes), vermelho (excedido) e traço tracejado (modo híbrido).
- **Agendamento de Publicações (*Scheduled Posts*):**
  - Persistência segura em `DATA_DIR/scheduled_posts.json` (`0600`) protegida em `run_self_update()`, com ciclo em background de 15s (`start_scheduler_thread()`).
  - Deteção no arranque de agendamentos em atraso (`missed`) para decisão manual, tratamento de falhas parciais com reenvio seletivo sem duplicação (`/api/scheduled/run_now`), seletor rápido no compositor (`#schedulePickerBar` com `+1h`, `+3h`, `Amanhã 09:00`) e modal de gestão (`#scheduledOverlay`).
- **Autocomplete de `@menções` & Mapeamento de Handles entre Redes:**
  - Menu flutuante `#mentionAcMenu` no compositor e nos fios com sugestões instantâneas de contactos locais/mapeados e pesquisa remota em `/api/search?type=actors`.
  - Gestão de pares equivalentes nas Definições (`#handleMapSection` + sugestões automáticas dos pares Crosstalk) com substituição automática por rede ao publicar (`applyHandleMappings()`).
- **Filtros Rápidos na Timeline & Modo Catch-Up (*"✨ O que perdi?"*):**
  - Barra de filtros persistente em `localStorage` (`Ambas | 🦋 Bluesky | 🐘 Mastodon` e `Sem boosts`).
  - Modal `#catchUpOverlay` com janelas de `6h`, `12h` e `24h`, ordenação por relevância/interação e resumo opcional por tópicos via IA (`POST /api/catchup_summary`).
- **Modo de Leitura Limpa de Artigos (*Reader View*):**
  - Extração HTML limpa com proteção SSRF (`GET /api/reader` / `fetch_article_reader()`), botão **`📖 Ler`** nos cartões `.ext-card` (mantendo o clique no cartão a abrir em nova janela) e modal `#readerOverlay` com controlos de tamanho de letra (`A-` / `A+`).
- **Refinamentos de UX e Hiperligações:**
  - Links externos abertos em nova janela (`target="_blank"` + `rel="opener"`), alinhamento dos botões do modal de cross-post e destaque primário no botão de publicação dupla.
- **Identidade Visual, Navegação Mobile & Performance (v0.8.5):**
  - **Barra de Filtros da Timeline & Ícones de Marca:** `#tlFilterBar` alinhada em 5 colunas simétricas idênticas às Notificações (`.notif-header-bar`), substituição global de emojis `🦋`/`🐘`/`📖` pelos ícones vetoriais oficiais (`#i-brand-bsky`, `#i-brand-masto`, `#i-book`, `#i-no-boosts`, `#i-sparkles`).
  - **Mobile iOS/Android & Tipografia:** Topo limpo sem abas duplicadas (`#topNavWrap .tabs` oculto em `<768px`) e Dock Bar fixa sempre visível em baixo com círculos `36×36px` simétricos (`stroke-width="1.75"`), badge de notificações compacto sem estrela oculta, dimensionamento corrigido do modal `#catchUpOverlay` (`box-sizing: border-box` e altura dinâmica `100dvh`), contraste `--accent-solid` (`#6558F5`) nos botões primários escuros, `-webkit-font-smoothing: antialiased`, `tabular-nums` e `--serif` no *Reader View*.
  - **Performance Backend & Frontend:** Compressão `gzip` (`zlib`) em `Handler.send()` e `http()`, cache em memória pré-comprimida de `index.html` (`_INDEX_HTML_CACHE`), pool persistente `_API_EXECUTOR`, *polling* pausado quando `document.hidden`, `content-visibility: auto` em `.post`, *blur* reduzido para `10px` em mobile, `loading="lazy"`/`decoding="async"` em `el("img")` e *scroll listeners* com `requestAnimationFrame`.
  - **Estado Visual de Acessibilidade (`ALT` nas Imagens Anexadas):** Crachás `✓ ALT` / `⚠️ Sem ALT` nas miniaturas do compositor e fios (`attachAltBadge()`), com foco rápido ao clicar e aviso opcional antes de publicar (`#cfgWarnMissingAlt` / `warnMissingAlt`).
  - **Agrupamento Visual de Republicações na Timeline (*estilo Phanpy*):** Compactação automática de sequências de boosts consecutivos do mesmo autor (`groupBoostClusters()`, `renderBoostCluster()`, `#cfgBoostCluster`).
  - **Gestão de Imagens no Compositor:** Reordenação das imagens anexadas (`←` / `→` e *drag-and-drop* em `attachImageCardControls()`) e modal de **Recorte Rápido** (`#cropModalOverlay`, `openCropModal()`) com predefinições `Livre`, `1:1`, `16:9` e `4:5`.
- **Qualidade JS, Mute Words Unificados, Feeds/Listas, Sondagens & Offline PWA:**
  - **Prevenção de `ReferenceError` nos Testes (`tests/js_lint.py`):** analisador de escopo JavaScript integrado na suíte de testes (`test_index_javascript_no_undeclared_identifiers`) para detetar identificadores não declarados antes de chegar ao browser.
  - **Mute Words Unificados:** preservação dos próprios posts (`is_own`), inspeção de `target_post`, e suporte completo nas Notificações (ocultar ou colapsar com aviso via `createMutedContentWrapper()`).
  - **Feeds Personalizados (Bluesky) & Listas (Mastodon):** endpoints `GET /api/lists` e `GET /api/list_feed`, coluna dedicada `#colLists` no Deck e seletor rápido `#exploreSourceSelect` no Explorar.
  - **Sondagens (*Polls*) do Mastodon:** extração em `Masto.item()`, votação via `POST /api/poll/vote` e renderização interativa com barras percentuais em `renderPostPoll()`.
  - **Service Worker PWA (`GET /sw.js`):** cache *Cache-First* para assets estáticos e *Network-First* para a interface e feeds de leitura (sem cache de tokens/dados sensíveis).
- **Reorganização das Definições, Polimento Deck & Endurecimento de Segurança (18 Nov 2026):**
  - **Novo Menu de Definições por Categorias (`.settings-shell`):** modal `#setupOverlay` reorganizado em 5 separadores (*Contas & Redes*, *Aparência & Feed*, *IA & Acessibilidade*, *Notificações & Filtros*, *Sistema & Dados*) com barra lateral fixa no desktop, abas horizontais em mobile e cabeçalho/rodapé sempre fixos (`setSettingsTab()`).
  - **Polimento do Modo Deck:** ajuste tipográfico em `#tlFilterBar` e `.notif-filter-pills` para eliminar truncamento (`...`) e sobreposição de `.filter-badge`, banner de notificações não lidas numa única linha (`.notif-summary-banner`), maior contraste em `.header-nav-btn` e atalho `+ Coluna` no cabeçalho (`#headerAddColBtn` / `scrollToAddCol()`).
  - **Hub de Perfil Vivo (`#panelHubView`):** remoção de ações redundantes e adição do feed **Publicações recentes** (`loadProfileHubFeed()` / `#profileHubFilterPills`) diretamente abaixo dos cartões de conta.
  - **Segurança Backend & Frontend:** remoção do fallback TLS sem verificação em `_urlopen_remote()`, validação SSRF de IPs resolvidos via `socket.getaddrinfo()` e redirecionamentos (`_SafeRedirectHandler`) em `_validate_remote_http_url()`, mascaramento de `gemini_key`/`openai_key` em `GET /api/status` (com preservação no `POST /api/setup`), e `rel="noopener noreferrer"` nos links externos do Reader View e Lightbox (cobertos por `test_security_hardening_ssrf_tls_and_masked_ai_keys`).
  - **Edição de Publicações:** edição nativa no Mastodon (`GET /api/post_source`, `POST /api/edit`, `Masto.edit_status()`, modal `#editPostOverlay`) e *"Apagar e editar no compositor"* no Bluesky (`reeditBlueskyPost()`).
  - **Separação Modular do Frontend:** extração dos estilos e lógica de `index.html` para `app.css` e `app.js` (servidos por `app.py` com gzip e incluídos no `/sw.js` e `Dockerfile`).

- **Refinamentos Mobile (iPhone / Coluna Única), Sync de Leitura, Notificações & Privacidade (v1.1.0 — 20 Nov 2026):**
  - **Compositor em Modal Mobile (`< 768px`):** Ocultação do compositor inline em coluna única e abertura em modal/gaveta (`body.mobile-compose-open`) via Dock Bar, Responder, Citar, Editar ou Partilha de URL, com indicador âmbar de rascunho em `.side-nav-compose.has-draft`.
  - **Estabilidade iOS & Acabamento Visual:** Bloqueio de auto-zoom em inputs (`font-size: 16px`), meta `viewport` com `maximum-scale=1, user-scalable=no`, contenção horizontal em `.deck-col`/`.post`, gradiente de fundo sob a cápsula da Dock Bar, placeholder de pesquisa compacto, correção da altura uniforme em `.panel-action-row`, e remoção do contorno espúrio (`stroke="none"`) nos logótipos SVG `#i-brand-bsky` e `#i-brand-masto`.
  - **Erros HTTP & Navegação em Modais:** Sanitização de respostas HTML em erros HTTP (`_clean_http_error_summary()` em `app.py`), botão *Tentar novamente* nas conversas (`renderThreadErrorBanner()`), e `closeModalsForNavigation()` para fechar *"O que perdi?"* (`#catchUpOverlay`) ao abrir posts, hashtags, respostas ou citações.
  - **Sincronização da Posição de Leitura (*Timeline Position Sync*):** Registo debounced do post visível no topo da Timeline sincronizado via `preferences.timeline_anchor` em `user_data.json`, com barra **`🔖 Retomar onde ficaste`** (`#resumeReadingBanner`) e salto suave entre dispositivos.
  - **Notificações Mais Ágeis:** Polling dedicado de 60s, atualização automática ao abrir a aba Notificações (`setTab("notifs")` com cooldown de 15s) e retoma imediata ao regressar do segundo plano no iOS (`handleForegroundResume()`).
  - **Proteção de Privacidade Mastodon ↔ Bluesky:** Exposição de `visibility` em `Masto.item()`, bloqueio de cross-post e citação cruzada para o Bluesky em publicações `private`/`direct` (com indicador `🔒`), ajuste automático do compositor para apenas Mastodon ao escolher `private`/`direct` e aviso contextual para `unlisted`.
- **Polimento Visual, Performance, Vídeo, Partilha, Coleções & Definições Mobile (v1.2.0 — 20 Nov 2026):**
  - **Linguagem Visual, Contraste & Tipografia:** Substituição de emojis residuais (posts privados, menu de partilha e banners CW) por SVGs uniformes (`#i-vis-private`, `#i-vis-direct`, `#i-cross`, `#i-message`, `#i-cw`), ajuste de contraste WCAG (`--bsky` `#0768BD`, `--line` `#C8CEF0` no claro e `--accent-solid` `#584AE8` no escuro), *easing gradient* de 7 pontos sob a Dock Bar, curva `--ease-spring` em modais/popovers e afinação de `letter-spacing`/`line-height`.
  - **Performance Backend & Frontend:** `_STATIC_ASSET_CACHE` pré-comprimido em `gzip` com suporte a `ETag`/`304 Not Modified` para `/app.css` e `/app.js` em `app.py`, e inserção DOM em lote via `DocumentFragment` em `render()` e `renderNotifs()`.
  - **Leitura Limpa, Vídeo & Partilha Externa:** Mensagens HTTP claras em `fetch_article_reader()` (`403`/`404`/`429`) com fallback da descrição do cartão no `#readerContent`; preservação de vídeos em reprodução durante o polling (`isFeedVideoPlaying()` + `_deferredTimelineRender` + `.post:has(video) { content-visibility: visible }`); download direto de vídeos para Mastodon e Bluesky (`GET /api/download_video` + `getBlob` via PDS em `.acts .act-download`); e botão de partilha externa (`.act-share`, Web Share API no iOS + fallback clipboard no desktop).
  - **Content Warning & Definições Mobile:** Correção da quebra de linha em `.cw-banner .cw-label` (`white-space: normal; flex: 1`), barra de categorias das Definições em grelha fixa de 5 colunas em ecrãs móveis (`#settingsNav` sem scroll lateral, com ícones SVG e etiquetas curtas PT/EN) e correção do empilhamento dos modais acima da Dock Bar (`main` sem `z-index: 1` e ocultação da Dock Bar enquanto `.setup-overlay` está aberto).
  - **Coleções nos Guardados (*Saved Collections*):** Organização de publicações guardadas em coleções (uma coleção por publicação ou *Sem coleção*), popover rápido `.saved-col-popover` ao guardar (`openSavedCollectionMenu`), barra `#savedCollectionsBar` com contadores e criação/renomeação/eliminação inline em `#pSaved`, etiqueta `.saved-col-chip` nos cartões guardados, sincronização em `user_data.json` (`saved_collections` em `/api/user_data`) e suporte no Backup JSON.
  - **Menu Compacto "Mais ações" (`...`) & Alternância Coluna Única / Deck:** Agrupamento das ações secundárias (Partilhar ligação, Descarregar vídeo, Traduzir com IA, Editar e Eliminar) no botão `.act-more` (`buildPostMoreButton`), e correção da alternância entre Deck View e Vista de Coluna Única no PC (`#viewToggleBtn`, `#cfgViewModeSelect` e reposição de visibilidade das colunas).
- **Logo Motion Design, Anti-UI Slop & Releases Automáticas (v1.3.0 — 21 Nov 2026):**
  - **Logo Motion Design (`brand/`):** Sistema de movimento editorial em SVG + CSS nativos com coreografia de 3 actos e suporte a `prefers-reduced-motion` (`logo-mark-*-animated.svg`, `logo-lockup-*-animated.svg`, `star-badge-animated.svg`, `social-card-*-animated.svg`, `preview-landscape-1080p.svg`, `preview-portrait-1080p.svg`, `motion.css` e `MOTION.md`), integrado no cabeçalho da app, nos badges de não lidas e na landing page (`docs/index.html`).
  - **Refinamento Anti-UI Slop (`BRAND.md`):** Remoção do fundo decorativo `.cosmos-bg`, simplificação dos contentores `.post`/`.compose`/`.quote-box`, limpeza de cápsulas/sombras/glassmorphism nas barras de navegação, devolução de `.star-badge` à barra lateral e substituição de emojis residuais na interface e na landing page por ícones vectoriais monolinha.
  - **Atualizações & GitHub Releases:** Criação do workflow `.github/workflows/release.yml` para publicação automática de GitHub Releases em tags `v*` e adição de fallback para `/tags?per_page=1` em `check_github_update()`.
- **Auditoria de Segurança, Performance PC/Mobile, Acessibilidade & Funcionalidades Avançadas (v1.6.0 — 25 Nov 2026):**
  - **Refinamentos Mobile & Modo Deck:** Botão de compor mobile distinguido da aba ativa (`.side-nav-compose` circular com contorno e área de toque `44×44px`), estado inicial na Pesquisa com histórico de pesquisas recentes, ícones distintos no compositor (`#i-list` vs `#i-calendar-clock`) e contraste melhorado em `.send:disabled`, Hub de Perfil sem cartões aninhados e com domínio Mastodon completo, cabeçalhos do Deck simplificados, popover `+ Coluna` ancorado ao cabeçalho, badges inline nas Notificações alinhados à altura da Timeline e substituição do emoji em `#exploreSourceBar` por `#i-sparkles`.
  - **Segurança Backend (`app.py`, `Dockerfile`):** Remoção do fallback TLS sem verificação em `http()`, sanitização HTML (`clean()`) em DMs Mastodon, bloqueio de `image/svg+xml` em `proxy_fetch_image()`, correção de `render_custom_emojis()` fora de tags HTML, endurecimento SSRF (fail-closed em DNS, multicast/reserved IPs e validação de URLs em `/api/setup`), parsing IPv6 em `allowed()`, cabeçalhos de segurança em respostas `304`, escrita atómica em `write_config()`, locks em `_LINK_PREVIEW_CACHE`, remoção de métodos duplicados em `Masto`, `daemon_threads = True` e utilizador não-root `mastosky` no `Dockerfile`.
  - **Performance PC & Mobile (`app.js`, `index.html`, `/sw.js`):** Limpeza de instâncias `Hls.js` e timers via `cleanupFeedMedia()`, inicialização preguiçosa de HLS com `IntersectionObserver`, carregamento seletivo de colunas ativas no Deck, locks *in-flight* e teto de memória (400 itens no topo), `<script src="/vendor/hls.min.js" defer>`, cache condicional `ETag` no `/sw.js` e *pull-to-refresh* com `requestAnimationFrame`.
  - **Acessibilidade, UX/i18n & Novas Funcionalidades:** *Pinch-to-zoom* reativado no viewport, *focus trap* (`Tab`/`Shift+Tab`), restauro de foco (`rememberModalFocus()`/`restoreModalFocus()`) e `Escape`/`scroll-lock` completos nos modais, botão inline de retry (`renderFeedErrorBanner()`), chaves `I18N` em falta, silenciamento de utilizadores (`@handle`) no menu do post e perfil, filtro por rede nas Notificações (`#notifNetPills`) e separadores no modal de perfil (`Publicações | Respostas | Média`).
- **Revisão Checklist Design & Refinamento Integral Desktop Deck + Mobile Nativo (1 Dez 2026):**
  - **Desktop Multicoluna (Deck View):** Fluxo contínuo de ponta a ponta com divisores horizontais subtis (`body.view-deck .deck-col-body .post:not(.focus)` e `#convoList .convo-card`), colunas de feed elásticas (`flex: 1 0 370px; max-width: 460px`), coluna `#colCompose` ajustada (`348px`) com barra de ferramentas arrumada em 2 filas (`.compose-publish-row`), atalhos de *Rascunhos* e *Agendados* no cabeçalho da coluna (`#deckComposeDraftsBtn`, `#deckComposeScheduledBtn`) e secção `#deckComposeActivity` a agregar rascunhos + agendamentos, botões `↑` dinâmicos apenas quando há scroll (`initDeckScrollTopVisibility`), filtro de rede integrado no cabeçalho das Notificações (`#deckNotifNetPills`), cabeçalho global agrupado com `.header-nav-sep` e ícones uniformes de `18px`, estado zero limpo nos Guardados (`savedBox.hidden`), uniformização das barras `.acts` em 5 ícones, rótulo `"Publicações em destaque"` e omissão de `↗` em citações que abrem internamente.
  - **Hierarquia de Leitura & Notificações Passivas:** Contexto de resposta `.replyto` mais discreto (`12px`, 1 linha no Deck), chip `+ Coleção` tracejado subtil (`.saved-col-chip.is-empty`) e notificações passivas (`.notif-passive`: gostos, partilhas e novos seguidores) compactadas com `.notif-passive-preview` e miniatura `38×38px` (`.notif-passive-thumb`), sem cartões gigantes nem `.notif-unread-dot` redundante.
  - **Mobile iOS/Android (`< 768px`):** Nova Tab Bar fixa de ponta a ponta com 5 abas simétricas e etiquetas (`Timeline`, `Pesquisa`, `Notificações`, `Mensagens`, `Perfil`), seletor `Pesquisa | Em Alta` (`.mobile-discover-switch`), botão flutuante de compor (FAB `52×52px`, oculto na aba Mensagens), cabeçalho minimalista (*Guardados* `#mobileHeaderSavedBtn` + *Definições*) com auto-hide no scroll (`initMobileHeaderAutoHide`) e escudo superior `.mobile-safe-top-shield` para proteger a barra de estado / Dynamic Island, modal mobile `"Novo post"` em 2 filas com *Rascunhos* e *Agendados* no topo (`#mobileComposeDraftsBtn`, `#mobileComposeScheduledBtn`), modal de Perfil com altura fixa completa (`100dvh` útil) e posts contínuos, filtros de Notificações fundidos num único bloco contínuo, modal `"O que perdi?"` sem emojis (`#i-sparkles`) e com posts achatados, concordância singular/plural em `boost_cluster_more_one` e criação de `AGENTS.md` na raiz com o fluxo de trabalho e regras do projeto.
- **Revisão de Segurança, Otimização & Refinamento (19 Dez 2026):**
  - **Segurança (`app.py`, `app.js`, `tests/test_app.py`):** Correção de prefix bypass com `Path.is_relative_to()` em `/brand/` e `/api/local_image` (desativado em `LAN_MODE`, `.svg` servido como `attachment` + `CSP: sandbox`); validação do porto efetivo do `Origin` em `allowed()` (`LAN_MODE`); validação de `bluesky.service` com `_validate_remote_http_url()`, bloqueio de IPs `link-local`/`unspecified`/`multicast` em URLs de IA e fim da reutilização de `openai_key` quando `openai_url` muda em `/api/setup`; adição de `is_unspecified` em `_is_non_public_ip()`; limite de `30 MB` na leitura e descompressão `gzip` em `http()`; validação estrita por magic bytes em `proxy_fetch_image()` (sem `image/svg+xml` no `Accept`); chaves Gemini movidas para o header `x-goog-api-key`; locks em `_LINK_PREVIEW_CACHE` (caminho não-HTML) e `_READER_CACHE` (com evicção FIFO); eliminação de 6 injeções diretas em `innerHTML` sem escape em `app.js` e uso de `DOMParser` no modal de edição; novo teste `test_batch1_security_hardening`.
  - **Otimização & Performance (`app.py`, `app.js`):** Pool `_PARENT_FETCH_EXECUTOR` separado para `Mastodon._fetch_statuses()` (elimina risco de deadlock reentrante em `_API_EXECUTOR`); remoção da escrita atómica dupla em `save_user_data()` e `_write_scheduled_unlocked()`; `Cache-Control: no-cache` em `/app.css` e `/app.js` para ativar revalidação `ETag`/`304`; helper `_serve_cached_static()` com pré-compressão `gzip` e `ETag` para `/vendor/hls.min.js`, `/brand/*`, `/manifest.json`, `/apple-touch-icon*.png` e `/favicon.*`; cache em memória com `Map` (`O(1)`) para Guardados e Coleções em `app.js`; helper `clearFeedContainer()` com `cleanupFeedMedia()` para evitar fugas de `Hls.js`; pré-cálculo de metadados em `groupCrossPosts()`; *Schwartzian transform* em `dedupSort()` sem `JSON.stringify(it.ref)`; debounce de `1500ms` em `handleForegroundResume()`.
  - **Refinamento, i18n & Acessibilidade (`app.js`, `app.css`, `index.html`, `app.py`):** Remoção da cópia duplicada de `buildCrossPostAltText()`; adição das chaves `I18N` em falta (`header.new_version`, `drafts.modal_title`, `drafts.media_only`, `post.view_web`, `deck.add_col_btn`), ligação de `#headerUpdatePill` e `#scheduleCancelBtn`, e correção de `t("cross.retry")` → `t("cross_post.retry")`; definição de `--net-bluesky`/`--net-mastodon` e tokens de contraste `--warn-text`/`--success-text` para modo Claro em `app.css`; uniformização de `@media (max-width: 768px)` → `767px`; `aria-label` nos botões de ícone principais e teclado (`role="button"`, `tabindex="0"`, `Enter`/`Space`) em `#deckNotifsBadge`; uso de `urlparse(self.path).path` nas rotas `/api/scheduled*` de `_do_post`.
- **Modularização do Frontend JavaScript (`js/*.js` — 19 Dez 2026):**
  - Substituição do monólito `app.js` (~652 KB / 16 562 linhas) por 5 scripts clássicos independentes de bundler, todos abaixo de 175 KB (`js/i18n.js` 81 KB, `js/core.js` 114 KB, `js/feeds.js` 160 KB, `js/composer.js` 171 KB, `js/features.js` 110 KB), garantindo total compatibilidade de escopo global e eliminando a truncação ~512 KB no preview de diff.
  - Atualização de `app.py` (rota `/js/*.js` com `Path.is_relative_to()` + `_serve_cached_static()` + `/sw.js`), `index.html` (5 `<script>` em ordem), `Dockerfile` (`COPY js/ ./js/`), `.github/workflows/release.yml` (PyInstaller `--add-data "js:js"` / `js;js` e cópia portable) e `tests/test_app.py` (helper `_read_js()` e validação `node --check` em cada módulo individual).
- **Complementos de Segurança, Performance & Acessibilidade (19 Dez 2026):**
  - `app.py`: limite de `50 MB` e verificação `is_relative_to()` em `run_self_update()`; suporte a `MASTOSKY_PUBLIC_URL` no OAuth Mastodon; paralelismo em `Bluesky.search(type="all")` via `_API_EXECUTOR`; remoção de `/vendor/hls.min.js` do `PRECACHE` do `/sw.js`.
  - `js/core.js`, `js/features.js`, `index.html`, `app.css`: carregamento sob demanda de `hls.min.js` (`ensureHlsLoaded()`), limpeza de `window.caches` ao desligar conta (`disconnectAccount()`), `aria-label` em 52 botões de ícone (`.deck-act-btn` e fecho/limpeza), substituição de 25 `✕` textuais por `#i-close` e dimensionamento proporcional dos ícones.
- **Polimento Visual Desktop Deck & Mobile + Auditoria (v1.8.1 — 29 Dez 2026):**
  - *Desktop & Cores:* paleta escura dessaturada (ardósia noturna), separação de `--accent` e `--masto` em ambos os temas, remoção da duplicação de `html[data-theme="light"]`, crachás `.net` translúcidos, botão `.search-btn` discreto e hierarquia tipográfica refinada em posts e rótulos de secção.
  - *Perfil, Notificações & Resumo Semanal:* botões de ação do modal de perfil em linha própria (sem truncar nomes longos) com ícones SVG `#i-message`/`#i-volume-off`; filtros de Notificações sem corte (`Seguidores`), badges no canto e ponto `.notif-unread-dot` reativado; cálculo de dia de pico alinhado ao separador ativo (`Recebido`/`Publicado`), nota de dias iniciais vazios, legenda com pontos coloridos na distribuição por rede e fix de espaço em `wkPlainText()`.
  - *Mobile & Acessibilidade (P1/P2):* `openThread()` mostra logo o post clicado enquanto carrega as respostas, botão `← Voltar` sticky abaixo da `safe-area-inset-top` sem blur extra, FAB compacto (`48×48px`) com auto-hide no scroll, `.convo-net-badge` nas Mensagens (removendo `.convo-net-dot` duplicado), alvos de toque reforçados sob `pointer: coarse`, suporte global a `prefers-reduced-motion: reduce` e migração de hex *hard-coded* principais para tokens (`--bsky`, `--masto`, `--success-text`).
- **Refinamento Mobile Anti-Slop (v1.8.2 — 29 Dez 2026):**
  - `app.css`: modal `Responder` mobile em superfície contínua (sem caixas aninhadas, sem anel roxo forte em `:focus`, sem *glow* neon em `.draft-indicator-dot` e `.send:disabled` claramente inativo); `Notificações` mobile sem dupla moldura (abas com sublinhado `2px` e barra de rede transparente); botão `.ext-read-btn` (`Ler`) em texto editorial limpo sem borda nem propriedades duplicadas; faixa `← Voltar` nativa na `Conversa` mobile; botão `+ Nova` translúcido e migração de `#0085FF`/`#6364FF` para `var(--bsky)`/`var(--masto)` em `.msg-filter-pills`.
- **Deck, Monocoluna, Motion GPU & Liquid Glass Nativo (v1.8.3 — 29 Dez 2026):**
  - `app.css`: unificação de `Notificações` e `Pesquisa` no Deck com abas sublinhadas sem moldura dupla; abertura da `textarea` na coluna `Novo post` e no monocoluna (`resize: none`); truncamento limpo de `@handle` na `Conversa` (`.who`); abas `.tabs` do monocoluna sem corte (`flex: 1 1 auto`, `11.5px`) e compositor visível apenas na `Timeline` (ou ao responder/citar).
  - *Motion & Liquid Glass CSS puro:* camada GPU pré-promovida e curva suave `translate3d`/`scale` na `.side-nav-rail` (respeitando `prefers-reduced-motion: reduce`), e vidro translúcido subtil (`blur(18px) saturate(160%)` + borda especular) em `.side-nav-inner`, `.new-posts-pill`, `.net-status-pill`, `.deck-add-col-menu` e `.boost-popover`.
- **Identidade Visual B2 Refinada, Contraste WCAG & Escala Tipográfica (v1.8.4 — 29 Dez 2026):**
  - *Marca:* novo ícone mastodonte-asa B2 refinado em curvas Bézier contínuas (`brand/favicon.svg`, `favicon-16/32/48.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `app-icon*.svg`, `logo-b2*.svg`), lockups do cabeçalho e cartões (`logo-lockup-*.svg`) e sincronização no site GitHub Pages (`docs/`).
  - *Contraste, Tipografia & A11y (`app.css`):* migração de `var(--accent)` para `var(--accent-solid)` nas 7 regras com texto branco no modo escuro (`1.99:1` → `5.90:1`), `.header-lan-badge` (`2.54:1` → `5.48:1`), ajuste de `--masto`/`--warn-text`/`--danger` no claro, escala tipográfica em `rem` (`--fs-micro`..`--fs-2xl`, 225 migrações), `text-wrap: balance/pretty`, alvos de toque `44×44px` em `pointer: coarse` e `prefers-reduced-motion` preservando feedback sutil de cor/opacidade.
- **Hotfix de Lockups Animados, Cartões Sociais & Privacidade (v1.8.5 — 29 Dez 2026):**
  - *SVGs animados:* separados os grupos `<g class="ms-mark">` / `<g class="ms-word">` do `transform` de escala/posição em `brand/logo-lockup-*-animated.svg`, corrigindo a sobreposição no cabeçalho web e mobile.
  - *Site & GitHub:* regenerados `brand/social-card-en.png`, `brand/social-card-pt.png` e `docs/og-card.png`, substituída a animação antiga do `.hero-art` em `docs/index.html`, adicionado cache-buster nos READMEs e removido `user_data.json` do tracking do Git (`.gitignore`).
- **Cartões de Cross-Post, Limpeza Visual do Deck, Performance & Segurança (v1.8.6 — 30 Dez 2026):**
  - *Cartões de cross-post (`js/composer.js`, `js/features.js`, `js/i18n.js`):* faixa de ligação externa dedicada abaixo da foto (`drawExternalPreviewFrame()` com quebra até 2 linhas e truncagem por largura real), moldura suave para imagens verticais em `contain`, bordas e fundo com maior profundidade no tema Papel (Claro), espaçamento equilibrado em posts sem texto, alinhamento vertical óptico dos badges e do rodapé (sem `·` solto), exportação JPEG a `0.95` e cache-bust `?v=2` nos lockups SVG.
  - *Cache de marca (`app.py`):* `/brand/` migrado de *cache-first* para *network-first* no Service Worker (`/sw.js`) e `Cache-Control: no-cache` para evitar logótipos antigos presos no browser.
  - *Modo Deck & Notificações (`app.css`, `js/feeds.js`, `js/i18n.js`, `index.html`):* removido o ponto pulsante flutuante acima do cabeçalho das notificações não lidas, suavizado o fundo colorido de `.notif.fresh` (`7%` + barra `3px`), ocultado o contador redundante `#notifBadgeAll`, badges de filtro mais calmos, faixa de resumo plana sem brilho artificial, removido `✓✓` de `Marcar lidas` e achatadas as barras/cartões redundantes em `Timeline` (evitando truncagem de `Sem boosts`), `Pesquisa` e `Perfil`.
  - *Performance (`app.py`, `app.css`, `js/composer.js`, `js/feeds.js`, `js/features.js`):* cache LRU *thread-safe* em `proxy_fetch_image()` (40 itens / 25 MB / TTL 10 min), reutilização em memória de imagens decodificadas em `loadImgSafe()`, `decoding="async"` nas imagens *lazy-loaded*, redução de `backdrop-filter: blur(18px)` → `blur(8px)` nas superfícies flutuantes, polling consolidado num único intervalo de `60s` com *lazy load* de colunas no arranque, destaque de resposta sem varrer todos os `.post` e `Masto.cache` migrado para `OrderedDict` LRU.
  - *Segurança (`app.py`):* `do_OPTIONS` agora envia `Vary: Origin` e só ecoa `Access-Control-Allow-Origin` quando `Origin` coincide estritamente com `Host`.
- **Polimento de GIFs, CW, Mobile & Tipografia (v1.8.8 — 30 Dez 2026):**
  - *Seletor de GIFs (`js/i18n.js`, `app.css`, `js/composer.js`):* removidos emojis soltos das categorias (`pt`/`en`), barra em linha única com scroll horizontal suave, input mantém a etiqueta localizada ao clicar num chip (enviando o termo em inglês para a API), bordas suaves nos GIFs, grelha inicial fechada em múltiplos de 3 (quando ≥ 9 resultados) e `decoding="async"` nas miniaturas.
  - *CW / Spoiler (`app.css`):* corrigido o alinhamento do `×` em `.rm-sm` (`padding: 0; line-height: 1; .ico` em `12×12px`) e substituído o anel de foco quadrado do input por destaque arredondado em `.cw-row:focus-within`.
  - *Mobile (`app.css`):* `.tl-filter-bar` alinhada com o modo Deck (faixa plana com divisor inferior subtil, sem bordas internas) e `padding-bottom` extra sob o FAB em `#feed` e `#nfeed`.
  - *Tipografia & Espaçamento (`app.css`):* migrados `px` residuais (`body`, `h1`, `.header-deck-add-btn`) para tokens `rem`, afinada hierarquia de `.deck-col-title`, e melhorado respiro interno nos cartões de link (`.ext-info`) e entre cabeçalho/citação nas notificações (`.notif .head` / `.notif-orig-head`).
- **Coerência Mobile & Configurações (v1.8.9 — 30 Dez 2026):**
  - *Notificações mobile (`app.css`):* corrigido o corte de `Seguidores` na 5.ª aba de `#pNotifs .notif-filter-pills` (`padding`, `font-size: 10px`, `letter-spacing: -0.025em`).
  - *Barras unificadas (`app.css`):* `#pSearch .search-box`, `#pNotifs #notifNetPills` e `#pMessages .msg-header-bar` alinhados com o padrão plano da `Timeline` em `< 768px`.
  - *Perfil mobile (`app.css`):* cartões `.profile-account-item` e `.weekly-entry-card` achatados para divisores horizontais subtis e `overflow-wrap: break-word` nos links.
  - *Configurações (`js/i18n.js`, `index.html`, `app.css`):* título encurtado para `Configurações` / `Settings` (1 linha), botão `Guardar` / `Save`, e `#btnBskyLogin` rebaixado para contorno secundário quando o Bluesky já está ligado.
- **Edição Nativa no Bluesky & Correção Mobile (v1.9.0 — 31 Dez 2026):**
  - *Edição Bluesky (`app.py`, `index.html`, `js/features.js`, `js/composer.js`, `js/feeds.js`, `js/i18n.js`, `app.css`):* suporte a edição nativa (`com.atproto.repo.putRecord` com `swapRecord`) respeitando as regras oficiais (janela de 5 min, 1 edição por post, texto até 300 caracteres e `alt text` de imagens/vídeos existentes sem alterar blobs), temporizador ao vivo no modal `#editPostOverlay`, etiqueta `· Editado` no feed e manutenção do fallback *Apagar e editar no compositor* fora da janela ou após edição.
  - *Notificações mobile (`app.css`):* margem horizontal e espaçamento (`padding: 6px 12px 8px; gap: 6px`) em `#pNotifs #notifNetPills` para eliminar o corte lateral nos chips `Ambas`, `Bluesky` e `Mastodon`.
  - *Testes (`tests/test_app.py`):* adicionado `test_bluesky_post_edit_rules_and_alt_text`.
- **Polimento de Coerência Deck, Coluna Única & Mobile (v1.9.1 — 31 Dez 2026):**
  - *Notificações mobile (`app.css`):* alinhado `padding: 8px 14px; gap: 8px;` com `margin: 0 -14px 6px; width: calc(100% + 28px);` em `#pNotifs #notifNetPills`, eliminando o corte lateral residual de `2px` nos chips `Ambas`, `Bluesky` e `Mastodon`.
  - *Publicações agendadas no Deck (`app.css`, `js/composer.js`, `js/i18n.js`):* `.deck-compose-activity` e `.deck-compose-activity-item` achatados com divisores subtis, `tabular-nums` nas datas/horas e rótulos curtos via `describeComposeActivityPreview()` (`Imagem`, `N imagens`, `Vídeo`, `Fio`, `Multimédia`).
  - *Barra lateral Desktop (`app.css`, `js/core.js`):* compactada de 15 para 8 botões essenciais (escondendo utilitários redundantes via CSS sem afetar Mobile/testes), sempre visível no modo `sidebar` (zero salto ao fazer scroll), `blur(8px)` e botão `Ir para o topo` discreto (`opacity: 0.28` → `1` após `scrollY > 120`).
  - *Coluna Única Desktop (`app.css`):* achatadas as barras e cartões da Timeline (`#singleComposeWrap .compose`, `.tl-filter-bar`, `#feed .post:not(.focus)`) e Notificações (`.notif-header-bar`, `#notifNetPills`, `.notif-summary-banner`, `#nfeed .notif`) com divisores horizontais subtis.
- **Editor Dedicado de Alt-Text & Auto-Resize na Edição (v1.9.2 — 1 Jan 2027):**
  - *Compositor e fios (`index.html`, `js/composer.js`, `js/feeds.js`, `js/core.js`, `js/i18n.js`, `app.css`):* novo modal `#altTextModalOverlay` com pré-visualização ampliada (imagem ou vídeo), `<textarea>` multi-linha (`2000` carateres) com contador, botão **Gerar com IA** (`#i-sparkles`), atalhos `Cmd/Ctrl+Enter` e `Escape`, e gatilhos compactos `.prev-alt-trigger` nos cartões (em vez de `<input>` apertados).
  - *Ícone SVG:* substituído o emoji `✨` nos cartões de imagem por `#i-sparkles` (`.prev-ai-quick-btn`), mantendo `.prev-ai-btn` e compatibilidade com geração automática.
  - *Modal de edição de publicação (`js/features.js`, `app.css`):* `#editPostMediaAlts` migrado de `<input>` de linha única para `<textarea rows="2">` com `autoResizeEditAlt()` até `160px` (`font-size: 16px` em `< 768px` para evitar zoom automático no iOS).
- **Liquid Glass Mobile Pill, Scroll Deck macOS & Mockups do Site (v1.9.3 — 2 Jan 2027):**
  - *Cápsula mobile *liquid glass* (`app.css`, `js/composer.js`, `tests/test_app.py`):* `.side-nav-inner` transformada em cápsula flutuante (`border-radius: 999px`, `blur(16px) saturate(165%)`) com *auto-hide* sincronizado no *scroll down* / reabre no *scroll up* e ao chegar ao fundo (`nearBottom`), destaque ativo limpo por cor `--accent` + ícone `stroke-width: 2.2` (sem fundo oval nem truncamento `...` em `Notificações`) e badge ligeiramente afastado do sino.
  - *Scroll horizontal Deck no macOS (`app.css`, `index.html`, `js/composer.js`, `js/features.js`, `js/i18n.js`):* `overscroll-behavior-x: none/contain` contra gestos Back/Forward acidentais, removido `scroll-snap-type: x proximity` no desktop (mantido no iPad), barra horizontal mais legível no hover e setas laterais flutuantes em *liquid glass* (`bottom: 24px`).
  - *Site GitHub Pages (`docs/index.html`):* removidos os 3 vídeos antigos (`demo-*.mp4`, `~2.9 MB`) e substituídos por 3 mockups HTML/CSS interativos instantâneos em PT/EN (Deck, Coluna Única e iPhone PWA).
- **Novo Wordmark Bold, Emoji Autocomplete, Cross-post Vertical/Vídeo & Mockups Clicáveis (v1.9.4 — 2 Jan 2027):**
  - *Branding unificado (`brand/`, `docs/`, `index.html`, `app.css`, `js/composer.js`, `mobile/`):* novo lockup `MastoSky` com tipografia real Bold `700`, *kerning* natural, `viewBox="0 0 436 108"`, estrela do olho reforçada (`+12%`), altura `40px` desktop / `30px` mobile, cache-buster `?v=3` (e `?v=1.9.4` em favicons/cards), novos `social-card-en.png`, `social-card-pt.png` e `docs/og-card.png` (`1200×630`) regenerados com o ícone B2 + novo wordmark.
  - *Autocomplete de emojis (`index.html`, `app.css`, `js/features.js`):* menu `#emojiAcMenu` acionado por `:` (ex.: `:smi`, `:fogo`, `:rocket`) no compositor, fios, edição e DMs, com pesquisa EN/PT, navegação por teclado (`↑`/`↓`, `Enter`/`Tab`, `Escape`) e zero dependências externas.
  - *Cartões de cross-post (`js/composer.js`):* imagens verticais únicas com teto até `1050px` e moldura ajustada à proporção real (fundo *blur* sutil apenas em extremos `< 0.62`); citações com altura proporcional real (`qMediaH` até `640px`/`820px` em vez de `240px` fixo); vídeos carregam a miniatura real (`m.thumb`/`m.poster`) com botão *Play* sobreposto e fallback limpo `"Vídeo anexado"`.
  - *Site GitHub Pages (`docs/index.html`):* todos os separadores, filtros, folha de compor, reações e chip `✓ ALT` totalmente clicáveis nos 3 mockups (Deck, Coluna Única e iPhone PWA).
  - *Manutenção & CI (`d0e5d4c`, `tests/test_app.py`, `.github/workflows/test.yml`):* removidas as tags antigas soltas (`v1.9.22` e `v.1.9.21`), corrigida a *race condition* em `test_bsky_and_masto_search_helpers` (mock por endpoint em vez de lista) e limitado `push:` a `branches: [main]` no CI para evitar execuções duplicadas em tags.

---

## 📋 4. Próximos Passos e Roadmap Pendente

1. **Endurecimento & Performance Complementares (Opcional):**
   - PIN/password opcional em `--lan`/Docker, integridade SHA-256 em `run_self_update()`, `MASTOSKY_PUBLIC_URL` para OAuth atrás de proxy HTTPS, streaming em `/api/download_video`, `hls.min.js` sob demanda, paralelismo em `execute_post_payload()` / `Bluesky.search()`, e limpeza de `aria-label`/ícones `✕` residuais.
2. **Acesso Remoto Seguro & Empacotamento / Mobile Nativo (Opcional):**
   - Documentação complementar Tailscale / Cloudflare Tunnel e avaliação futura de wrapper nativo iOS/iPadOS/Android.

---

## 💡 5. Como Retomar o Trabalho Numa Nova Sessão
O ficheiro `AGENTS.md` na raiz já é carregado automaticamente pelo Antigravity (e agentes compatíveis) com as regras de arquitetura, UX/UI e verificação. Para iniciar uma nova sessão ou trabalhar com outro assistente de IA, podes também enviar:

```text
Olá! Estou a trabalhar no projeto MastoSky (cliente unificado Bluesky + Mastodon).
Por favor lê o ficheiro PROGRESS.md na raiz do projeto para obteres o contexto
completo da arquitetura, das funcionalidades já implementadas e dos próximos passos.
Depois de leres, confirma que estás pronto para continuarmos.
```
