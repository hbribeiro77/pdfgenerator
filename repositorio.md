# Repositório pdfgenerator

Guia para rodar em desenvolvimento e publicar alterações (Windows / PowerShell). Resumo do produto: [resumo.md](resumo.md).

## Pré-requisitos

- **Python 3.10+**
- (Opcional) **Node** — só se usar dependências em `package.json` (`@stagewise/toolbar`); a modal MD usa **marked.js** via CDN no `preview.html`.

## Primeira vez (checklist)

1. Abrir a pasta `d:\claude\defensoria\pdfgenerator` (ou clone após configurar remoto).
2. Criar ambiente virtual e instalar dependências:

```powershell
cd d:\claude\defensoria\pdfgenerator
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install pytest
```

3. Subir o servidor:

```powershell
.\.venv\Scripts\Activate.ps1
python app.py
```

4. Abrir `http://127.0.0.1:5010`, gerar um relatório e testar o preview e a modal **Editar Markdown**.

### Integração Status Report

- Definir `STATUSREPORT_IMPORT_TOKEN` no ambiente do pdfgenerator se a integração vier de host não loopback.
- Detalhes: [INTEGRACAO_STATUS_REPORT.md](INTEGRACAO_STATUS_REPORT.md).

## Testes

```powershell
cd d:\claude\defensoria\pdfgenerator
.\.venv\Scripts\Activate.ps1
python -m pytest tests\ -q
```

## Git e push (!push)

O projeto pode não ter `.git` na primeira máquina. Passos típicos:

### 1. Verificar estado

```powershell
cd d:\claude\defensoria\pdfgenerator
git status
git remote -v
```

### 2. Inicializar (só na primeira vez)

```powershell
git init
git branch -M main
```

O `.gitignore` na raiz exclui `.venv/`, `node_modules/`, `__pycache__/`, `generated_html/`, `uploads/`, caches de teste, etc.

### 3. Commit

```powershell
git add .
git status
git commit -m "Descrição clara da alteração."
```

Não commitar segredos (`.env`, tokens).

### 4. Remoto

Configure `origin` conforme o repositório da sua organização:

```powershell
# Se já existir um remote errado:
git remote remove origin

git remote add origin https://github.com/SEU_USUARIO/pdfgenerator.git
# ou GitLab self-hosted da Defensoria
```

**Importante:** o repositório remoto precisa existir antes do primeiro push (repositório vazio, sem README, se for o primeiro envio). Exemplo no GitHub: *New repository* → nome `pdfgenerator` → criar → depois `git push -u origin main`.

O remoto `https://github.com/hbribeiro77/pdfgenerator.git` foi testado e **ainda não existe** no GitHub (erro *Repository not found*). Ajuste a URL ou crie o repositório e repita o push.

### 5. Push

```powershell
git push -u origin main
```

Em branch de feature:

```powershell
git push -u origin nome-da-branch
```

### Credenciais

Use o método já configurado na máquina (Git Credential Manager, SSH, PAT). Em GitLab Defensoria, siga a política interna de acesso.

## O que não versionar

- Conteúdo gerado em `generated_html/` e uploads em `uploads/`
- `.venv/`, `node_modules/`
- Ficheiros locais com tokens

## Projetos relacionados

| Projeto | Caminho | Relação |
|---------|---------|---------|
| Transcribrothers | `..\transcribrothers` | UI de referência da modal Markdown |
| Status Report v2 | `..\statusreportv2` | Pode enviar MD via `/api/import-markdown` |
