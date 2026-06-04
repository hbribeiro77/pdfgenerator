import os
import traceback
from datetime import date
from flask import render_template, flash # Importar para renderizar e mostrar mensagens
import werkzeug.utils

def gerar_e_salvar_capa_html(cover_data, generated_folder):
    """Renderiza o template da capa, salva o HTML e retorna o nome do arquivo salvo.
       Retorna None se ocorrer um erro.
    """
    try:
        # 1. Renderizar o template da capa com os dados recebidos
        print(f"LOG (gerador_capa): Renderizando template capa.html com dados: {cover_data}")
        html_content = render_template('capa.html', **cover_data)
        if not html_content:
            # Levanta um erro se a renderização falhar (template não encontrado, etc.)
            raise ValueError("Falha ao renderizar o template da capa (conteúdo vazio).")

        # 2. Definir nome do arquivo de saída
        safe_subtitle_part = werkzeug.utils.secure_filename(cover_data.get('cover_subtitle', 'capa'))[:30]
        if not safe_subtitle_part: safe_subtitle_part = "capa" # Garante que não seja vazio
        capa_filename = f"{safe_subtitle_part}_{date.today().strftime('%Y%m%d')}.html"
        filepath_html = os.path.join(generated_folder, capa_filename)

        # 3. Salvar o HTML gerado
        try:
            with open(filepath_html, 'w', encoding='utf-8') as f_html:
                f_html.write(html_content)
            print(f"LOG (gerador_capa): Arquivo HTML da capa '{capa_filename}' salvo em '{filepath_html}'")
            return capa_filename # Retorna o nome do arquivo em caso de sucesso
        except Exception as e_write:
            print(f"ERRO (gerador_capa): Erro ao salvar o arquivo HTML da capa '{capa_filename}': {e_write}")
            traceback.print_exc()
            flash(f'Erro técnico ao salvar o arquivo da capa: {e_write}')
            return None # Indica falha no salvamento

    except Exception as e_render:
        # Captura erros durante a renderização ou definição do nome
        print(f"ERRO (gerador_capa): Erro durante a geração da capa: {e_render}")
        traceback.print_exc()
        # Usar flash para notificar o usuário sobre o erro de renderização
        if isinstance(e_render, ValueError):
             flash(str(e_render)) # Mostra a mensagem específica do ValueError
        else:
             flash(f"Erro técnico inesperado ao gerar a capa: {e_render}")
        return None # Indica falha geral 