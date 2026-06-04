# Resumo da Aplicação Geradora de Relatórios (pdfgenerator)

**Objetivo:** Gerar um relatório HTML formatado e personalizável a partir de um arquivo Markdown de entrada e imagens opcionais, com preview interativo (fontes, imagens, blocos de texto flutuantes), persistência de ajustes na sessão do servidor e exportação/importação de estado. Inclui geração de capa HTML e mesclagem de PDFs.

**Referência de UI (modal Markdown):** padrão portado do projeto [Transcribrothers](../transcribrothers) (`d:\claude\defensoria\transcribrothers`).

**Servidor de desenvolvimento:** `python app.py` → `http://127.0.0.1:5010` (porta fixa em `app.py`).

---

## Stack

| Camada | Tecnologia |
|--------|------------|
| Backend | Python 3, **Flask** |
| Markdown → HTML (relatório) | biblioteca `markdown` |
| PDF | `pypdf` (mesclagem) |
| Frontend preview | JavaScript modular (vanilla), **marked.js** (CDN) na modal MD |
| Persistência | Sessão Flask + ficheiros em `generated_html/project_data/` e `uploads/` |
| Testes | `unittest` em `tests/` (`test_import_markdown_integracao_status_report_http.py`) |

---

## Fluxo principal (jornada do usuário)

1. **`/` (`templates/index.html`)** — Formulário: relatório sprint (MD + imagens + template), capa simples ou mesclar PDFs.
2. **`POST /gerar`** — Salva MD e imagens, extrai seções (`configuracoes_extracao_markdown.py` / `MAPEAMENTO_TITULOS_MD`), gera HTML em `generated_html/`, grava metadados na sessão, redireciona para **`/preview/<html>`**.
3. **Preview interativo** — Iframe com HTML base (`/view/<filename>`), barra de ferramentas (fontes, imagens, texto, salvar/carregar/resetar ajustes, editar MD).
4. **`POST /download_custom/<filename>`** — HTML final autocontido (imagens Base64, estilos aplicados).

**Integração externa:** `POST /api/import-markdown` — outra app (ex.: Status Report) envia Markdown e abre o mesmo preview sem passar pelo formulário. Ver [INTEGRACAO_STATUS_REPORT.md](INTEGRACAO_STATUS_REPORT.md) (token `STATUSREPORT_IMPORT_TOKEN`, CORS loopback).

---

## Preview — arquitetura JavaScript (`static/js/`)

| Script | Responsabilidade |
|--------|------------------|
| `preview-state-utils.js` | Estado do preview (ajustes, coleta/aplicação) |
| `preview-iframe-interaction-utilities.js` | DOM do iframe, injeção de estilos |
| `preview-text-block-management.js` | Blocos de texto flutuantes |
| `preview-session-management.js` | APIs de sessão (salvar/carregar) |
| `preview-reset-logic.js` | Reset de ajustes |
| `preview-local-file-operations.js` | Import/export JSON local |
| `preview-main-logic-and-event-handlers.js` | Orquestração principal; evento `mainLogicReady` |
| `preview-markdown-editor.js` | Modal de edição Markdown (orquestração) |

### Modal Markdown (estilo Transcribrothers)

Substitui o antigo editor **CodeMirror**. Duas colunas: textarea + preview ao vivo.

| Módulo | Função |
|--------|--------|
| `modulo-util-aplicar-formatacao-markdown-selecao-textarea-edicao-pdfgenerator.js` | Toolbar (negrito, listas, H2, tabela, etc.) |
| `modulo-util-contexto-cursor-markdown-pdfgenerator.js` | Linha/bloco/seção ativa; âncoras no HTML do preview |
| `modulo-util-localizar-linha-markdown-ao-clicar-preview-pdfgenerator.js` | Clique no preview → cursor no editor |
| `modulo-sincronizacao-espelho-cursor-textarea-markdown-editor-pdfgenerator.js` | Marcador de caret no editor; rolagem extra inferior (`40vh`) |
| `modulo-sincronizacao-espelhamento-editor-para-preview-markdown-pdfgenerator.js` | **Espelhamento editor → preview** (scroll, destaque de bloco, debounce) |
| `modulo-historico-undo-redo-markdown-editor-modal-pdfgenerator.js` | Undo/redo na modal (`Ctrl+Z` / `Ctrl+Y`) |

**CSS:** `static/css/modal-edicao-markdown-duas-colunas-estilo-transcribrothers-pdfgenerator.css`

**Comportamentos da modal:**
- Switch **Espelhar preview** (persistido em `localStorage`: `pdfgenerator.modal-md-edit.espelhamento-editor-para-preview`)
- **Espelhar agora** / `Ctrl+Shift+P` — alinha preview ao cursor mesmo após rolagem manual no preview
- Clique no **preview** → posiciona cursor no **editor** (espelhamento reverso preview → editor); rolagem manual no preview pausa o espelhamento contínuo editor → preview
- Confirmação **Descartar alterações?** só com mudanças reais; overlay da modal não fecha ao clicar fora
- Layout mobile: alternar editor / preview

**Carregamento do Markdown (ordem):** sessão (`project_session.json`) → cache em memória → ficheiro em `uploads/`. Ao salvar ajustes ou MD, o `.md` em `uploads/` é sincronizado (`atualizar_conteudo_ficheiro_markdown_existente`).

**Salvar MD na modal:** `save_session_adjustments` → `POST /update_markdown` (lê conteúdo da sessão) → recarrega iframe e reaplica ajustes.

---

## Rotas principais (`app.py`)

| Rota | Método | Uso |
|------|--------|-----|
| `/gerar` | POST | Gera relatório inicial |
| `/preview/<filename>` | GET | Página de preview |
| `/view/<filename>` | GET | HTML no iframe |
| `/get_markdown/<path>` | GET | Conteúdo MD (sessão / ficheiro) |
| `/update_markdown/<path>` | POST | Atualiza MD e regenera HTML base |
| `/api/save_session_adjustments` | POST | JSON de ajustes + imagens de sessão |
| `/api/load_session_adjustments` | GET | Restaura ajustes |
| `/api/clear_session_adjustments` | POST | Limpa ajustes |
| `/api/import-markdown` | POST | Integração Status Report |
| `/download_custom/<filename>` | POST | HTML final para download |
| `/merge_pdfs` | POST | Mescla PDFs |
| `/gerar_capa` | POST | Capa HTML |

---

## Estrutura do projeto

```
.
├── app.py
├── requirements.txt
├── resumo.md
├── repositorio.md
├── INTEGRACAO_STATUS_REPORT.md
├── configuracoes_extracao_markdown.py
├── validadores_de_arquivos_para_upload.py
├── gerenciador_de_arquivos_de_relatorio.py
├── logica_de_geracao_de_relatorio_markdown.py
├── logica_de_mesclagem_de_arquivos_pdf.py
├── logica_de_geracao_de_pagina_de_capa.py
├── processador_dados_preview.py
├── template_analyzer.py
├── uploads/                    # MD enviados (gitignore em dev)
├── generated_html/             # HTML gerado + project_data (gitignore)
├── templates/
│   ├── index.html
│   ├── preview.html
│   ├── report_template.html
│   └── capa.html
├── static/
│   ├── css/
│   │   └── modal-edicao-markdown-duas-colunas-estilo-transcribrothers-pdfgenerator.css
│   └── js/                     # ver tabelas acima
└── tests/
```

---

## Módulos Python (backend)

- **`gerenciador_de_arquivos_de_relatorio.py`** — Salvar MD, imagens, sincronizar conteúdo MD existente.
- **`logica_de_geracao_de_relatorio_markdown.py`** — Extração por seções, `gerar_html_string`.
- **`processador_dados_preview.py`** — Aplica ajustes do preview no HTML de download.

---

## Em resumo

Ferramenta Flask para relatórios HTML a partir de Markdown, com preview rico e modal de edição MD alinhada ao Transcribrothers (duas colunas, formatação, undo/redo, espelhamento bidirecional editor ↔ preview). Ajustes persistem em `project_session.json`; integração HTTP com Status Report via `/api/import-markdown`.

**Documentação relacionada:** [repositorio.md](repositorio.md) (setup, testes, push), [INTEGRACAO_STATUS_REPORT.md](INTEGRACAO_STATUS_REPORT.md).
