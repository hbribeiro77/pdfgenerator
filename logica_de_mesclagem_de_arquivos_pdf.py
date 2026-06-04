from io import BytesIO
from pypdf import PdfWriter
import traceback
from flask import flash # Importar flash para mensagens de erro/aviso

def mesclar_pdfs_recebidos(pdf_files):
    """Recebe uma lista de FileStorage objects (PDFs), mescla-os em memória e retorna
       um BytesIO stream com o PDF mesclado e uma lista de avisos.
       Retorna (None, []) em caso de erro fatal ou nenhum PDF válido processado.
    """
    merger = PdfWriter()
    output_stream = BytesIO()
    avisos = [] # Lista para guardar mensagens de aviso

    try:
        print(f"LOG (mesclador): Iniciando mesclagem de {len(pdf_files)} arquivos PDF...")
        arquivos_anexados = 0
        for pdf_file in pdf_files:
            try:
                # Tenta anexar cada arquivo (acessando o stream do FileStorage)
                merger.append(fileobj=pdf_file.stream)
                print(f"LOG (mesclador): Anexado arquivo: {pdf_file.filename}")
                arquivos_anexados += 1
            except Exception as e_append:
                # Pula arquivos corrompidos ou inválidos, mas avisa
                aviso = f"Aviso: O arquivo '{pdf_file.filename}' parece inválido ou corrompido e foi ignorado. Erro: {e_append}"
                print(f"AVISO (mesclador): Falha ao anexar o arquivo '{pdf_file.filename}': {e_append}. Pulando este arquivo.")
                avisos.append(aviso)

        # Verifica se algo foi realmente mesclado
        if arquivos_anexados == 0 or len(merger.pages) == 0:
             print("ERRO (mesclador): Nenhum arquivo PDF válido pôde ser processado.")
             # Adiciona um aviso geral se nenhum arquivo foi anexado
             if arquivos_anexados == 0:
                 avisos.append("Nenhum dos arquivos selecionados pôde ser processado.")
             merger.close()
             return None, avisos # Retorna None para indicar falha

        # Escreve o resultado no stream de saída
        merger.write(output_stream)
        output_stream.seek(0)
        print("LOG (mesclador): Mesclagem concluída.")
        return output_stream, avisos # Retorna o stream e os avisos

    except Exception as e_merge:
        print(f"ERRO (mesclador): Erro durante a mesclagem geral dos PDFs: {e_merge}")
        traceback.print_exc()
        avisos.append(f"Erro inesperado durante a mesclagem: {e_merge}")
        return None, avisos # Retorna None em caso de erro grave
    finally:
        if merger:
            merger.close() # Garante que o PdfWriter seja fechado 