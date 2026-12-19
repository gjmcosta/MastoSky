# MastoSky — Guia de Trabalho para Agentes (`AGENTS.md`)

## 1. Contexto Rápido
- **Projeto:** Cliente web *local-first* unificado para Bluesky e Mastodon (`app.py` em Python 3 stdlib + `index.html`, `app.css` e módulos `js/*.js` em Vanilla JS/CSS).
- **Memória do projeto:** Consulta [`PROGRESS.md`](PROGRESS.md) quando precisares do histórico completo de funcionalidades, decisões e arquitetura.

## 2. Como Trabalhamos (Fluxo Colaborativo)
1. **Idioma e tom:** Comunica sempre em **Português de Portugal (`pt-PT`)**, de forma direta, honesta e sem floreados.
2. **Revisões de UX/UI:** Quando o utilizador partilhar capturas de ecrã ou gravações de vídeo:
   - Faz uma crítica objetiva (usando a skill `checklist-design` quando aplicável), começando pelo que está sólido e apontando apenas problemas reais visíveis em elementos concretos.
   - Evita listar sugestões vagas; propõe correções diretas e acionáveis.
3. **Alinhar antes de implementar:** Sempre que houver dúvidas de produto, mais do que uma abordagem visual ou compromissos de navegação, esclarece com perguntas curtas (com a tua opção recomendada primeiro) antes de editar código.
4. **Iteração focada:** Mantém as alterações contidas ao pedido atual, sem refatorizações paralelas fora de âmbito.

## 3. Regras de Arquitetura, UI & i18n
- **Zero dependências externas:** Não introduzir bibliotecas `pip`, npm, frameworks JS ou CSS externas em runtime.
- **Zero *UI slop*:** Usa exclusivamente ícones vetoriais monolinha do sprite SVG (`#i-*` em `index.html`). Evita emojis soltos em títulos, botões ou cabeçalhos.
- **Hierarquia limpa:** No modo Deck (`body.view-deck`) e no Mobile (`< 768px`), usa fluxos contínuos com divisores horizontais subtis em vez de cartões encaixados uns dentro dos outros.
- **4 contextos obrigatórios:** Qualquer mudança visual deve preservar os 4 modos e ambos os temas (**Claro** e **Escuro**):
  1. **Desktop Deck** (`body.view-deck`, `> 1180px`)
  2. **Desktop Coluna Única** (`body:not(.view-deck)`, `>= 768px`)
  3. **iPad** (`768px–1180px`)
  4. **Mobile** (`< 768px`: Tab Bar fixa de 5 destinos + FAB de compor + escudo de `safe-area-inset-top`)
- **Internacionalização (`I18N` em `js/i18n.js`):** Mantém paridade entre `pt` e `en`. Em botões com `<svg>`, coloca `data-i18n` num `<span>` filho (nunca no `<button>`) para `applyI18n()` não apagar o ícone.
- **Privacidade local:** Nunca incluir dados de `config.json` ou `user_data.json` em documentação ou código.

## 4. Testes e Verificação Obrigatória
- Preserva IDs, classes e hooks validados em `tests/test_app.py`.
- Antes de concluir qualquer alteração em JS, garante que o linter estático `tests/js_lint.py` (`test_index_javascript_no_undeclared_identifiers`) passa sem variáveis não declaradas ou erros de escopo/TDZ.
- Executa a suíte de testes unitários após as alterações:
  - Em macOS sandbox onde `/usr/bin/python3` falhe no shim `xcode-select`, usa `/Library/Developer/CommandLineTools/usr/bin/python3 -m unittest discover -s tests`.
  - Nota: os 3 testes que dependem de DNS externo ou loopback HTTP real (`test_proxy_fetch_image_success`, `test_link_preview_fetch_and_endpoint`, `test_pwa_service_worker_served_and_registered`) só passam fora de sandbox sem rede; todos os restantes testes offline têm de passar a 100%.
