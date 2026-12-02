# MastoSky — Especificação de Iconografia (`ICONS.md`)

## Origem
Evolução da iconografia de constelação definida em `brand/BRAND.md` para o estilo **Constelação + Duotone Subtil** (Candidato C), alinhado à tipografia `system-ui` da interface, aos raios de controlo de `8–10px` e às superfícies em camadas dos temas claro e escuro (`--card`, `--surface-1`, `--surface-2`).

## Regras (em unidades do `viewBox`)
- **Canvas:** `24×24` (`viewBox="0 0 24 24"`), área ativa padrão `3.5..20.5` (`17×17`), com excessos ópticos controlados até `2.8..21.2` para círculos, engrenagens e pontas diagonais.
- **Vista:** ortográfica frontal (sem projeção isométrica).
- **Construção:** até 3 camadas coordenadas usando exclusivamente `currentColor` (exceção para os indicadores de rede `#i-net-*`):
  1. **Camada duotone** nos corpos fechados: `fill="currentColor" stroke="none" style="fill-opacity:var(--ico-duo,0.16)"` (`0.18` nos anéis pequenos de `thread`, `scissors` e halo de `net-masto`/`net-bsky`). Quando existe um nó interior, a camada duotone usa `fill-rule="evenodd"` com um recorte circular (`r_nó + 0.45`) para que a opacidade nunca se sobreponha ao nó nem ao estado ativo.
  2. **Traço principal:** `fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"`.
  3. **Nó de constelação contextual:** `<circle r="1.2..2.35" fill="currentColor" stroke="none"/>` apenas onde enriquece o objeto (sol em `image`, badalo em `bell`, fechadura em `vis-private`/`vis-unlisted`, centro em `settings`, lareira em `home`, estrela em `bookmark`/`sparkles`, ponto central em `thread`, marcadores em `poll`/`list`). Nos ícones preenchíveis com nó interior (`home`, `flame`, `message`, `bookmark`), o nó usa `style="fill-opacity:var(--ico-node,1)"` para abrir um recorte limpo em espaço negativo quando `--ico-duo: 1; --ico-node: 0`. Ícones abertos ou utilitários (`arrow-*`, `close`, `plus`, `check-all`, `repost`, `no-boosts`, `reply`, `heart`, `refresh`, `download`, `upload`, `share`, `scissors`, `tag`) não levam pontos forçados.
- **Cantos e extremidades:** extremidades e junções sempre redondas (`round`). Raios: `rx="3"`–`3.2` em contentores primários (`image`, `gif`, `keyboard`, `phone`, `vis-direct`, `calendar-clock`, `clipboard`), `rx="2"`–`2.3` em contentores médios (`home`, `bookmark`, `vis-private`, `vis-unlisted`, `view-single`, `draft`, `folder`, `trash`, `message`), `rx="1.2"`–`1.5` em painéis internos compactos (`view-deck`).
- **Espaço negativo e folgas mínimas:** `≥ 1.2` unidades entre traços e recortes (`≥ 1` pixel físico a `16px`).
- **Modificadores:** emblemas de canto (`calendar-clock`) e barras diagonais (`no-boosts`, `cw`) abrem folga limpa no objeto base em vez de cruzar diretamente por cima do traço sem separação visual.

## Tamanhos no Produto
Escala única `24×24` afinada para legibilidade nítida a `16px` e equilíbrio visual até `36px`:
- `12px`: `.post-vis-lock .ico`, `.msg-new-btn .ico`
- `14px`: `#tlFilterBar`, `.notif-filter-pills`, `.deck-compose-activity-item .ico`, `.search-sec-title .ico`, `#exportDraftsBtn .ico`
- `16px`: barra `.acts` nos posts, `.search-btn .ico`, `.settings-nav-ico .ico`, `.setup-sec-title .ico`, `.panel-action-btn .ico`
- `18px`: `.header-nav-btn .ico`, `.tab .tab-ico`, títulos de modais com ícone
- `20px`: `.compose-tools .tool .ico`, `#sideNavRail` (desktop e Tab Bar mobile), `.msg-send-btn .ico`
- `22px`: `#sideComposeBtn` (FAB mobile), `.ext-placeholder`
- `36–38px`: estados vazios (Guardados, Rascunhos, Agendados, Mensagens)

## Partes Partilhadas (coordenadas exatas em `24×24`)
- **Engrenagem 6 lóbulos (`settings`):**
  `M9.2 6.03 Q9.82 5.67 9.91 4.89 L10.06 3.67 Q10.15 2.89 11.19 2.89 L12.81 2.89 Q13.85 2.89 13.94 3.67 L14.09 4.89 Q14.18 5.67 14.8 6.03 L15.78 6.58 Q16.4 6.94 17.12 6.63 L18.25 6.15 Q18.97 5.84 19.49 6.74 L20.3 8.15 Q20.82 9.05 20.19 9.52 L19.21 10.25 Q18.58 10.72 18.58 11.44 L18.58 12.56 Q18.58 13.28 19.21 13.75 L20.19 14.48 Q20.82 14.95 20.3 15.85 L19.49 17.26 Q18.97 18.16 18.25 17.85 L17.12 17.37 Q16.4 17.06 15.78 17.42 L14.8 17.97 Q14.18 18.33 14.09 19.11 L13.94 20.33 Q13.85 21.11 12.81 21.11 L11.19 21.11 Q10.15 21.11 10.06 20.33 L9.91 19.11 Q9.82 18.33 9.2 17.97 L8.22 17.42 Q7.6 17.06 6.88 17.37 L5.75 17.85 Q5.03 18.16 4.51 17.26 L3.7 15.85 Q3.18 14.95 3.81 14.48 L4.79 13.75 Q5.42 13.28 5.42 12.56 L5.42 11.44 Q5.42 10.72 4.79 10.25 L3.81 9.52 Q3.18 9.05 3.7 8.15 L4.51 6.74 Q5.03 5.84 5.75 6.15 L6.88 6.63 Q7.6 6.94 8.22 6.58 Z`
- **Contentor `rx="3.2"`:** `x="3.5" y="4.5" width="17" height="15" rx="3.2"` (`image`, `gif`).
- **Corpo de cadeado (`vis-private`, `vis-unlisted`):** `rect x="5" y="10.5" width="14" height="10" rx="2.2"`, arco `M8 10.5 V7.2 A4 4 0 0 1 16 7.2`, fechadura `(12, 15.5) r="1.55"`.
- **Fita de marcador (`bookmark`, `bookmark-fill`):** `M6 5.5 A2.2 2.2 0 0 1 8.2 3.3 H15.8 A2.2 2.2 0 0 1 18 5.5 V20.2 L12 16.3 L6 20.2 Z`, nó `(12, 8.6) r="1.35"`.
- **Setas (`arrow-up`, `arrow-left`, `arrow-right`):** eixo `5..19` centrado em `12`, ponta de `±6.5` unidades.
- **Nós de rede (`net-both`, `net-masto`, `net-bsky`):** Mastodon em `(6.5, 15.5)` `#6364FF` e Bluesky em `(17.5, 8.5)` `#0085FF`, raio `3.3` ativo / `2.3` oco inativo.

## Decisões
- **Sprite único em `index.html`:** mantém a arquitetura sem build e sem dependências externas do MastoSky, substituindo também os blocos `ICONS` e `NOTIF_ICONS` de `app.js` por `<use href="#i-..."/>`.
- **Variáveis CSS inline (`style="fill-opacity:var(--ico-duo,0.16)"`):** escolhidas em vez de atributos XML de apresentação para garantir resolução fiável dentro da shadow tree de `<use>` no Safari/iOS WebKit.
- **Marcas oficiais excluídas:** `#i-brand-bsky` e `#i-brand-masto` permanecem intactos.
- **`#i-bookmark-fill` mantido:** preservado como símbolo sólido explícito para compatibilidade com `tests/test_app.py` e `ICONS.bookmarkFill`.
- **`#i-gif` tipográfico:** mantém o monograma geométrico `GIF` dentro da moldura arredondada por ser a convenção imediatamente reconhecível num compositor social.

## Vizinhos de Referência
Para verificar qualquer ícone novo lado a lado: `home`, `bell`, `image`, `settings`.
