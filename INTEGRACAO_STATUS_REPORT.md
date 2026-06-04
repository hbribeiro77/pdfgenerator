# Integração Status Report → pdfgenerator

Outra aplicação Flask (ex.: Status Report noutra porta) pode gerar o mesmo preview que o botão **Gerar Relatório** da página inicial, **sem** passar pelo formulário de upload.

## URL e servidor

Por omissão o `app.py` arranca em `http://127.0.0.1:5010` (ajuste a porta se mudar).

Endpoint: **`POST /api/import-markdown`**

## Segurança

- Pedidos desde **loopback** (`127.0.0.1`, `::1`, `localhost`) são aceites **sem** token.
- Desde outro host, envie o cabeçalho **`X-Integration-Token`** com o mesmo valor da variável de ambiente **`STATUSREPORT_IMPORT_TOKEN`** (defina-a no ambiente do pdfgenerator).

## Resposta: redirect vs JSON

- **Redirect HTTP 302** para `/preview/<ficheiro>.html` (igual ao fluxo manual), quando **não** se pede JSON.
- **JSON** `{ "success": true, "preview_url": "/preview/..." }` quando:
  - query `?response=json`, ou
  - campo de formulário `response=json` (multipart), ou
  - no corpo JSON o campo `"response": "json"`, ou
  - cabeçalho `Accept: application/json` (preferência sobre `text/html`).

Em erro, com modo JSON ativo, a API devolve `{ "success": false, "error": "..." }` com código HTTP adequado (400, 403, …).

**Nota:** o `/preview/...` depende da **sessão Flask** gravada no **browser** que fez o POST. Para o utilizador ver o preview, o pedido tem de ser feito no browser para o host do pdfgenerator (ex.: `target="_blank"` num form POST, ou abrir a URL após um POST com cookies). Um `fetch` só no **backend** do Status Report grava a sessão no servidor do Status Report, não no browser — nesse caso use a resposta JSON só para lógica interna ou faça o utilizador abrir o `preview_url` numa janela que já tenha cookie (tipicamente mesmo utilizador a abrir link no mesmo browser).

## Corpo `application/json`

Campos obrigatórios: `markdown` (string UTF-8), `selected_template` (ex.: `report_template.html`).

Opcionais: `coluna1_titulo` … `coluna4_titulo`, `suggested_basename` (nome base do `.md` sem extensão; sanitizado), `response` (`json`).

Exemplo com `curl` (preview em JSON; servidor na porta 5010):

```bash
curl -sS -X POST "http://127.0.0.1:5010/api/import-markdown" ^
  -H "Content-Type: application/json" ^
  -H "Accept: application/json" ^
  -d "{\"markdown\": \"## Entregáveis da Sprint\\n\\nTeste.\\n\\n## Projetos da Sprint\\n\\nB.\\n\\n### Tarefas Concluídas\\n\\nC.\\n\\n### Tarefas em Andamento\\n\\nD.\", \"selected_template\": \"report_template.html\", \"response\": \"json\"}"
```

Para seguir o redirect como no browser (guardar cookies entre pedidos):

```bash
curl -sS -c cookies.txt -b cookies.txt -X POST "http://127.0.0.1:5010/api/import-markdown" ^
  -H "Content-Type: application/json" ^
  -d "{\"markdown\": \"...\", \"selected_template\": \"report_template.html\"}" ^
  -L -o NUL -w "%%{url_effective}\n"
```

## Corpo `multipart/form-data`

- Campo de texto `selected_template`.
- Ficheiro no campo `markdown` ou `markdown_file` (extensão `.md`).
- Opcional: `coluna1_titulo`, …, `response=json`.

## Corpo `text/markdown` ou `text/plain`

O corpo inteiro é o Markdown. Obrigatório: `selected_template` em **query** ou em form fields, por exemplo:

`POST http://127.0.0.1:5010/api/import-markdown?selected_template=report_template.html`

Com:

```bash
curl -sS -X POST "http://127.0.0.1:5010/api/import-markdown?selected_template=report_template.html&response=json" ^
  -H "Content-Type: text/markdown; charset=utf-8" ^
  --data-binary @relatorio.md
```

## Templates válidos

Os nomes permitidos são os ficheiros `.html` em `templates/` exceto `index.html` e `preview.html` (ver `get_available_templates()` em `app.py`).
