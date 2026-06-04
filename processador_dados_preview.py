import os
import json
import werkzeug.utils

# Importa funções de outros módulos se necessário (ex: salvar imagens)
from gerenciador_de_arquivos_de_relatorio import salvar_novas_imagens_preview
from validadores_de_arquivos_para_upload import allowed_image_file

def processar_dados_customizados(form_data, new_image_files, session, app_config, safe_filename):
    """Processa os dados recebidos do formulário de preview customizado.

    Extrai, valida e processa:
    - Estilos customizados (JSON)
    - Ajustes de imagem (JSON)
    - Paths de imagens deletadas (JSON)
    - Novas imagens enviadas
    - Informações da sessão (MD original, template, paths de imagens originais)

    Retorna um dicionário com os dados processados e prontos para gerar o HTML final,
    ou None se ocorrer um erro crítico de validação/processamento.
    """
    try:
        # 1. Extrair dados básicos do formulário
        custom_styles_json = form_data.get('custom_styles')
        original_md_filename = form_data.get('original_md_filename')
        selected_template = form_data.get('selected_template_name')
        image_adjustments_json = form_data.get('image_adjustments')
        deleted_paths_json = form_data.get('deleted_paths')
        text_blocks_json = form_data.get('text_blocks')

        if not original_md_filename or not selected_template:
            print("ERRO (processador_preview): Nome do MD original ou template não recebido.")
            return None # Erro crítico

        # 2. Recuperar dados da sessão
        original_image_paths = session.get(f'{safe_filename}_images', [])

        # 3. Validar caminho do arquivo MD original
        safe_original_md_filename = werkzeug.utils.secure_filename(original_md_filename)
        filepath_md = os.path.join(app_config['UPLOAD_FOLDER'], safe_original_md_filename)
        if not os.path.exists(filepath_md):
             print(f"ERRO (processador_preview): Arquivo MD original '{filepath_md}' não encontrado.")
             # Considerar lançar uma exceção específica ou retornar uma mensagem de erro?
             # Por enquanto, retornamos None, a rota mostrará uma mensagem genérica.
             return None

        # 4. Processar JSONs recebidos com validação
        image_adjustments = {}
        if image_adjustments_json:
            try:
                image_adjustments = json.loads(image_adjustments_json)
                if not isinstance(image_adjustments, dict): raise ValueError("Ajustes de imagem devem ser um objeto JSON.")
                print(f"LOG (processador_preview): Ajustes recebidos: {image_adjustments}")
            except (json.JSONDecodeError, ValueError) as e:
                print(f"ERRO (processador_preview) ao processar ajustes de imagem: {e}")
                # Erro não fatal, continua com ajustes vazios, mas loga.
                image_adjustments = {}

        deleted_paths = []
        if deleted_paths_json:
            try:
                deleted_paths = json.loads(deleted_paths_json)
                if not isinstance(deleted_paths, list): raise ValueError("deleted_paths deve ser uma lista JSON.")
                print(f"LOG (processador_preview): Paths deletados recebidos: {deleted_paths}")
            except (json.JSONDecodeError, ValueError) as e:
                 print(f"ERRO (processador_preview) ao processar deleted_paths: {e}")
                 deleted_paths = [] # Erro não fatal

        custom_styles = {}
        if custom_styles_json:
            try:
                 custom_styles = json.loads(custom_styles_json)
                 if not isinstance(custom_styles, dict): raise ValueError("Estilos customizados devem ser um objeto JSON.")
                 print(f"LOG (processador_preview): Estilos customizados recebidos: {custom_styles}")
            except (json.JSONDecodeError, ValueError) as e:
                 print(f"ERRO (processador_preview) ao processar custom_styles: {e}")
                 custom_styles = {} # Erro não fatal

        # Adicionado: Processar text_block_adjustments
        text_block_adjustments = {}
        if text_blocks_json:
            try:
                text_block_adjustments = json.loads(text_blocks_json)
                if not isinstance(text_block_adjustments, dict): raise ValueError("Ajustes de bloco de texto devem ser um objeto JSON.")
                print(f"LOG (processador_preview): Ajustes de texto recebidos (chave 'text_blocks'): {text_block_adjustments}")
            except (json.JSONDecodeError, ValueError) as e:
                 print(f"ERRO (processador_preview) ao processar text_blocks: {e}")
                 text_block_adjustments = {} # Erro não fatal

        document_title_raw = form_data.get("document_title")
        document_title = (str(document_title_raw).strip() if document_title_raw and str(document_title_raw).strip() else None)
        if document_title:
            print(f"LOG (processador_preview): Título do documento (preview) recebido: {document_title!r}")

        # 5. Filtrar imagens originais (removendo as deletadas)
        current_image_paths = [p for p in original_image_paths if p not in deleted_paths]
        print(f"LOG (processador_preview): Paths originais após remoção: {current_image_paths}")

        # 6. Processar e salvar novas imagens (usando função externa)
        newly_saved_paths = []
        original_filename_to_relative_path = {}
        if new_image_files:
            report_base_name = os.path.splitext(safe_filename)[0]
            image_subdir_name = f"{report_base_name}_images"
            image_folder_path = os.path.join(app_config['GENERATED_FOLDER'], image_subdir_name)
            # Garante que a pasta exista
            os.makedirs(image_folder_path, exist_ok=True)

            # Chama a função do gerenciador de arquivos
            # Note que passamos 'allowed_image_file' importada neste módulo
            newly_saved_paths, original_filename_to_relative_path = salvar_novas_imagens_preview(
                new_image_files, image_folder_path, image_subdir_name, allowed_image_file
            )
            print(f"DEBUG (processador_preview): Mapeamento nome->path gerado: {original_filename_to_relative_path}")

        # 7. Combinar listas de paths de imagens
        final_image_paths = current_image_paths + newly_saved_paths
        print(f"LOG (processador_preview): Lista final combinada de imagens: {final_image_paths}")

        # 8. Traduzir chaves de image_adjustments para usar paths relativos finais
        final_adjustments = {}
        if image_adjustments:
             print(f"LOG (processador_preview): Traduzindo chaves de ajustes: {image_adjustments}")
             prefix = '/generated_files/' # Prefixo esperado nas chaves de imagens originais vindas do JS
             for key, value in image_adjustments.items():
                 if key.startswith(prefix):
                     # Chave de imagem original (pathname completo vindo do JS)
                     relative_path = key[len(prefix):] # Extrai o path relativo (ex: subdir/img.png)
                     if relative_path in final_image_paths: # Garante que a imagem ainda existe
                          final_adjustments[relative_path] = value
                          print(f"  -> Mapeado ajuste [Original]: '{relative_path}' -> {value}")
                     else:
                          print(f"  -> Ignorando ajuste para imagem original deletada ou inválida: '{relative_path}' (chave JS: '{key}')")
                 elif key in original_filename_to_relative_path:
                     # Chave de imagem nova (nome original do arquivo vindo do JS)
                     final_relative_path = original_filename_to_relative_path[key]
                     final_adjustments[final_relative_path] = value
                     print(f"  -> Mapeado ajuste [Nova]: '{final_relative_path}' (chave JS: '{key}') -> {value}")
                 else:
                     # Chave não reconhecida (nem como path original, nem como nome de arquivo novo)
                     print(f"  -> Ignorando ajuste com chave JS não reconhecida: '{key}'")
        print(f"LOG (processador_preview): Dicionário final de ajustes: {final_adjustments}")

        # 9. Retornar dicionário com dados processados
        return {
            'filepath_md': filepath_md,
            'selected_template': selected_template,
            'custom_styles': custom_styles,
            'final_image_paths': final_image_paths,
            'final_adjustments': final_adjustments,
            'text_block_adjustments': text_block_adjustments,
            'document_title': document_title,
        }

    except Exception as e:
        # Captura qualquer erro inesperado durante o processamento
        print(f"ERRO CRÍTICO (processador_preview) inesperado: {e}")
        import traceback
        traceback.print_exc()
        return None # Indica falha geral 