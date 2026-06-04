import re
import os
import base64
import mimetypes
import traceback
import markdown

# Função movida de app.py
def extrair_dados_markdown(caminho_ou_conteudo_md, titulos_colunas_ordenadas, mapeamento_titulos, is_content_string=False):
    """Lê um arquivo Markdown ou uma string de conteúdo e extrai o conteúdo das colunas especificadas,
       convertendo o conteúdo de cada seção para HTML usando a biblioteca markdown.
    """
    if is_content_string:
        print(f"--- Iniciando extração de string de conteúdo MD (usando biblioteca Markdown) ---")
    else:
        print(f"--- Iniciando extração de {caminho_ou_conteudo_md} (usando biblioteca Markdown) ---")
        
    dados_extraidos = {'colunas': {}}
    linhas = []

    if is_content_string:
        # Se for uma string, divide em linhas
        linhas = caminho_ou_conteudo_md.splitlines()
    else:
        # Se for um caminho de arquivo, lê o arquivo
        try:
            with open(caminho_ou_conteudo_md, 'r', encoding='utf-8') as f:
                linhas = f.readlines()
        except FileNotFoundError:
            print(f"Erro: Arquivo '{caminho_ou_conteudo_md}' não encontrado.")
            return None
        except Exception as e:
            print(f"Erro ao ler o arquivo '{caminho_ou_conteudo_md}': {e}")
            return None

    coluna_atual_titulo_exibicao = None
    conteudo_coluna_md_temp = []
    mapeamento_invertido_local = {v: k for k, v in mapeamento_titulos.items()} # MD -> Exibição

    print("LOG (extrator_md): Iniciando varredura das linhas para colunas alvo...")
    for linha in linhas:
        linha_strip = linha.rstrip()
        match_secao_h2 = re.match(r'^##\s+(.*?)(\s*)$', linha_strip.strip())
        match_secao_h3 = re.match(r'^###\s+(.*?)(\s*)$', linha_strip.strip())
        match_secao = match_secao_h2 or match_secao_h3

        if match_secao:
            if coluna_atual_titulo_exibicao and conteudo_coluna_md_temp:
                 print(f"LOG (extrator_md): Finalizando captura da coluna anterior: '{coluna_atual_titulo_exibicao}'")
                 markdown_texto_completo = '\n'.join(conteudo_coluna_md_temp)
                 html_convertido = markdown.markdown(markdown_texto_completo, extensions=['fenced_code', 'tables'])
                 dados_extraidos['colunas'][coluna_atual_titulo_exibicao] = html_convertido
                 preview_html = html_convertido[:100].replace('\n', ' ')
                 print(f"LOG (extrator_md): Conteúdo MD convertido para HTML (preview: {preview_html}...)")

            titulo_md_encontrado = match_secao.group(1).strip()
            if titulo_md_encontrado in mapeamento_invertido_local:
                titulo_exibicao_correspondente = mapeamento_invertido_local[titulo_md_encontrado]
                print(f"LOG (extrator_md): Encontrada seção mapeada: '{titulo_md_encontrado}' (Exibição: '{titulo_exibicao_correspondente}')")
                coluna_atual_titulo_exibicao = titulo_exibicao_correspondente
                conteudo_coluna_md_temp = []
            else:
                if coluna_atual_titulo_exibicao and conteudo_coluna_md_temp:
                     markdown_texto_completo = '\n'.join(conteudo_coluna_md_temp)
                     html_convertido = markdown.markdown(markdown_texto_completo, extensions=['fenced_code', 'tables'])
                     dados_extraidos['colunas'][coluna_atual_titulo_exibicao] = html_convertido
                     print(f"LOG (extrator_md): Conteúdo MD da seção '{coluna_atual_titulo_exibicao}' convertido para HTML.")
                coluna_atual_titulo_exibicao = None
                conteudo_coluna_md_temp = []
            continue

        if coluna_atual_titulo_exibicao:
             conteudo_coluna_md_temp.append(linha.rstrip())

    if coluna_atual_titulo_exibicao and conteudo_coluna_md_temp:
        print(f"LOG (extrator_md): Finalizando captura da última coluna: '{coluna_atual_titulo_exibicao}'")
        markdown_texto_completo = '\n'.join(conteudo_coluna_md_temp)
        html_convertido = markdown.markdown(markdown_texto_completo, extensions=['fenced_code', 'tables'])
        dados_extraidos['colunas'][coluna_atual_titulo_exibicao] = html_convertido
        print(f"LOG (extrator_md): Conteúdo MD da última seção convertido para HTML.")

    colunas_encontradas = list(dados_extraidos['colunas'].keys())
    colunas_faltando = [titulo for titulo in titulos_colunas_ordenadas if titulo not in colunas_encontradas]
    print(f"LOG (extrator_md): Colunas extraídas (Exibição): {colunas_encontradas}")
    if colunas_faltando: print(f"AVISO (extrator_md): Colunas não encontradas: {colunas_faltando}")
    print("--- Fim da extração ---")
    return dados_extraidos

# Função movida de app.py e modificada para receber render_template_func e generated_folder_path
def gerar_html_string(render_template_func, generated_folder_path, titulo_relatorio, dados_extraidos, titulos_colunas_ordenadas, template_filename='report_template.html', custom_styles=None, image_paths=None, image_adjustments=None, text_blocks_data=None, custom_column_titles=None):
    """Gera a string HTML, embutindo imagens com Base64 e aplicando ajustes de estilo inline.
       Inclui também blocos de texto posicionados.
       Recebe a função render_template e o caminho da pasta gerada como argumentos.
       Aceita títulos de coluna customizados via custom_column_titles.
    """
    print(f"--- Iniciando geração de HTML via template: {template_filename} (Imagens: {len(image_paths or [])}) ---")
    if image_adjustments:
        print(f"LOG (gerador_html): Recebidos ajustes de imagem: {image_adjustments}")
    if custom_column_titles:
        print(f"LOG (gerador_html): Recebidos títulos de coluna customizados: {custom_column_titles}")

    # 1. Preparar Dados das Colunas para o Template
    colunas_para_template = []
    colunas_extraidas_map = dados_extraidos.get('colunas', {})
    for titulo_padrao_interno in titulos_colunas_ordenadas:
        conteudo_html = colunas_extraidas_map.get(titulo_padrao_interno, "<p><i>(Conteúdo não encontrado)</i></p>")
        if titulo_padrao_interno not in colunas_extraidas_map:
            print(f"AVISO (gerador_html): Seção '{titulo_padrao_interno}' não encontrada no MD.")

        titulo_final_para_exibir = titulo_padrao_interno
        if custom_column_titles and isinstance(custom_column_titles, dict):
            titulo_custom = custom_column_titles.get(titulo_padrao_interno)
            if titulo_custom:
                titulo_final_para_exibir = titulo_custom
                print(f"LOG (gerador_html): Título customizado aplicado para '{titulo_padrao_interno}': '{titulo_custom}'")

        colunas_para_template.append({
            'titulo': titulo_final_para_exibir,
            'conteudo_html': conteudo_html
        })

    # 2. Gerar String CSS (Base + Customizados)
    estilo_css_base = """
        /* Estilos base que não serão sobrescritos facilmente por font-size */
        body { font-family: sans-serif; margin: 0; background-color: #ffffff; padding: 20px; }
        .report-container { display: flex; gap: 20px; margin-top: 20px; }
        .graph-area { flex: 1; border-radius: 5px; min-height: 400px; text-align: center; padding: 10px; background-color: #ffffff; } /* <<< MUDADO para branco */
        .graph-area img { position:relative; /* Garante que top/left funcionem */ } /* Estilo base para imagens na área */
        /* --- Restaurado para Flexbox --- */
        .text-columns-area { flex: 3; display: flex; gap: 15px; }
        .coluna {
            border: 1px solid #ddd; border-radius: 5px; padding: 0;
            flex: 1; /* Restaurado flex: 1 */
            min-width: 180px;
            box-shadow: 2px 2px 5px rgba(0,0,0,0.05);
            display: flex; flex-direction: column; /* Restaurado display: flex; */
            overflow: hidden; -webkit-print-color-adjust: exact; print-color-adjust: exact;
        }
        /* --- Fim Restauração --- */
        .coluna .conteudo { padding: 15px; min-height: 40px; cursor: pointer; } /* Garante área clicável mínima e cursor */
        .coluna ul { padding-left: 20px; margin: 0; }
        .coluna li { margin-bottom: 8px; line-height: 1.4; color: #333; }

        /* Estilos de Títulos e Cores Base */
        h1 { text-align: right; color: #00B050; margin-bottom: 10px; padding-right: 20px; font-size: 1.8em; font-weight: bold; cursor: pointer; }
        .coluna h2 { margin: 0; color: #ffffff; padding: 10px 15px; text-align: center; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact; cursor: pointer; }

        /* Cores específicas */
        .text-columns-area .coluna:nth-of-type(1) { background-color: #D5E1F0; } .text-columns-area .coluna:nth-of-type(1) h2 { background-color: #5B9BD5; font-size: 1.05em; }
        .text-columns-area .coluna:nth-of-type(2) { background-color: #D4EDEC; } .text-columns-area .coluna:nth-of-type(2) h2 { background-color: #52CAB8; font-size: 1.05em; }
        .text-columns-area .coluna:nth-of-type(3) { background-color: #D3E9DB; } .text-columns-area .coluna:nth-of-type(3) h2 { background-color: #49BF64; font-size: 0.95em; }
        .text-columns-area .coluna:nth-of-type(4) { background-color: #D9E4D3; } .text-columns-area .coluna:nth-of-type(4) h2 { background-color: #70AD47; font-size: 0.85em; }
    """

    estilo_css_custom = ""
    if custom_styles and isinstance(custom_styles, dict):
        estilo_css_custom += "\n    /* Estilos Customizados de Fonte */\n"
        for seletor, tamanho in custom_styles.items():
            if isinstance(seletor, str) and isinstance(tamanho, str) and re.match(r"^[\.\#\:\-\w\s\(\)]+$", seletor) and re.match(r"^[\d\.]+(px|em|rem|%|pt)$", tamanho, re.IGNORECASE):
                estilo_css_custom += f"    {seletor} {{ font-size: {tamanho} !important; }}\n"
            else:
                print(f"AVISO (gerador_html): Ignorando regra de estilo customizada inválida: '{seletor}': '{tamanho}'")

    css_final = estilo_css_base + estilo_css_custom

    # 3. Processar Imagens para Data URIs e Estilos Inline
    images_for_template = []
    if image_paths:
        print("LOG (gerador_html): Codificando imagens e aplicando ajustes...")
        for img_relative_path in image_paths:
            data_uri = None
            inline_style = ""
            adjustments_to_apply = None
            try:
                # --- Codificação para Data URI ---
                img_full_path = os.path.join(generated_folder_path, img_relative_path) # Usa o path recebido
                if not os.path.exists(img_full_path):
                    print(f"AVISO (gerador_html): Imagem não encontrada em {img_full_path}")
                    continue
                mime_type, _ = mimetypes.guess_type(img_full_path)
                if not mime_type or not mime_type.startswith('image/'):
                    print(f"AVISO (gerador_html): Tipo MIME inválido para {img_full_path}")
                    continue
                with open(img_full_path, 'rb') as img_file:
                    base64_encoded_data = base64.b64encode(img_file.read())
                    base64_string = base64_encoded_data.decode('utf-8')
                data_uri = f"data:{mime_type};base64,{base64_string}"

                # --- Lógica para encontrar ajustes ---
                if image_adjustments and img_relative_path in image_adjustments:
                    adjustments_to_apply = image_adjustments[img_relative_path]
                    print(f"LOG (gerador_html): Ajustes encontrados para '{img_relative_path}' -> {adjustments_to_apply}")
                else:
                     print(f"DEBUG (gerador_html): Nenhum ajuste encontrado para '{img_relative_path}'")

                # --- Aplicar Estilos Inline ---
                if adjustments_to_apply:
                    style_parts = ["position: relative;"]
                    if adjustments_to_apply.get('top'): style_parts.append(f"top: {adjustments_to_apply['top']};")
                    if adjustments_to_apply.get('left'): style_parts.append(f"left: {adjustments_to_apply['left']};")
                    if adjustments_to_apply.get('width'): style_parts.append(f"width: {adjustments_to_apply['width']};")
                    inline_style = " ".join(style_parts)
                    print(f"LOG (gerador_html): Aplicando estilo '{inline_style}' para {img_relative_path}")
                else:
                    inline_style = "position: relative;"

                images_for_template.append({'uri': data_uri, 'style': inline_style})

            except Exception as e_img_process:
                print(f"ERRO (gerador_html): Erro ao processar/embutir imagem '{img_relative_path}': {e_img_process}")
                traceback.print_exc()

    # 4. Renderizar o Template
    try:
        # Usa a função render_template recebida como argumento
        html_renderizado = render_template_func(
            template_filename,
            titulo_relatorio=titulo_relatorio,
            css=css_final,
            colunas=colunas_para_template,
            images_for_template=images_for_template,
            text_blocks_data=text_blocks_data
        )
        print(f"--- Renderização final do template '{template_filename}' concluída ---")
        return html_renderizado
    except Exception as e_render:
        print(f"ERRO GRAVE (gerador_html): Erro ao renderizar template '{template_filename}': {e_render}")
        traceback.print_exc() # Loga o traceback completo no novo módulo
        # Levanta o erro para que a rota que chamou possa tratá-lo (ex: mostrar flash)
        raise e_render 