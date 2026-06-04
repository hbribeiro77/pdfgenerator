import re
import os
from datetime import date # Importa date

# --- Configuração ---
ARQUIVO_MD_ENTRADA = 'exemplo_relatorio_sprint.md'
ARQUIVO_HTML_SAIDA = 'relatorio_sprint.html'
# Títulos como devem aparecer no HTML final (e na ordem desejada)
SECOES_COLUNAS = [
    "Entregáveis da Sprint",
    "Projetos da Sprint",
    "Manutenção – Concluídas",
    "Manutenção – Não concluídas"
]
# Mapeamento: "Título de Exibição no HTML" -> "Título Exato no Markdown"
MAPEAMENTO_TITULOS_MD = {
    "Entregáveis da Sprint": "Entregáveis da Sprint", # Mantém ##
    "Projetos da Sprint": "Projetos da Sprint",     # Mantém ##
    "Manutenção – Concluídas": "Tarefas Concluídas",     # Busca por ### Tarefas Concluídas
    "Manutenção – Não concluídas": "Tarefas em Andamento" # Busca por ### Tarefas em Andamento
}
# Inverte o mapeamento para facilitar a busca: "Título MD" -> "Título Exibição"
MAPEAMENTO_INVERTIDO = {v: k for k, v in MAPEAMENTO_TITULOS_MD.items()}


# --- Função de Extração ---
def extrair_dados_markdown(caminho_arquivo_md, titulos_colunas_ordenadas, mapeamento_titulos):
    """Lê um arquivo Markdown e extrai o conteúdo das colunas especificadas,
       usando um mapeamento para encontrar os títulos corretos no MD.
       Não extrai mais o título principal do MD."""
    print(f"--- Iniciando extração de {caminho_arquivo_md} ---")
    # Inicializa sem a chave 'titulo_relatorio'
    dados_extraidos = {'colunas': {}}
    try:
        with open(caminho_arquivo_md, 'r', encoding='utf-8') as f:
            linhas = f.readlines()
    except FileNotFoundError:
        print(f"Erro: Arquivo '{caminho_arquivo_md}' não encontrado.")
        return None
    except Exception as e:
        print(f"Erro ao ler o arquivo '{caminho_arquivo_md}': {e}")
        return None

    # Remove a lógica de extração do título principal (primeira linha #)
    # if linhas and linhas[0].strip().startswith('# '):
    #     dados_extraidos['titulo_relatorio'] = linhas[0].strip()[2:].strip()
    #     print(f"LOG: Título principal encontrado: '{dados_extraidos['titulo_relatorio']}'")
    #     linhas = linhas[1:]
    # else:
    #     print("Aviso: Título principal não encontrado.")

    coluna_atual_titulo_exibicao = None
    conteudo_coluna_temp = []
    mapeamento_invertido_local = {v: k for k, v in mapeamento_titulos.items()} # MD -> Exibição

    print("LOG: Iniciando varredura das linhas para colunas alvo...")
    for linha in linhas:
        # Remove quebras de linha do final e espaços em branco das pontas
        linha_strip = linha.rstrip('\r\n').strip()

        # Verifica se é o início de uma nova seção ## ou ###
        match_secao_h2 = re.match(r'^##\s+(.*?)(\s*)$', linha_strip)
        match_secao_h3 = re.match(r'^###\s+(.*?)(\s*)$', linha_strip)
        match_secao = match_secao_h2 or match_secao_h3

        if match_secao:
            # Salva a coluna anterior se estava capturando
            if coluna_atual_titulo_exibicao and conteudo_coluna_temp:
                 print(f"LOG: Finalizando captura da coluna anterior: '{coluna_atual_titulo_exibicao}'")
                 # CORREÇÃO: Usar \n normal
                 items_html = '\n'.join([f'  <li>{item}</li>' for item in conteudo_coluna_temp])
                 html_lista = f'<ul>\n{items_html}\n</ul>'
                 dados_extraidos['colunas'][coluna_atual_titulo_exibicao] = html_lista

            # Verifica se a nova seção (H2 ou H3) está no nosso mapeamento
            titulo_md_encontrado = match_secao.group(1).strip()

            if titulo_md_encontrado in mapeamento_invertido_local:
                titulo_exibicao_correspondente = mapeamento_invertido_local[titulo_md_encontrado]
                print(f"LOG: Encontrada seção mapeada: '{titulo_md_encontrado}' (Exibição: '{titulo_exibicao_correspondente}')")
                coluna_atual_titulo_exibicao = titulo_exibicao_correspondente
                conteudo_coluna_temp = [] # Reinicia a captura
            else:
                # Se não for uma seção mapeada, para de capturar a anterior (se estava)
                # print(f"LOG: Seção '{titulo_md_encontrado}' não mapeada, ignorando.") # Descomentar para debug
                coluna_atual_titulo_exibicao = None
                conteudo_coluna_temp = []
            continue

        # Se está capturando conteúdo de uma coluna mapeada
        if coluna_atual_titulo_exibicao:
            # Ignora linhas vazias, separadores de tabela ou imagens markdown
            # CORREÇÃO: Regex para ignorar imagens e tabelas (sem escapes extras)
            if linha_strip and not re.match(r'^\|?-+[:|]-*\|?$', linha_strip) and not re.match(r'^!\[.*\]\(.*\)$', linha_strip):
                # Captura itens de lista (-) ou títulos em negrito (**)
                # Ajustado para tratar melhor a limpeza
                if linha_strip.startswith(('-', '*', '**')): # Verifica início com -, * ou **
                    item_texto = linha_strip

                    # 1. Remove marcadores de lista padrão (-espaço ou *espaço)
                    if item_texto.startswith('- '):
                        item_texto = item_texto[2:]
                    elif item_texto.startswith('* '):
                        item_texto = item_texto[2:]

                    # 2. Remove marcadores de negrito (**texto**)
                    if item_texto.startswith('**') and item_texto.endswith('**'):
                         # Garante que não é apenas "****"
                        if len(item_texto) > 4 :
                            item_texto = item_texto[2:-2]
                        else: # Se for só "****", vira vazio
                             item_texto = ""
                    elif item_texto.startswith('**'): # Remove só no início se não tiver no fim
                        item_texto = item_texto[2:]
                    elif item_texto.endswith('**'): # Remove só no fim se não tiver no início
                        item_texto = item_texto[:-2]

                    # 3. Remove qualquer marcador inicial (- ou *) remanescente e espaços
                    item_texto = item_texto.strip()
                    if item_texto.startswith('*') or item_texto.startswith('-'):
                         item_texto = item_texto[1:].strip()

                    # 4. Remove negrito interno (opcional, pode remover formatação útil)
                    # Descomentar a linha abaixo se quiser remover TODOS os '**'
                    # item_texto = item_texto.replace('**','')

                    if item_texto:
                        print(f"LOG: Adicionando item à coluna '{coluna_atual_titulo_exibicao}': '{item_texto[:50]}...'")
                        conteudo_coluna_temp.append(item_texto)
                # Pode adicionar lógica para outros tipos de linha aqui se necessário

    # Salva a última coluna capturada (se houver)
    if coluna_atual_titulo_exibicao and conteudo_coluna_temp:
        print(f"LOG: Finalizando captura da última coluna: '{coluna_atual_titulo_exibicao}'")
        # CORREÇÃO: Usar \n normal
        items_html = '\n'.join([f'  <li>{item}</li>' for item in conteudo_coluna_temp])
        html_lista = f'<ul>\n{items_html}\n</ul>'
        dados_extraidos['colunas'][coluna_atual_titulo_exibicao] = html_lista

    # Verifica quais colunas esperadas (titulos_colunas_ordenadas) foram de fato encontradas
    colunas_encontradas = list(dados_extraidos['colunas'].keys())
    colunas_faltando = [titulo for titulo in titulos_colunas_ordenadas if titulo not in colunas_encontradas]

    print(f"LOG: Colunas extraídas (Exibição): {colunas_encontradas}")
    if colunas_faltando:
        print(f"AVISO: As seguintes colunas esperadas não foram encontradas no mapeamento/Markdown: {colunas_faltando}")

    print("--- Fim da extração ---")
    return dados_extraidos

# --- Função de Geração HTML ---
def gerar_html(titulo_relatorio, dados_extraidos, titulos_colunas_ordenadas, arquivo_saida):
    """Gera um arquivo HTML com base nos dados extraídos e um título fornecido."""
    print("--- Iniciando geração do HTML ---")
    # Usa o título passado como argumento
    # titulo_relatorio = dados_extraidos.get('titulo_relatorio', 'Relatório de Sprint')
    colunas_extraidas = dados_extraidos.get('colunas', {})

    # Estilos CSS (com base nas cores e layout definidos)
    estilo_css = """
    <style>
        body { font-family: sans-serif; margin: 5px 20px 20px 20px; background-color: #ffffff; }
        h1 {
            text-align: right; color: #00B050; margin-bottom: 10px; padding-right: 20px;
            font-size: 1.8em; font-weight: bold;
        }
        .report-container { display: flex; gap: 20px; }
        .graph-area { flex: 1; border-radius: 5px; min-height: 400px; } /* Área vazia */
        .text-columns-area { flex: 3; display: flex; gap: 15px; }
        .coluna {
            border: 1px solid #ddd; border-radius: 5px; padding: 0; flex: 1; min-width: 180px;
            box-shadow: 2px 2px 5px rgba(0,0,0,0.05); display: flex; flex-direction: column;
            overflow: hidden; -webkit-print-color-adjust: exact; print-color-adjust: exact;
        }
        .coluna h2 {
            margin: 0; font-size: 1.05em; color: #ffffff; padding: 10px 15px;
            text-align: center; font-weight: bold; -webkit-print-color-adjust: exact; print-color-adjust: exact;
        }
        .coluna .conteudo { padding: 15px; }
        .coluna ul { padding-left: 20px; margin: 0; }
        .coluna li { margin-bottom: 8px; line-height: 1.4; color: #333; }

        /* Cores (baseado em esquema_cores_relatorio.md) */
        .text-columns-area .coluna:nth-of-type(1) { background-color: #D5E1F0; }
        .text-columns-area .coluna:nth-of-type(1) h2 { background-color: #5B9BD5; }
        .text-columns-area .coluna:nth-of-type(2) { background-color: #D4EDEC; }
        .text-columns-area .coluna:nth-of-type(2) h2 { background-color: #52CAB8; }
        .text-columns-area .coluna:nth-of-type(3) { background-color: #D3E9DB; }
        .text-columns-area .coluna:nth-of-type(3) h2 { background-color: #49BF64; font-size: 0.95em; } /* Fonte menor */
        .text-columns-area .coluna:nth-of-type(4) { background-color: #D9E4D3; }
        .text-columns-area .coluna:nth-of-type(4) h2 { background-color: #70AD47; font-size: 0.85em; } /* Fonte menor */
    </style>
    """

    # Monta o HTML das colunas na ordem especificada
    html_colunas = ""
    for titulo_col in titulos_colunas_ordenadas:
        if titulo_col in colunas_extraidas:
            conteudo_html = colunas_extraidas[titulo_col]
            html_colunas += f'''
        <div class="coluna">
            <h2>{titulo_col}</h2>
            <div class="conteudo">
                {conteudo_html}
            </div>
        </div>
            '''
        else:
            # Adiciona uma coluna vazia se a seção não foi encontrada no MD
            print(f"AVISO: Seção '{titulo_col}' não encontrada no Markdown, gerando coluna vazia.")
            html_colunas += f'''
        <div class="coluna">
            <h2>{titulo_col}</h2>
            <div class="conteudo">
                <p><i>(Conteúdo não encontrado)</i></p>
            </div>
        </div>
            '''

    # Template HTML final
    template_html = f'''
    <!DOCTYPE html>
    <html lang="pt-BR">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>{titulo_relatorio}</title>
        {estilo_css}
    </head>
    <body>
        <h1>{titulo_relatorio}</h1>
        <div class="report-container">
            <div class="graph-area">
                <!-- Espaço reservado para gráficos -->
            </div>
            <div class="text-columns-area">
                {html_colunas}
            </div>
        </div>
    </body>
    </html>
    '''

    try:
        with open(arquivo_saida, 'w', encoding='utf-8') as f:
            f.write(template_html)
        print(f"Relatório HTML gerado com sucesso em: {arquivo_saida}")
    except Exception as e:
        print(f"Erro ao salvar o arquivo HTML '{arquivo_saida}': {e}")

# --- Bloco Principal ---
if __name__ == "__main__":
    print(f"--- Executando script para gerar relatório de {ARQUIVO_MD_ENTRADA} ---")
    # Passa o mapeamento para a função de extração
    dados = extrair_dados_markdown(ARQUIVO_MD_ENTRADA, SECOES_COLUNAS, MAPEAMENTO_TITULOS_MD)

    if dados and dados['colunas']:
        print("\n--- Gerando Relatório HTML ---")
        # Gera a data e o título dinamicamente
        data_hoje = date.today().strftime("%d/%m/%Y")
        titulo_final = f"Report Sprint Review ({data_hoje})"
        print(f"LOG: Usando título dinâmico: '{titulo_final}'")
        # Passa o título dinâmico para gerar_html
        gerar_html(titulo_final, dados, SECOES_COLUNAS, ARQUIVO_HTML_SAIDA)
    elif dados:
         print("\n--- Nenhuma coluna mapeada foi encontrada no arquivo Markdown. HTML não gerado. ---")
    else:
        print("\n--- Erro na extração. HTML não gerado. ---")

    print("\n--- Fim da Execução ---") 