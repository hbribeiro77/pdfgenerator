import os
from datetime import datetime

import werkzeug.utils

def salvar_arquivo_markdown(file_md, upload_folder):
    """Salva o arquivo Markdown na pasta de upload.
       Retorna o nome base do arquivo, o nome completo salvo e o caminho completo.
    """
    try:
        filename_md_base = os.path.splitext(werkzeug.utils.secure_filename(file_md.filename))[0]
        filename_md = filename_md_base + '.md'
        filepath_md = os.path.join(upload_folder, filename_md)
        file_md.save(filepath_md)
        print(f"LOG (gerenciador_arquivos): Arquivo Markdown '{filename_md}' salvo em '{filepath_md}'")
        return filename_md_base, filename_md, filepath_md
    except Exception as e:
        print(f"ERRO (gerenciador_arquivos): Falha ao salvar arquivo Markdown '{file_md.filename}': {e}")
        # Levanta a exceção para ser tratada na rota
        raise RuntimeError(f"Erro ao salvar o arquivo Markdown: {e}") from e


def salvar_conteudo_markdown_em_ficheiro(conteudo_texto, upload_folder, nome_base_sugerido=None):
    """Grava conteúdo Markdown UTF-8 em `upload_folder` e devolve o mesmo trio que `salvar_arquivo_markdown`.

    `nome_base_sugerido` é opcional (sem extensão .md); será sanitizado. Se vazio ou inválido,
    usa um nome base com timestamp para evitar colisões.
    """
    if not isinstance(conteudo_texto, str):
        raise RuntimeError("O conteúdo Markdown deve ser uma string (texto UTF-8).")

    base = None
    if nome_base_sugerido:
        base = os.path.splitext(werkzeug.utils.secure_filename(nome_base_sugerido.strip()))[0]
    if not base:
        base = werkzeug.utils.secure_filename(
            f"status_import_{datetime.now().strftime('%Y%m%d_%H%M%S')}"
        )

    filename_md = base + ".md"
    filepath_md = os.path.join(upload_folder, filename_md)
    counter = 1
    orig_base = base
    while os.path.exists(filepath_md):
        base = f"{orig_base}_{counter}"
        filename_md = base + ".md"
        filepath_md = os.path.join(upload_folder, filename_md)
        counter += 1

    try:
        with open(filepath_md, "w", encoding="utf-8") as f_out:
            f_out.write(conteudo_texto)
        print(
            f"LOG (gerenciador_arquivos): Markdown gravado a partir de string: '{filename_md}' em '{filepath_md}'"
        )
        return base, filename_md, filepath_md
    except Exception as e:
        print(f"ERRO (gerenciador_arquivos): Falha ao gravar Markdown a partir de string: {e}")
        raise RuntimeError(f"Erro ao gravar o arquivo Markdown: {e}") from e


def atualizar_conteudo_ficheiro_markdown_existente(conteudo_texto, upload_folder, filename_md):
    """Sobrescreve um .md já existente em `upload_folder` (mantém o nome do ficheiro)."""
    if not isinstance(conteudo_texto, str):
        raise RuntimeError("O conteúdo Markdown deve ser uma string (texto UTF-8).")
    safe_name = werkzeug.utils.secure_filename(filename_md)
    if not safe_name.endswith(".md"):
        raise RuntimeError(f"Nome de ficheiro Markdown inválido: {filename_md}")
    filepath_md = os.path.join(upload_folder, safe_name)
    if not os.path.isfile(filepath_md):
        raise RuntimeError(f"Ficheiro Markdown não encontrado para atualizar: {filepath_md}")
    try:
        with open(filepath_md, "w", encoding="utf-8") as f_out:
            f_out.write(conteudo_texto)
        print(
            f"LOG (gerenciador_arquivos): Markdown atualizado no ficheiro existente '{safe_name}' em '{filepath_md}'"
        )
        return filepath_md
    except Exception as e:
        print(f"ERRO (gerenciador_arquivos): Falha ao atualizar Markdown em '{filepath_md}': {e}")
        raise RuntimeError(f"Erro ao atualizar o arquivo Markdown: {e}") from e


def criar_subpasta_imagens(generated_folder, base_filename):
    """Cria a subpasta para imagens baseada no nome do arquivo.
       Retorna o nome da subpasta e o caminho completo da pasta.
    """
    try:
        image_subdir_name = f"{base_filename}_images"
        image_folder_path = os.path.join(generated_folder, image_subdir_name)
        os.makedirs(image_folder_path, exist_ok=True)
        print(f"LOG (gerenciador_arquivos): Pasta de imagens criada/assegurada: '{image_folder_path}'")
        return image_subdir_name, image_folder_path
    except Exception as e:
        print(f"ERRO (gerenciador_arquivos): Falha ao criar pasta de imagens para '{base_filename}': {e}")
        raise RuntimeError(f"Erro ao criar diretório de imagens: {e}") from e

def salvar_imagens_upload(image_files, image_folder_path, image_subdir_name, allowed_image_func):
    """Salva uma lista de arquivos de imagem (do upload inicial).
       Gera nomes únicos e retorna uma lista de caminhos relativos salvos.
    """
    uploaded_image_paths = []
    print(f"LOG (gerenciador_arquivos): Recebidas {len(image_files)} imagens para salvar em '{image_subdir_name}'")
    for image_file in image_files:
        if image_file and image_file.filename != '' and allowed_image_func(image_file.filename):
            original_secure_filename = werkzeug.utils.secure_filename(image_file.filename)
            base_name, extension = os.path.splitext(original_secure_filename)
            if not base_name: base_name = "image"

            save_filename = f"{base_name}{extension}"
            img_save_path = os.path.join(image_folder_path, save_filename)
            counter = 1
            while os.path.exists(img_save_path):
                save_filename = f"{base_name}_{counter}{extension}"
                img_save_path = os.path.join(image_folder_path, save_filename)
                counter += 1
            try:
                image_file.save(img_save_path)
                relative_img_path = os.path.join(image_subdir_name, save_filename).replace('\\', '/')
                uploaded_image_paths.append(relative_img_path)
                print(f"LOG (gerenciador_arquivos): Imagem salva: '{img_save_path}' (Relativo: '{relative_img_path}')")
            except Exception as e_img_save:
                print(f"ERRO (gerenciador_arquivos): ao salvar imagem '{save_filename}': {e_img_save}")
                # Não levanta exceção aqui, apenas loga e continua com as outras imagens
        elif image_file and image_file.filename != '':
            print(f"AVISO (gerenciador_arquivos): Imagem ignorada (tipo inválido): '{image_file.filename}'")
    return uploaded_image_paths

def salvar_novas_imagens_preview(new_image_files, image_folder_path, image_subdir_name, allowed_image_func):
    """Salva novas imagens adicionadas via preview.
       Gera nomes únicos, retorna lista de caminhos relativos salvos E
       um dicionário mapeando nome original seguro para caminho relativo salvo.
    """
    newly_saved_paths = []
    original_filename_to_relative_path = {}
    print(f"LOG (gerenciador_arquivos): Recebidas {len(new_image_files)} novas imagens (preview) para salvar em '{image_subdir_name}'")

    for image_file in new_image_files:
        if image_file and image_file.filename != '' and allowed_image_func(image_file.filename):
            original_secure_filename = werkzeug.utils.secure_filename(image_file.filename)
            base_name, extension = os.path.splitext(original_secure_filename)
            if not base_name: base_name = "new_image"

            save_filename = f"{base_name}{extension}"
            img_save_path = os.path.join(image_folder_path, save_filename)
            counter = 1
            while os.path.exists(img_save_path):
                save_filename = f"{base_name}_{counter}{extension}"
                img_save_path = os.path.join(image_folder_path, save_filename)
                counter += 1
            try:
                image_file.save(img_save_path)
                relative_img_path = os.path.join(image_subdir_name, save_filename).replace('\\', '/')
                newly_saved_paths.append(relative_img_path)
                original_filename_to_relative_path[original_secure_filename] = relative_img_path
                print(f"LOG (gerenciador_arquivos): Nova imagem salva: '{img_save_path}' (Relativo: '{relative_img_path}', Original: '{original_secure_filename}')")
            except Exception as e_img_save:
                print(f"ERRO (gerenciador_arquivos): ao salvar nova imagem '{save_filename}': {e_img_save}")
        elif image_file and image_file.filename != '':
            print(f"AVISO (gerenciador_arquivos): Nova imagem ignorada (tipo inválido): '{image_file.filename}'")
    return newly_saved_paths, original_filename_to_relative_path 