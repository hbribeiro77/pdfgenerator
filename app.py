import re
import os
import json # Importar json
from datetime import date
from flask import Flask, request, render_template_string, redirect, url_for, flash, send_from_directory, render_template, session, send_file, jsonify, current_app, make_response
import werkzeug.utils
import traceback # Adicionar import
import base64 # Importar base64
import mimetypes # Importar mimetypes
import urllib.parse # Importar urllib.parse
from io import BytesIO # Importar BytesIO para PDF em memória
from pypdf import PdfWriter # Usar apenas o Writer
import shutil # Importar shutil para rmtree

# Importa as funções de validação do novo módulo
from validadores_de_arquivos_para_upload import allowed_file, allowed_image_file
# Importa as configurações de extração do Markdown
from configuracoes_extracao_markdown import (
    SECOES_COLUNAS,
    MAPEAMENTO_TITULOS_MD,
    gerar_conteudo_markdown_minimo_pipeline,
)
# Importar a nova função de mesclagem de PDF
from logica_de_mesclagem_de_arquivos_pdf import mesclar_pdfs_recebidos
# Importar a nova função de geração de capa
from logica_de_geracao_de_pagina_de_capa import gerar_e_salvar_capa_html
# Importar as funções de geração de relatório
from logica_de_geracao_de_relatorio_markdown import extrair_dados_markdown, gerar_html_string
# Importar as funções de gerenciamento de arquivos
from gerenciador_de_arquivos_de_relatorio import (
    salvar_arquivo_markdown,
    salvar_conteudo_markdown_em_ficheiro,
    atualizar_conteudo_ficheiro_markdown_existente,
    criar_subpasta_imagens,
    salvar_imagens_upload,
    salvar_novas_imagens_preview
)
# Importar o novo processador de dados do preview
from processador_dados_preview import processar_dados_customizados
# Importa o novo analisador
from template_analyzer import analyze_template_variables

# --- Configuração do Flask ---
app = Flask(__name__)
app.config['UPLOAD_FOLDER'] = 'uploads'
# Criar também uma pasta para os HTMLs gerados
app.config['GENERATED_FOLDER'] = 'generated_html'
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024 # << Aumenta limite para 16MB
app.secret_key = 'super secret key' # Necessário para flash messages
app.config['PROJECT_DATA_FOLDER'] = os.path.join(app.config['GENERATED_FOLDER'], 'project_data') # <<< REINTRODUZIDO
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)
os.makedirs(app.config['GENERATED_FOLDER'], exist_ok=True)
os.makedirs(app.config['PROJECT_DATA_FOLDER'], exist_ok=True) # <<< REINTRODUZIDO
# Garante que a pasta templates exista para o preview.html
os.makedirs('templates', exist_ok=True)

# --- Funções Auxiliares ---
def get_available_templates():
    """Lista arquivos .html na pasta templates, excluindo alguns específicos."""
    try:
        all_files = os.listdir('templates')
        # Filtra apenas .html e exclui os que não são templates de relatório
        report_templates = [f for f in all_files if f.endswith('.html') and f not in ['preview.html', 'index.html']]
        print(f"LOG: Templates de relatório encontrados: {report_templates}")
        return report_templates
    except FileNotFoundError:
        print("AVISO: Pasta 'templates' não encontrada.")
        return []
    except Exception as e:
        print(f"Erro ao listar templates: {e}")
        return []


def get_session_adjustment_filename(report_html_filename):
    """Gera o nome do ficheiro de ajustes de sessão a partir do nome do HTML do relatório."""
    if not report_html_filename or not isinstance(report_html_filename, str):
        return None
    base_name = report_html_filename.replace(".html", "")
    return f"{base_name}.project_session.json"


def _titulo_relatorio_de_estado_ou_default(estado_dict, default_titulo):
    """Lê a chave ``documentTitle`` (guardada no JSON de ajustes do preview) se existir e for não vazia."""
    if not isinstance(estado_dict, dict):
        return default_titulo
    t = estado_dict.get("documentTitle")
    if t is not None and str(t).strip():
        return str(t).strip()
    return default_titulo


def titulo_relatorio_desde_ficheiro_project_session_ou_default(
    app_config, report_html_filename, default_titulo
):
    """Lê o título do ficheiro ``*.project_session.json`` em `project_data`, se existir."""
    try:
        session_file_basename = get_session_adjustment_filename(report_html_filename)
        if not session_file_basename:
            return default_titulo
        safe = werkzeug.utils.secure_filename(session_file_basename)
        session_file_path = os.path.join(app_config["PROJECT_DATA_FOLDER"], safe)
        if not os.path.exists(session_file_path):
            return default_titulo
        with open(session_file_path, "r", encoding="utf-8") as f:
            return _titulo_relatorio_de_estado_ou_default(json.load(f), default_titulo)
    except Exception as e:
        print(f"AVISO (titulo_relatorio_desde_ficheiro): {e}")
    return default_titulo


def _endereco_cliente_loopback():
    addr = request.remote_addr
    return addr in (None, "127.0.0.1", "::1", "localhost")


def importacao_integracao_autorizada():
    """True se pedido de importação externa é permitido (loopback ou token X-Integration-Token)."""
    if _endereco_cliente_loopback():
        return True
    expected = os.environ.get("STATUSREPORT_IMPORT_TOKEN")
    if expected and request.headers.get("X-Integration-Token") == expected:
        return True
    return False


def _cors_levantar_cabecalhos_para_origin_loopback():
    """
    Status Report noutro porto (ex.: 5000) chama a API noutro porto (5010): o browser
    exige CORS e credentials para a sessão do Flask (cookie) ficar no navegador.
    """
    origin = request.headers.get("Origin")
    if not origin:
        return
    from urllib.parse import urlparse
    h = (urlparse(origin).hostname or "").lower()
    if h in ("127.0.0.1", "localhost", "::1"):
        return {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
            "Access-Control-Allow-Headers": "Content-Type, X-Integration-Token, Accept",
            "Access-Control-Allow-Methods": "POST, OPTIONS",
        }
    return None


@app.after_request
def _cors_import_markdown_after_request(response):
    if request.path != "/api/import-markdown":
        return response
    extra = _cors_levantar_cabecalhos_para_origin_loopback()
    if not extra:
        return response
    for k, v in extra.items():
        response.headers[k] = v
    return response


def importacao_prefere_resposta_json(corpo_json_ja_lido=None):
    """Contrato: ?response=json, campo form response=json, campo ``response`` no JSON já lido, ou Accept: application/json.

    Não chama ``request.get_json()`` aqui para não consumir o stream antes da rota ler o corpo.
    """
    if (request.args.get("response") or "").lower() == "json":
        return True
    if (request.form.get("response") or "").lower() == "json":
        return True
    if isinstance(corpo_json_ja_lido, dict) and str(corpo_json_ja_lido.get("response", "")).lower() == "json":
        return True
    best = request.accept_mimetypes.best_match(["application/json", "text/html"])
    return best == "application/json"


def montar_titulos_colunas_customizados_de_formulario(formulario):
    """Lê coluna1_titulo…coluna4_titulo do mesmo contrato que o formulário web."""
    return montar_titulos_colunas_customizados_de_form_e_dict_opcional(formulario, None)


def montar_titulos_colunas_customizados_de_form_e_dict_opcional(formulario, data_json_opcional):
    """Form (multipart) tem prioridade; campos em `data_json_opcional` (dict) usados se a chave não existir no form."""
    d = data_json_opcional if isinstance(data_json_opcional, dict) else {}

    def g(chave, padrao_hard):
        if formulario is not None and chave in formulario:
            raw = formulario.get(chave)
            stripped = ("" if raw is None else str(raw)).strip()
            if stripped:
                return stripped
            return None
        if chave in d and d.get(chave) is not None and str(d.get(chave)).strip():
            return str(d.get(chave)).strip()
        return padrao_hard

    custom_column_titles = {
        "Entregáveis da Sprint": g("coluna1_titulo", "Entregáveis da Sprint"),
        "Projetos da Sprint": g("coluna2_titulo", "Projetos da Sprint"),
        "Manutenção – Concluídas": g("coluna3_titulo", "Manutenção Concluída"),
        "Manutenção – Não concluídas": g("coluna4_titulo", "Manutenção Não Concluída"),
    }
    return {k: (v if v else None) for k, v in custom_column_titles.items()}


def executar_pipeline_geracao_relatorio_preview(
    filepath_md,
    filename_md,
    filename_md_base,
    selected_template,
    uploaded_image_paths,
    custom_column_titles,
):
    """Após o .md estar gravado e as imagens iniciais listadas.

    Reutilizado por POST /gerar e POST /api/import-markdown.
    Devolve ('ok', nome_ficheiro_html) ou ('erro', mensagem_para_flash_ou_json).
    """
    cfg = current_app.config
    filename_html = filename_md_base + ".html"
    filepath_html = os.path.join(cfg["GENERATED_FOLDER"], filename_html)

    markdown_source_is_content_string = False
    markdown_source_data = filepath_md

    session_file_basename = get_session_adjustment_filename(filename_html)
    session_file_path = os.path.join(cfg["PROJECT_DATA_FOLDER"], session_file_basename)

    print(f"LOG (pipeline): Verificando sessão project em: {session_file_path}")
    if os.path.exists(session_file_path):
        try:
            with open(session_file_path, "r", encoding="utf-8") as f_sess:
                session_data = json.load(f_sess)
            if session_data.get("markdownContent"):
                print(
                    "LOG (pipeline): markdownContent na sessão em disco — usado como fonte da extração inicial."
                )
                markdown_source_data = session_data["markdownContent"]
                markdown_source_is_content_string = True
        except Exception as e:
            print(f"AVISO (pipeline): Erro ao ler sessão '{session_file_path}': {e}. Usando ficheiro .md.")

    try:
        dados = extrair_dados_markdown(
            markdown_source_data,
            SECOES_COLUNAS,
            MAPEAMENTO_TITULOS_MD,
            is_content_string=markdown_source_is_content_string,
        )
        if not dados or not dados.get("colunas"):
            msg = "Erro ao extrair dados ou nenhuma secção encontrada no Markdown."
            print(f"ERRO (pipeline): {msg}")
            return "erro", msg

        data_hoje = date.today().strftime("%d/%m/%Y")
        default_titulo = f"Report Sprint Review ({data_hoje})"
        titulo_final = titulo_relatorio_desde_ficheiro_project_session_ou_default(
            cfg, filename_html, default_titulo
        )

        try:
            html_content = gerar_html_string(
                render_template_func=render_template,
                generated_folder_path=cfg["GENERATED_FOLDER"],
                titulo_relatorio=titulo_final,
                dados_extraidos=dados,
                titulos_colunas_ordenadas=SECOES_COLUNAS,
                template_filename=selected_template,
                image_paths=uploaded_image_paths,
                custom_column_titles=custom_column_titles,
            )
        except Exception as e_render:
            print(f"Erro ao gerar HTML (pipeline): {e_render}")
            return "erro", f"Erro técnico ao gerar o preview do relatório: {e_render}"

        try:
            with open(filepath_html, "w", encoding="utf-8") as f_html:
                f_html.write(html_content)
            print(
                f"LOG (pipeline): HTML '{filename_html}' (template '{selected_template}') gravado em '{filepath_html}'"
            )
        except Exception as e_write:
            print(f"Erro ao gravar HTML: {e_write}")
            return "erro", f"Erro ao gravar o relatório HTML: {e_write}"

        session[filename_html] = filename_md
        session[f"{filename_html}_template"] = selected_template
        session[f"{filename_html}_images"] = uploaded_image_paths
        titles_para_sessao = {k: v for k, v in custom_column_titles.items() if v}
        if titles_para_sessao:
            session[f"{filename_html}_custom_titles"] = titles_para_sessao
        elif f"{filename_html}_custom_titles" in session:
            session.pop(f"{filename_html}_custom_titles", None)

        print(
            f"LOG (pipeline): Sessão associada a '{filename_html}' — MD='{filename_md}', imagens={uploaded_image_paths}"
        )
        return "ok", filename_html

    except Exception as e:
        print(f"Erro durante o pipeline de geração: {e}")
        return "erro", f"Ocorreu um erro ao processar os ficheiros: {e}"


# --- Lógica de Geração do Relatório (Movida para módulo externo) ---
# As funções extrair_dados_markdown e gerar_html_string agora estão em
# logica_de_geracao_de_relatorio_markdown.py

# --- Rotas do Flask ---

@app.route('/', methods=['GET'])
def index():
    """Exibe o formulário de upload usando o template index.html."""
    templates_disponiveis = get_available_templates()
    current_date_str = date.today().strftime('%b/%Y') # Calcula a data aqui (para capa)
    # *** NOVO: Calcular data para placeholder do título do relatório ***
    report_title_date_str = date.today().strftime("%d/%m/%Y")
    # *** FIM NOVO ***
    # Agora usa render_template para o formulário, passando a data
    return render_template('index.html',
                           templates=templates_disponiveis,
                           current_date_str=current_date_str, # Passa a data para o template (capa)
                           report_title_date_str=report_title_date_str) # *** NOVO: Passa a data para o placeholder ***

@app.route('/gerar', methods=['POST'])
def gerar_relatorio():
    """Processa upload de MD e Imagens, salva, gera HTML inicial e redireciona.
    O ficheiro .md é opcional: sem anexo, grava-se um markdown mínimo (secções
    mapeadas vazias) e gera o mesmo fluxo.
    """
    file_md = request.files.get("markdown_file")
    sem_ficheiro_md = (
        not file_md
        or file_md.filename is None
        or (isinstance(file_md.filename, str) and not file_md.filename.strip())
    )
    if not sem_ficheiro_md and not allowed_file(file_md.filename):
        flash("Tipo de arquivo Markdown inválido. Use apenas .md")
        return redirect(url_for("index"))

    selected_template = request.form.get('selected_template')
    if not selected_template:
        flash('Nenhum template selecionado.')
        return redirect(url_for('index'))
    available_templates = get_available_templates()
    if selected_template not in available_templates:
        flash(f'Template inválido selecionado: {selected_template}')
        return redirect(url_for('index'))

    # Processamento de Nomes e Caminhos (Refatorado)
    try:
        if sem_ficheiro_md:
            filename_md_base, filename_md, filepath_md = salvar_conteudo_markdown_em_ficheiro(
                gerar_conteudo_markdown_minimo_pipeline(),
                app.config["UPLOAD_FOLDER"],
                None,
            )
        else:
            filename_md_base, filename_md, filepath_md = salvar_arquivo_markdown(
                file_md, app.config["UPLOAD_FOLDER"]
            )
        # Criar subpasta de imagens usando a função externa
        image_subdir_name, image_folder_path = criar_subpasta_imagens(
            app.config['GENERATED_FOLDER'], filename_md_base
        )
    except RuntimeError as e_file_setup: # Captura erro do gerenciador
        flash(str(e_file_setup))
        return redirect(url_for('index'))

    # Processamento e Salvamento das Imagens (Refatorado)
    image_files = request.files.getlist('image_files')
    uploaded_image_paths = salvar_imagens_upload(
        image_files, image_folder_path, image_subdir_name, allowed_image_file
    )

    custom_column_titles = montar_titulos_colunas_customizados_de_formulario(request.form)

    status, payload = executar_pipeline_geracao_relatorio_preview(
        filepath_md,
        filename_md,
        filename_md_base,
        selected_template,
        uploaded_image_paths,
        custom_column_titles,
    )
    if status == "ok":
        return redirect(url_for("preview", filename=payload))
    flash(payload)
    return redirect(url_for("index"))


@app.route("/api/import-markdown", methods=["POST", "OPTIONS"])
def api_import_markdown():
    """Importação programática (ex.: Status Report): grava .md, corre o mesmo pipeline que /gerar, redireciona ou JSON.

    Segurança: pedidos permitidos a partir de loopback (127.0.0.1, ::1) ou com cabeçalho
    ``X-Integration-Token`` igual à variável de ambiente ``STATUSREPORT_IMPORT_TOKEN``.

    Contrato de resposta JSON: ``?response=json``, campo ``response=json`` (form),
    ``\"response\": \"json\"`` no corpo JSON, ou ``Accept: application/json``.

    Corpos suportados:
    - ``application/json``: ``markdown``, ``selected_template`` (obrigatórios); opcionais:
      ``coluna1_titulo``…``coluna4_titulo``, ``suggested_basename``, ``response``.
    - ``multipart/form-data``: ``selected_template``, ficheiro ``markdown`` ou ``markdown_file`` (.md);
      opcionais: títulos de colunas como no formulário web.
    - ``text/markdown`` (ou ``text/plain``): corpo = Markdown; ``selected_template`` obrigatório em query
      (``?selected_template=report_template.html``) ou no form.
    """
    if request.method == "OPTIONS":
        return make_response("", 204)

    corpo_json = None
    if "application/json" in (request.content_type or "").lower():
        corpo_json = request.get_json(silent=True)

    wants_json = importacao_prefere_resposta_json(corpo_json)

    if not importacao_integracao_autorizada():
        if wants_json:
            return jsonify(success=False, error="Não autorizado: use 127.0.0.1 ou cabeçalho X-Integration-Token válido."), 403
        return "Forbidden\n", 403, {"Content-Type": "text/plain; charset=utf-8"}

    selected_template = None
    markdown_text = None
    suggested_basename = None
    data_json = None

    ct = (request.content_type or "").lower()

    if "application/json" in ct:
        data_json = corpo_json if isinstance(corpo_json, dict) else None
        if not isinstance(data_json, dict):
            if wants_json:
                return jsonify(success=False, error="JSON inválido ou vazio."), 400
            flash("JSON inválido ou vazio.")
            return redirect(url_for("index"))
        markdown_text = data_json.get("markdown")
        selected_template = data_json.get("selected_template")
        suggested_basename = data_json.get("suggested_basename") or data_json.get("basename")

    elif "multipart/form-data" in ct:
        selected_template = request.form.get("selected_template")
        suggested_basename = request.form.get("suggested_basename")
        up = request.files.get("markdown") or request.files.get("markdown_file")
        if not up or not up.filename:
            if wants_json:
                return jsonify(success=False, error="Ficheiro Markdown em falta (campo markdown ou markdown_file)."), 400
            flash("Ficheiro Markdown em falta.")
            return redirect(url_for("index"))
        if not allowed_file(up.filename):
            if wants_json:
                return jsonify(success=False, error="Ficheiro tem de ser .md"), 400
            flash("Ficheiro tem de ser .md")
            return redirect(url_for("index"))
        try:
            markdown_text = up.read().decode("utf-8")
        except UnicodeDecodeError:
            if wants_json:
                return jsonify(success=False, error="Ficheiro .md tem de ser UTF-8."), 400
            flash("Ficheiro .md tem de ser UTF-8.")
            return redirect(url_for("index"))

    else:
        # text/markdown, text/plain ou vazio
        markdown_text = request.get_data(as_text=True)
        if not (markdown_text and markdown_text.strip()):
            if wants_json:
                return jsonify(success=False, error="Corpo Markdown vazio."), 400
            flash("Corpo Markdown vazio.")
            return redirect(url_for("index"))
        selected_template = request.args.get("selected_template") or request.form.get("selected_template")
        suggested_basename = request.args.get("suggested_basename") or request.form.get("suggested_basename")

    if not selected_template or not str(selected_template).strip():
        if wants_json:
            return jsonify(success=False, error="selected_template é obrigatório."), 400
        flash("selected_template é obrigatório.")
        return redirect(url_for("index"))

    available_templates = get_available_templates()
    if selected_template not in available_templates:
        msg = f"Template inválido: {selected_template}"
        if wants_json:
            return jsonify(success=False, error=msg), 400
        flash(msg)
        return redirect(url_for("index"))

    try:
        filename_md_base, filename_md, filepath_md = salvar_conteudo_markdown_em_ficheiro(
            markdown_text,
            app.config["UPLOAD_FOLDER"],
            suggested_basename,
        )
        criar_subpasta_imagens(app.config["GENERATED_FOLDER"], filename_md_base)
    except RuntimeError as e_save:
        if wants_json:
            return jsonify(success=False, error=str(e_save)), 400
        flash(str(e_save))
        return redirect(url_for("index"))

    uploaded_image_paths = []
    custom_column_titles = montar_titulos_colunas_customizados_de_form_e_dict_opcional(
        request.form, data_json
    )

    status, payload = executar_pipeline_geracao_relatorio_preview(
        filepath_md,
        filename_md,
        filename_md_base,
        selected_template,
        uploaded_image_paths,
        custom_column_titles,
    )

    if status != "ok":
        if wants_json:
            return jsonify(success=False, error=payload), 400
        flash(payload)
        return redirect(url_for("index"))

    preview_rel = url_for("preview", filename=payload)
    if wants_json:
        return jsonify(success=True, preview_url=preview_rel)
    return redirect(preview_rel, code=302)


# Nova Rota para servir QUALQUER arquivo da pasta generated_html (HTMLs, imagens em subpastas)
@app.route('/generated_files/<path:filepath>')
def serve_generated_file(filepath):
    """Serve arquivos estáticos da pasta generated_html e suas subpastas."""
    # Segurança: filepath já é sanitizado pelo Flask/Werkzeug, mas é bom ter atenção
    # O send_from_directory cuida de evitar acesso a pastas superiores (../)
    print(f"LOG: Tentando servir arquivo gerado: {filepath}")
    try:
        return send_from_directory(app.config['GENERATED_FOLDER'], filepath)
    except FileNotFoundError:
        print(f"ERRO: Arquivo não encontrado em generated_files: {filepath}")
        return "Arquivo gerado não encontrado", 404
    except Exception as e:
        print(f"Erro ao servir arquivo gerado '{filepath}': {e}")
        return "Erro interno ao servir arquivo", 500

# Modificar rotas /view e /download para usar a nova rota genérica? NÃO
# /view e /download são chamadas pelo Jinja (url_for) e pelo JS com apenas o nome do ARQUIVO HTML.
# A nova rota /generated_files será usada nos SRC das imagens.
# Manter /view e /download como estão para os HTMLs principais.

# Modificar /preview para pegar a lista de imagens e passar pro template
@app.route('/preview/<filename>')
def preview(filename):
    """Exibe a página de preview, passando nome do MD, template, lista de imagens e mapeamento."""
    safe_filename = werkzeug.utils.secure_filename(filename)
    if not os.path.exists(os.path.join(app.config['GENERATED_FOLDER'], safe_filename)):
        flash('Arquivo de relatório não encontrado.')
        return redirect(url_for('index'))

    # Recuperar MD, Template e Imagens da sessão
    original_md_filename = session.get(safe_filename)
    selected_template = session.get(f'{safe_filename}_template')
    image_paths = session.get(f'{safe_filename}_images', [])
    print(f"LOG (preview route): Recuperado da sessão para '{safe_filename}': MD='{original_md_filename}', Template='{selected_template}'")

    if not original_md_filename or not selected_template:
        # Não tratamos project_filename como obrigatório para o preview inicial
        print(f"AVISO: Falha ao recuperar MD ou Template da sessão para '{safe_filename}'.")
        flash('Erro ao recuperar informações essenciais da sessão. Tente gerar novamente.')
        return redirect(url_for('index'))

    print(f"LOG: Renderizando preview para '{safe_filename}', MD: '{original_md_filename}', Template: '{selected_template}', Imagens: {image_paths}")
    return render_template('preview.html',
                           report_filename=safe_filename,
                           original_md_filename=original_md_filename,
                           selected_template_name=selected_template,
                           image_paths=image_paths,
                           markdown_mapping=MAPEAMENTO_TITULOS_MD)

# Modificar /download_custom para pegar a lista de imagens e passar para gerar_html_string
@app.route('/download_custom/<filename>', methods=['POST'])
def download_custom_file(filename):
    """Recebe dados customizados do preview, processa-os usando uma função externa,
       gera o HTML final e o retorna para download.
    """
    safe_filename = werkzeug.utils.secure_filename(filename)
    try:
        # 1. Chamar função externa para processar todos os dados da requisição/sessão
        processed_data = processar_dados_customizados(
            request.form,
            request.files.getlist('new_image_files'),
            session,
            app.config,
            safe_filename
        )

        # 2. Verificar se o processamento foi bem-sucedido
        if processed_data is None:
            # A função processar_dados_customizados já logou o erro específico.
            # Retorna um erro genérico para o frontend.
            print(f"ERRO (rota /download_custom): Falha no processamento dos dados customizados para '{safe_filename}'.")
            return json.dumps({'error': 'Failed to process preview data. Check server logs.'}), 500

        # 3. Extrair dados do MD (usando path validado retornado pelo processador)
        dados_md = extrair_dados_markdown(
            processed_data['filepath_md'],
            SECOES_COLUNAS, # Vem das configurações globais
            MAPEAMENTO_TITULOS_MD # Vem das configurações globais
        )
        if not dados_md or not dados_md.get('colunas'):
            print(f"ERRO (rota /download_custom): Falha ao re-extrair dados do MD '{processed_data['filepath_md']}'")
            return json.dumps({'error': 'Failed to extract data from Markdown file after processing.'}), 500

        # 4. Gerar HTML final usando os dados processados
        data_hoje = date.today().strftime("%d/%m/%Y")
        default_titulo = f"Report Sprint Review ({data_hoje})"
        doc_titulo = processed_data.get("document_title")
        titulo_final = (str(doc_titulo).strip() if doc_titulo and str(doc_titulo).strip() else default_titulo)
        print(f"--- Iniciando geração final HTML para '{safe_filename}' (Imagens: {len(processed_data['final_image_paths'])}) ---")
        try:
            html_content = gerar_html_string(
                render_template_func=render_template,
                generated_folder_path=app.config['GENERATED_FOLDER'],
                titulo_relatorio=titulo_final,
                dados_extraidos=dados_md,
                titulos_colunas_ordenadas=SECOES_COLUNAS,
                template_filename=processed_data['selected_template'],
                custom_styles=processed_data['custom_styles'],
                image_paths=processed_data['final_image_paths'],
                image_adjustments=processed_data['final_adjustments'],
                text_blocks_data=processed_data['text_block_adjustments']
            )
        except Exception as e_render:
            print(f"Erro ao gerar HTML final via função externa: {e_render}")
            traceback.print_exc()
            return json.dumps({'error': f'Erro técnico ao gerar o HTML final: {e_render}'}), 500

        if not html_content:
             print("ERRO (rota /download_custom): gerar_html_string retornou conteúdo vazio inesperadamente.")
             return json.dumps({'error': 'Failed to generate HTML content'}), 500

        # 5. Salvar HTML customizado
        filepath_html = os.path.join(app.config['GENERATED_FOLDER'], safe_filename)
        try:
            with open(filepath_html, 'w', encoding='utf-8') as f_html:
                f_html.write(html_content)
            print(f"Arquivo HTML final '{safe_filename}' salvo/sobrescrito em '{filepath_html}'")
        except Exception as e_write:
            print(f"Erro ao salvar o arquivo HTML final: {e_write}")
            traceback.print_exc()
            # Retorna erro JSON pois o frontend estava esperando um arquivo
            return jsonify({'success': False, 'error': 'Failed to save customized file'}), 500

        # 6. Retornar sucesso e URL de visualização em JSON
        view_url = url_for('view_file', filename=safe_filename, _external=False) # Gera URL relativa
        print(f"LOG (download_custom): Retornando sucesso com view_url: {view_url}")
        return jsonify({'success': True, 'view_url': view_url})

    except Exception as e:
        # Captura erro inesperado na própria rota (ex: antes de chamar processar_dados_customizados)
        print(f"ERRO INESPERADO na rota /download_custom: {e}")
        traceback.print_exc()
        return json.dumps({'error': 'Internal server error - Check server logs'}), 500

# Rota para servir o HTML para o iframe (re-adicionada)
@app.route('/view/<filename>')
def view_file(filename):
    """Serve o arquivo HTML gerado, regenerando-o se o MD original for mais recente."""
    safe_filename_html = werkzeug.utils.secure_filename(filename)
    filepath_html = os.path.join(app.config['GENERATED_FOLDER'], safe_filename_html)

    # Recupera dados da sessão necessários para possível regeneração
    original_md_filename = session.get(safe_filename_html)
    selected_template = session.get(f'{safe_filename_html}_template')
    image_paths = session.get(f'{safe_filename_html}_images', [])

    if not original_md_filename or not selected_template:
        # Se não temos dados da sessão, não podemos regenerar. Serve o que tiver ou 404.
        print(f"AVISO (view): Dados da sessão ausentes para {safe_filename_html}. Não é possível verificar/regenerar.")
        if os.path.exists(filepath_html):
             return send_from_directory(app.config['GENERATED_FOLDER'], safe_filename_html)
        else:
             return "Arquivo HTML não encontrado e dados da sessão ausentes.", 404

    safe_original_md_filename = werkzeug.utils.secure_filename(original_md_filename)
    filepath_md = os.path.join(app.config['UPLOAD_FOLDER'], safe_original_md_filename)

    regenerate_html = False
    if not os.path.exists(filepath_html):
        print(f"LOG (view): Arquivo HTML {safe_filename_html} não existe. Necessário gerar.")
        regenerate_html = True
    elif not os.path.exists(filepath_md):
         print(f"AVISO (view): Arquivo MD {safe_original_md_filename} não encontrado. Servindo HTML existente.")
         # Não regenera se o MD sumiu, serve o HTML antigo
    else:
        try:
            html_mtime = os.path.getmtime(filepath_html)
            md_mtime = os.path.getmtime(filepath_md)
            if md_mtime > html_mtime:
                print(f"LOG (view): MD {safe_original_md_filename} é mais recente que HTML {safe_filename_html}. Regenerando.")
                regenerate_html = True
            else:
                 print(f"LOG (view): HTML {safe_filename_html} está atualizado.")
        except OSError as e_mtime:
            print(f"ERRO (view): Não foi possível obter mtime para {safe_filename_html} ou {safe_original_md_filename}: {e_mtime}")
            # Em caso de erro ao verificar, serve o HTML existente por segurança

    if regenerate_html:
        try:
            print(f"LOG (view): Iniciando regeneração de {safe_filename_html} a partir de {safe_original_md_filename}...")
            # 1. Extrair dados do MD atualizado
            dados_md = extrair_dados_markdown(filepath_md, SECOES_COLUNAS, MAPEAMENTO_TITULOS_MD)
            if not dados_md or not dados_md.get('colunas'):
                 raise ValueError(f"Falha ao extrair dados do MD atualizado: {safe_original_md_filename}")

            # 2. Gerar HTML (usando dados da sessão para template/imagens, sem customizações)
            data_hoje = date.today().strftime("%d/%m/%Y")
            default_titulo = f"Report Sprint Review ({data_hoje})"
            titulo_relatorio = titulo_relatorio_desde_ficheiro_project_session_ou_default(
                app.config, safe_filename_html, default_titulo
            )
            html_content = gerar_html_string(
                render_template_func=render_template,
                generated_folder_path=app.config['GENERATED_FOLDER'],
                titulo_relatorio=titulo_relatorio,
                dados_extraidos=dados_md,
                titulos_colunas_ordenadas=SECOES_COLUNAS,
                template_filename=selected_template,
                image_paths=image_paths,
                custom_column_titles=None
            )

            # 3. Salvar o novo HTML
            with open(filepath_html, 'w', encoding='utf-8') as f_html:
                f_html.write(html_content)
            print(f"LOG (view): Arquivo HTML {safe_filename_html} regenerado com sucesso.")

        except Exception as e_regen:
            print(f"ERRO (view): Falha ao regenerar {safe_filename_html}: {e_regen}")
            traceback.print_exc()
            # Se falhar ao regenerar, tenta servir o antigo (se existir) ou dá erro 500
            if os.path.exists(filepath_html):
                 flash("Aviso: Não foi possível atualizar o preview com as últimas alterações do Markdown. Exibindo versão anterior.")
                 # Serve o antigo mesmo assim
            else:
                 return "Erro ao gerar o preview do relatório.", 500

    # Finalmente, serve o arquivo HTML (original ou regenerado)
    try:
        return send_from_directory(app.config['GENERATED_FOLDER'], safe_filename_html)
    except FileNotFoundError:
         print(f"ERRO GRAVE (view): Arquivo HTML {safe_filename_html} não encontrado mesmo após tentativa de regeneração.")
         return "Arquivo não encontrado", 404
    except Exception as e:
        print(f"Erro ao servir arquivo em /view/ '{safe_filename_html}': {e}")
        return "Erro interno ao servir arquivo", 500

# --- ROTA PARA MESCLAR PDFs (Refatorada) ---
@app.route('/merge_pdfs', methods=['POST'])
def merge_pdfs():
    """Recebe múltiplos arquivos PDF, chama a lógica de mesclagem externa
       e retorna o PDF mesclado para download ou redireciona com erro.
    """
    if 'pdfs_to_merge' not in request.files:
        flash('Nenhum arquivo PDF enviado.')
        return redirect(url_for('index'))

    uploaded_files = request.files.getlist('pdfs_to_merge')

    # Filtrar apenas arquivos PDF válidos e garantir pelo menos 2
    pdf_files = []
    for file in uploaded_files:
        # Verifica se tem nome e a extensão é .pdf (case-insensitive)
        if file and file.filename and file.filename.lower().endswith('.pdf'):
            pdf_files.append(file)
        elif file and file.filename:
            # Adiciona flash para arquivos com nomes mas extensão errada
            flash(f"Aviso: O arquivo '{file.filename}' foi ignorado pois não é um PDF.")

    if len(pdf_files) < 2:
        # A mensagem aqui é mais precisa agora
        if len(pdf_files) == 1:
            flash('Selecione pelo menos 2 arquivos PDF válidos para mesclar. Apenas 1 foi encontrado.')
        else:
             flash('Nenhum arquivo PDF válido foi selecionado para mesclar.')
        return redirect(url_for('index'))

    # Chama a função externa para fazer a mesclagem
    output_stream, avisos = mesclar_pdfs_recebidos(pdf_files)

    # Exibe quaisquer avisos gerados pela função de mesclagem
    for aviso in avisos:
        flash(aviso)

    # Verifica se a mesclagem foi bem-sucedida
    if output_stream:
        # Gera um nome de arquivo padrão para o download
        merged_filename = f"merged_{date.today().strftime('%Y%m%d')}.pdf"

        return send_file(
            output_stream,
            mimetype='application/pdf',
            as_attachment=True,
            download_name=merged_filename
        )
    else:
        # Se output_stream for None, significa que houve um erro grave ou nenhum arquivo válido
        # A função mesclar_pdfs_recebidos já deve ter logado o erro e adicionado um flash
        # Apenas redirecionamos para o index
        flash('Falha ao mesclar os arquivos PDF. Verifique os avisos.') # Mensagem genérica aqui
        return redirect(url_for('index'))

# --- ROTA PARA GERAR CAPA (Refatorada) ---
@app.route('/gerar_capa', methods=['POST'])
def gerar_capa():
    """Recebe dados do formulário, chama a lógica externa para gerar e salvar
       a capa HTML, e a envia para download ou redireciona com erro.
    """
    try:
        # 1. Obter dados do formulário
        cover_data = {
            'cover_title': request.form.get('cover_title', 'Título não informado'),
            'cover_subtitle': request.form.get('cover_subtitle', 'Subtítulo não informado'),
            'cover_author': request.form.get('cover_author', 'Autor não informado'),
            'cover_version': request.form.get('cover_version', 'Versão não informada'),
            'cover_date': request.form.get('cover_date', 'Data não informada')
        }
        print(f"LOG (rota /gerar_capa): Recebidos dados para capa: {cover_data}")

        # 2. Chamar função externa para gerar e salvar
        capa_filename = gerar_e_salvar_capa_html(cover_data, app.config['GENERATED_FOLDER'])

        # 3. Enviar para download se sucesso
        if capa_filename:
            # Usa send_from_directory para enviar o arquivo salvo
            return send_from_directory(app.config['GENERATED_FOLDER'], capa_filename, as_attachment=True)
        else:
            # Se retornou None, a função externa já tratou o erro e mostrou flash
            print("LOG (rota /gerar_capa): Falha na geração/salvamento da capa (ver logs anteriores).")
            # Apenas redireciona, pois o flash já foi definido na função externa
            return redirect(url_for('index'))

    except Exception as e:
        # Captura erro inesperado na própria rota (antes de chamar a função externa)
        print(f"ERRO INESPERADO na rota /gerar_capa: {e}")
        traceback.print_exc()
        flash(f"Erro inesperado ao processar a solicitação da capa: {e}")
        return redirect(url_for('index'))

# --- Novas Rotas para Editor Markdown --- #

@app.route('/get_markdown/<path:filename>', methods=['GET'])
def get_markdown_content(filename):
    """Retorna o conteúdo de um arquivo Markdown da pasta uploads."""
    # Segurança: Usa path:filename e secure_filename para pegar nomes com subdirs (se houver)
    # Mas nossa lógica salva direto em uploads, então secure_filename é suficiente.
    safe_filename = werkzeug.utils.secure_filename(filename)
    if not safe_filename.endswith('.md'):
        return "Erro: Nome de arquivo inválido ou não é Markdown.", 400

    filepath = os.path.join(app.config['UPLOAD_FOLDER'], safe_filename)
    print(f"LOG (get_markdown): Tentando ler: {filepath}")

    if not os.path.exists(filepath):
        print(f"ERRO (get_markdown): Arquivo não encontrado: {filepath}")
        return "Arquivo Markdown não encontrado no servidor.", 404

    try:
        # Usa send_file para lidar com encoding e headers corretamente
        return send_file(filepath, mimetype='text/plain', as_attachment=False)
    except Exception as e:
        print(f"ERRO (get_markdown): Erro ao ler/enviar arquivo {filepath}: {e}")
        traceback.print_exc()
        return "Erro interno ao ler o arquivo Markdown.", 500

@app.route('/update_markdown/<path:filename>', methods=['POST'])
def update_markdown_content(filename):
    """
    ATUALIZADO: Não recebe mais conteúdo.
    Regenera o arquivo HTML de um relatório usando o conteúdo Markdown
    que está salvo no arquivo de sessão .json correspondente.
    Isso atualiza o "arquivo base" que o iframe carrega.
    """
    report_html_filename = request.args.get('report_html_filename')
    if not report_html_filename:
        return jsonify(success=False, error="Nome do arquivo HTML do relatório não fornecido na query string."), 400

    try:
        # Carrega o estado da sessão
        session_file_basename = get_session_adjustment_filename(report_html_filename)
        # CORREÇÃO: Construir o caminho completo para o arquivo de sessão.
        session_file_path = os.path.join(app.config['PROJECT_DATA_FOLDER'], session_file_basename)
        
        if not os.path.exists(session_file_path):
            print(f"ERRO (update_markdown): Arquivo de sessão não encontrado em '{session_file_path}'")
            return jsonify(success=False, error="Arquivo de sessão não encontrado. Salve os ajustes primeiro."), 404

        with open(session_file_path, 'r', encoding='utf-8') as f:
            session_data = json.load(f)
        
        markdown_content = session_data.get('markdownContent')
        if markdown_content is None:
            return jsonify(success=False, error="Nenhum 'markdownContent' encontrado no arquivo de sessão."), 400

        # Regenera o HTML usando os dados da sessão (incluindo o markdown recém-carregado)
        template_filename = session.get(f'{report_html_filename}_template')
        image_paths = session.get(f'{report_html_filename}_images', [])
        custom_column_titles = session.get(f'{report_html_filename}_custom_titles', {})

        dados = extrair_dados_markdown(markdown_content, SECOES_COLUNAS, MAPEAMENTO_TITULOS_MD, is_content_string=True)
        data_hoje = date.today().strftime("%d/%m/%Y")
        default_titulo = f"Report Sprint Review ({data_hoje})"
        titulo_final = _titulo_relatorio_de_estado_ou_default(session_data, default_titulo)

        html_content = gerar_html_string(
            render_template_func=render_template,
            generated_folder_path=app.config['GENERATED_FOLDER'],
            titulo_relatorio=titulo_final,
            dados_extraidos=dados,
            titulos_colunas_ordenadas=SECOES_COLUNAS,
            template_filename=template_filename,
            image_paths=image_paths,
            custom_column_titles=custom_column_titles
        )

        # Salva o arquivo HTML base atualizado
        filepath_html = os.path.join(app.config['GENERATED_FOLDER'], report_html_filename)
        with open(filepath_html, 'w', encoding='utf-8') as f_html:
            f_html.write(html_content)

        return jsonify(success=True, message=f"Arquivo HTML '{report_html_filename}' atualizado com sucesso.")

    except Exception as e:
        print(f"ERRO ao atualizar o arquivo HTML via /update_markdown: {e}")
        traceback.print_exc()
        return jsonify(success=False, error=str(e)), 500

# --- Fim Novas Rotas Editor --- #

# --- Nova Rota para Informações do Template --- #

@app.route('/template_info/<template_name>', methods=['GET'])
def get_template_info(template_name):
    """Analisa um template e retorna as variáveis encontradas como JSON."""
    # Segurança básica no nome do arquivo
    safe_template_name = werkzeug.utils.secure_filename(template_name)
    if not safe_template_name.endswith('.html'):
        return jsonify({'error': 'Nome de template inválido.'}), 400

    template_path = os.path.join('templates', safe_template_name)
    print(f"LOG (template_info): Analisando template: {template_path}")

    variables = analyze_template_variables(template_path)

    if variables is None:
        # O erro específico já foi logado pelo analyzer
        return jsonify({'error': 'Template não encontrado ou erro na leitura.'}), 404
    else:
        return jsonify({'variables': variables}) # Retorna a lista de variáveis

# --- Fim Nova Rota --- #

# --- NOVAS ROTAS PARA AJUSTES DE SESSÃO NO SERVIDOR ---

@app.route('/api/save_session_adjustments', methods=['POST'])
def save_session_adjustments():
    """Salva/sobrescreve os dados de ajuste e novas imagens para uma sessão no servidor."""
    try:
        # Dados esperados como multipart/form-data
        report_html_filename = request.form.get('report_filename_html')
        adjustments_data_json_string = request.form.get('adjustments_data_json_string')
        new_image_files = request.files.getlist('new_image_files')

        if not report_html_filename:
            return jsonify({'success': False, 'error': 'report_filename_html não fornecido.'}), 400
        if not adjustments_data_json_string:
            return jsonify({'success': False, 'error': 'adjustments_data_json_string não fornecido.'}), 400

        try:
            adjustments_data = json.loads(adjustments_data_json_string)
        except json.JSONDecodeError:
            return jsonify({'success': False, 'error': 'Falha ao decodificar adjustments_data_json_string.'}), 400

        session_file_basename = get_session_adjustment_filename(report_html_filename)
        if not session_file_basename:
            # Isso não deve acontecer se report_html_filename for válido
            return jsonify({'success': False, 'error': 'Nome do arquivo de relatório HTML resultou em nome de sessão inválido.'}), 500

        # --- Lógica para salvar novas imagens e atualizar paths nos ajustes ---
        image_session_subdir_name = report_html_filename.replace('.html', '') + '_session_images'
        image_session_folder_path = os.path.join(app.config['PROJECT_DATA_FOLDER'], image_session_subdir_name)
        os.makedirs(image_session_folder_path, exist_ok=True)

        saved_image_mappings = {} # Mapeia nome original para novo path no servidor

        if 'imageAdjustments' not in adjustments_data:
            adjustments_data['imageAdjustments'] = {}

        for image_file in new_image_files:
            if image_file and image_file.filename and allowed_image_file(image_file.filename): # Reutiliza validador
                original_filename = werkzeug.utils.secure_filename(image_file.filename)
                # Nome no disco: único na pasta (paste do browser costuma vir como "image.png" várias vezes;
                # o cliente emite nomes distintos, mas mantém-se a desambiguação defensiva).
                _base, _ext = os.path.splitext(original_filename)
                if not _base:
                    _base, _ext = "pasted", (_ext or ".png")
                save_name = f"{_base}{_ext}"
                saved_image_path = os.path.join(image_session_folder_path, save_name)
                _c = 1
                while os.path.exists(saved_image_path):
                    save_name = f"{_base}_{_c}{_ext}" if _ext else f"{_base}_{_c}"
                    saved_image_path = os.path.join(image_session_folder_path, save_name)
                    _c += 1

                try:
                    image_file.save(saved_image_path)
                    # Path relativo: usa o ficheiro real (save_name); a chave em ajustes continua a do cliente
                    # (original_filename) para alinhar com imageAdjustments e fileRefName no preview.
                    relative_server_path = os.path.join('project_data', image_session_subdir_name, save_name).replace('\\', '/')
                    saved_image_mappings[original_filename] = relative_server_path
                    if save_name != original_filename:
                        print(f"LOG (save_session_adjustments): Desambiguado: cliente '{original_filename}' → ficheiro '{save_name}'")
                    print(f"LOG (save_session_adjustments): Nova imagem da sessão '{save_name}' salva em '{saved_image_path}'")
                    
                    # Garante que a imagem exista em imageAdjustments e adiciona/atualiza server_path
                    if original_filename not in adjustments_data['imageAdjustments']:
                        adjustments_data['imageAdjustments'][original_filename] = {}
                    adjustments_data['imageAdjustments'][original_filename]['server_path'] = relative_server_path
                    adjustments_data['imageAdjustments'][original_filename]['is_session_image'] = True

                except Exception as e_save_img:
                    print(f"ERRO (save_session_adjustments): Não foi possível salvar a imagem da sessão {original_filename}: {e_save_img}")
                    # Continua o processo mesmo que uma imagem falhe?
                    # Por ora, sim. O frontend pode precisar lidar com isso.
            else:
                print(f"AVISO (save_session_adjustments): Arquivo de imagem inválido ou não permitido ignorado: {image_file.filename if image_file else 'Nome não disponível'}")
        
        # Qualquer imagem em imageAdjustments que *não* tenha um server_path e *não* seja uma imagem original do MD
        # pode ser uma imagem que estava no cache local mas não foi enviada (ex: se o usuário não enviou todas).
        # Ou, se uma imagem previamente de sessão não foi reenviada, seu server_path ainda estará lá.
        # A lógica do frontend precisará ser robusta para lidar com isso ao reconstruir.

        # --- Fim da lógica de salvamento de imagens ---

        safe_session_filename = werkzeug.utils.secure_filename(session_file_basename)
        # if not safe_session_filename: # get_session_adjustment_filename já lida com isso indiretamente
        #     return jsonify({'success': False, 'error': 'Nome do arquivo de sessão gerado é inválido após sanitização.'}), 400

        session_file_path = os.path.join(app.config['PROJECT_DATA_FOLDER'], safe_session_filename)
        print(f"LOG (save_session_adjustments): Tentando salvar dados de ajustes JSON em: {session_file_path}")

        # <<< INÍCIO DA CORREÇÃO DO SERVER_PATH ANTES DE SALVAR >>>
        if isinstance(adjustments_data, dict) and 'imageAdjustments' in adjustments_data and isinstance(adjustments_data['imageAdjustments'], dict):
            for image_key, image_entry in list(adjustments_data['imageAdjustments'].items()): # Usar list() para permitir modificação segura durante a iteração se necessário
                if isinstance(image_entry, dict) and image_entry.get('is_session_image') and isinstance(image_entry.get('server_path'), str):
                    sp = image_entry['server_path']
                    prefix_to_remove = "project_data/"
                    if sp.startswith(prefix_to_remove):
                        corrected_sp = sp[len(prefix_to_remove):]
                        print(f"LOG (SaveSession - PreSaveCorrection): Corrigindo server_path para [{image_key}]. De [{sp}] para [{corrected_sp}]")
                        adjustments_data['imageAdjustments'][image_key]['server_path'] = corrected_sp
        # <<< FIM DA CORREÇÃO DO SERVER_PATH ANTES DE SALVAR >>>

        with open(session_file_path, 'w', encoding='utf-8') as f:
            json.dump(adjustments_data, f, indent=4) # Salva os ajustes MODIFICADOS

        # Mantém o .md em uploads/ alinhado com markdownContent (fonte do editor ao reabrir).
        markdown_content = adjustments_data.get('markdownContent')
        if isinstance(markdown_content, str):
            filename_md = session.get(report_html_filename)
            if filename_md:
                try:
                    atualizar_conteudo_ficheiro_markdown_existente(
                        markdown_content,
                        app.config['UPLOAD_FOLDER'],
                        filename_md,
                    )
                except Exception as e_sync_md:
                    print(f"AVISO (save_session_adjustments): Falha ao sincronizar .md em uploads: {e_sync_md}")
        
        # Retorna os ajustes modificados para o cliente sincronizar
        return jsonify({'success': True, 'message': f'Ajustes da sessão salvos em {safe_session_filename}', 'updated_adjustments_data': adjustments_data}), 200

    except Exception as e:
        print(f"ERRO (save_session_adjustments): {e}")
        traceback.print_exc()
        return jsonify({'success': False, 'error': f'Erro interno no servidor ao salvar ajustes da sessão: {str(e)}'}), 500

@app.route('/api/load_session_adjustments', methods=['GET'])
def load_session_adjustments():
    """Carrega dados de ajuste de uma sessão do servidor."""
    report_html_filename = request.args.get('report_filename_html')
    
    session_file_basename = get_session_adjustment_filename(report_html_filename)
    if not session_file_basename:
        return jsonify({'success': False, 'error': 'Nome do arquivo de relatório HTML ausente ou inválido na query.'}), 400

    safe_session_filename = werkzeug.utils.secure_filename(session_file_basename)
    if not safe_session_filename:
         return jsonify({'success': False, 'error': 'Nome do arquivo de sessão gerado é inválido após sanitização.'}), 400

    file_path = os.path.join(app.config['PROJECT_DATA_FOLDER'], safe_session_filename)
    print(f"LOG (load_session_adjustments): Tentando carregar ajustes de: {file_path}")

    if not os.path.exists(file_path):
        print(f"INFO (load_session_adjustments): Arquivo de ajustes da sessão não encontrado: {file_path}")
        return jsonify({'success': False, 'not_found': True, 'error': 'Nenhum ajuste de sessão salvo encontrado para este relatório.'}), 404

    try:
        with open(file_path, 'r', encoding='utf-8') as f:
            adjustments_data = json.load(f)

        # <<< INÍCIO DA CORREÇÃO DO SERVER_PATH >>>
        if isinstance(adjustments_data, dict) and 'imageAdjustments' in adjustments_data and isinstance(adjustments_data['imageAdjustments'], dict):
            for image_key, image_entry in adjustments_data['imageAdjustments'].items():
                if isinstance(image_entry, dict) and image_entry.get('is_session_image') and isinstance(image_entry.get('server_path'), str):
                    sp = image_entry['server_path']
                    prefix_to_remove = "project_data/"
                    if sp.startswith(prefix_to_remove):
                        corrected_sp = sp[len(prefix_to_remove):]
                        print(f"LOG (LoadSession): Corrigindo server_path para [{image_key}]. De [{sp}] para [{corrected_sp}]")
                        adjustments_data['imageAdjustments'][image_key]['server_path'] = corrected_sp
        # <<< FIM DA CORREÇÃO DO SERVER_PATH >>>

        return jsonify({'success': True, 'adjustments_data': adjustments_data})
    except Exception as e:
        print(f"ERRO (load_session_adjustments): {e}")
        traceback.print_exc()
        return jsonify({'success': False, 'error': f'Erro interno no servidor ao carregar ajustes da sessão: {str(e)}'}), 500

@app.route('/api/clear_session_adjustments', methods=['POST'])
def clear_session_adjustments():
    """Limpa (deleta) o arquivo de ajustes da sessão e a pasta de imagens da sessão."""
    report_html_filename = request.form.get('report_filename_html')
    if not report_html_filename:
        print("ERRO (clear_session_adjustments): report_filename_html não fornecido.")
        return jsonify({'success': False, 'error': 'report_filename_html não fornecido.'}), 400

    print(f"LOG (clear_session_adjustments): Iniciando limpeza para {report_html_filename}")
    session_file_basename = get_session_adjustment_filename(report_html_filename)
    if not session_file_basename:
        print(f"ERRO (clear_session_adjustments): Nome de arquivo de relatório HTML resultou em nome de sessão inválido: {report_html_filename}")
        return jsonify({'success': False, 'error': 'Nome do arquivo de relatório HTML inválido.'}), 500

    safe_session_filename = werkzeug.utils.secure_filename(session_file_basename)
    session_file_path = os.path.join(app.config['PROJECT_DATA_FOLDER'], safe_session_filename)

    json_deleted = False
    json_delete_message = ""
    if os.path.exists(session_file_path):
        try:
            os.remove(session_file_path)
            json_delete_message = f"Arquivo JSON da sessão deletado: {session_file_path}"
            print(f"LOG (clear_session_adjustments): {json_delete_message}")
            json_deleted = True
        except OSError as e:
            json_delete_message = f"Não foi possível deletar o arquivo JSON da sessão {session_file_path}: {e}"
            print(f"ERRO (clear_session_adjustments): {json_delete_message}")
    else:
        json_delete_message = f"Arquivo JSON da sessão não encontrado (já limpo ou nunca existiu): {session_file_path}"
        print(f"INFO (clear_session_adjustments): {json_delete_message}")
        json_deleted = True

    image_session_subdir_name = report_html_filename.replace('.html', '') + '_session_images'
    image_session_folder_path = os.path.join(app.config['PROJECT_DATA_FOLDER'], image_session_subdir_name)
    images_deleted = False
    images_delete_message = ""
    if os.path.exists(image_session_folder_path):
        try:
            shutil.rmtree(image_session_folder_path)
            images_delete_message = f"Pasta de imagens da sessão deletada: {image_session_folder_path}"
            print(f"LOG (clear_session_adjustments): {images_delete_message}")
            images_deleted = True
        except OSError as e:
            images_delete_message = f"Não foi possível deletar a pasta de imagens da sessão {image_session_folder_path}: {e}"
            print(f"ERRO (clear_session_adjustments): {images_delete_message}")
    else:
        images_delete_message = f"Pasta de imagens da sessão não encontrada (já limpa ou nunca existiu): {image_session_folder_path}"
        print(f"INFO (clear_session_adjustments): {images_delete_message}")
        images_deleted = True

    if json_deleted and images_deleted:
        return jsonify({'success': True, 'message': f'Ajustes da sessão e imagens associadas foram limpos do servidor. {json_delete_message}. {images_delete_message}'}), 200
    else:
        error_details = []
        if not json_deleted: error_details.append(json_delete_message)
        if not images_deleted: error_details.append(images_delete_message)
        full_error_message = " ".join(error_details)
        print(f"ERRO FINAL (clear_session_adjustments): {full_error_message}")
        return jsonify({'success': False, 'error': f'Falha ao limpar completamente a sessão do servidor. Detalhes: {full_error_message}'}), 500

@app.route('/serve_session_image/<path:image_session_path>')
def serve_session_image(image_session_path):
    """Serve uma imagem da subpasta de sessão dentro de PROJECT_DATA_FOLDER."""
    # image_session_path deve ser algo como "NOMEDORELATORIO_session_images/nome_da_imagem.png"
    # send_from_directory espera o diretório base e o path relativo DENTRO desse diretório.
    print(f"LOG: Tentando servir imagem de sessão: {image_session_path} a partir de {app.config['PROJECT_DATA_FOLDER']}")
    try:
        # Validação básica para evitar que image_session_path tente sair de PROJECT_DATA_FOLDER
        # send_from_directory já faz verificações de segurança, mas uma verificação explícita não faz mal.
        if ".." in image_session_path or image_session_path.startswith("/"):
            print(f"ERRO: Tentativa de acesso inválido em serve_session_image: {image_session_path}")
            return "Acesso inválido.", 400
            
        # O `server_path` armazenado no JSON já inclui a subpasta `_session_images`
        # e é relativo à `PROJECT_DATA_FOLDER`.
        # Ex: `meu_relatorio_session_images/imagem_x.png`
        return send_from_directory(app.config['PROJECT_DATA_FOLDER'], image_session_path)
    except FileNotFoundError:
        print(f"ERRO: Imagem de sessão não encontrada: {image_session_path}")
        return "Imagem de sessão não encontrada.", 404
    except Exception as e:
        print(f"Erro ao servir imagem de sessão '{image_session_path}': {e}")
        traceback.print_exc()
        return "Erro interno ao servir imagem de sessão.", 500

# <<< NOVA ROTA DE RENDERIZAÇÃO >>>
@app.route('/api/render_markdown_to_html', methods=['POST'])
def render_markdown_to_html():
    """
    Recebe um conteúdo Markdown e renderiza o corpo do HTML do relatório
    usando os dados da sessão (template, imagens, etc.).
    Não salva nenhum arquivo, apenas retorna o HTML gerado.
    """
    data = request.json
    markdown_content = data.get('markdown_content')
    report_filename_html = data.get('report_filename_html')

    if not all([markdown_content, report_filename_html]):
        return jsonify({'success': False, 'error': 'Dados insuficientes (markdown_content, report_filename_html)'}), 400

    try:
        # Recupera dados da sessão necessários para a renderização
        template_filename = session.get(f'{report_filename_html}_template')
        image_paths = session.get(f'{report_filename_html}_images', [])
        # Recupera títulos salvos na sessão, se houver
        custom_column_titles = session.get(f'{report_filename_html}_custom_titles', {})

        if not template_filename:
            return jsonify({'success': False, 'error': 'Template não encontrado na sessão para este relatório.'}), 404

        # Usa as funções existentes para processar o markdown e gerar o HTML
        dados = extrair_dados_markdown(markdown_content, SECOES_COLUNAS, MAPEAMENTO_TITULOS_MD, is_content_string=True)

        data_hoje = date.today().strftime("%d/%m/%Y")
        default_titulo = f"Report Sprint Review ({data_hoje})"
        titulo_final = titulo_relatorio_desde_ficheiro_project_session_ou_default(
            app.config, report_filename_html, default_titulo
        )

        html_content = gerar_html_string(
            render_template_func=render_template,
            generated_folder_path=app.config['GENERATED_FOLDER'],
            titulo_relatorio=titulo_final,
            dados_extraidos=dados,
            titulos_colunas_ordenadas=SECOES_COLUNAS,
            template_filename=template_filename,
            image_paths=image_paths,
            custom_column_titles=custom_column_titles
        )

        return jsonify({'success': True, 'html_content': html_content})

    except Exception as e:
        print(f"ERRO na rota /api/render_markdown_to_html: {e}")
        traceback.print_exc()
        return jsonify({'success': False, 'error': f'Erro ao renderizar Markdown: {e}'}), 500


@app.route('/api/cleanup_generated_artifacts', methods=['POST'])
def cleanup_generated_artifacts():
    """Limpa artefatos gerados localmente (HTMLs + dados em project_data)."""
    try:
        generated_folder = app.config['GENERATED_FOLDER']
        project_data_folder = app.config['PROJECT_DATA_FOLDER']

        deleted_html = 0
        deleted_generated_subdirs = 0
        deleted_project_data_files = 0
        deleted_project_data_dirs = 0
        errors = []

        # Limpa HTMLs gerados na raiz de generated_html.
        for name in os.listdir(generated_folder):
            full_path = os.path.join(generated_folder, name)
            if os.path.isfile(full_path) and name.lower().endswith('.html'):
                try:
                    os.remove(full_path)
                    deleted_html += 1
                except OSError as e_rm:
                    errors.append(f"Falha ao remover HTML '{name}': {e_rm}")
                    print(f"ERRO (cleanup_generated_artifacts): {errors[-1]}")
            elif os.path.isdir(full_path) and name != os.path.basename(project_data_folder):
                # Diretórios de apoio antigos (ex.: *_images) podem existir.
                try:
                    shutil.rmtree(full_path)
                    deleted_generated_subdirs += 1
                except OSError as e_rm_dir:
                    errors.append(f"Falha ao remover pasta '{name}': {e_rm_dir}")
                    print(f"ERRO (cleanup_generated_artifacts): {errors[-1]}")

        # Limpa todo o conteúdo de project_data, preservando a pasta raiz.
        if os.path.isdir(project_data_folder):
            for name in os.listdir(project_data_folder):
                full_path = os.path.join(project_data_folder, name)
                if os.path.isfile(full_path):
                    try:
                        os.remove(full_path)
                        deleted_project_data_files += 1
                    except OSError as e_rm_pd:
                        errors.append(f"Falha ao remover arquivo project_data '{name}': {e_rm_pd}")
                        print(f"ERRO (cleanup_generated_artifacts): {errors[-1]}")
                elif os.path.isdir(full_path):
                    try:
                        shutil.rmtree(full_path)
                        deleted_project_data_dirs += 1
                    except OSError as e_rm_pd_dir:
                        errors.append(f"Falha ao remover pasta project_data '{name}': {e_rm_pd_dir}")
                        print(f"ERRO (cleanup_generated_artifacts): {errors[-1]}")

        payload = {
            'success': len(errors) == 0,
            'deleted_html': deleted_html,
            'deleted_generated_subdirs': deleted_generated_subdirs,
            'deleted_project_data_files': deleted_project_data_files,
            'deleted_project_data_dirs': deleted_project_data_dirs,
            'errors': errors,
        }
        if payload['success']:
            payload['message'] = (
                f"Limpeza concluída. HTMLs: {deleted_html}, pastas em generated_html: {deleted_generated_subdirs}, "
                f"arquivos em project_data: {deleted_project_data_files}, pastas em project_data: {deleted_project_data_dirs}."
            )
            return jsonify(payload), 200

        payload['message'] = "Limpeza concluída com erros parciais. Verifique os detalhes retornados."
        return jsonify(payload), 500
    except Exception as e:
        print(f"ERRO (cleanup_generated_artifacts): {e}")
        traceback.print_exc()
        return jsonify({'success': False, 'error': f'Erro interno ao limpar artefatos: {e}'}), 500

# --- Execução do App ---
if __name__ == '__main__':
    app.run(debug=True, port=5010) # Porta configurável 