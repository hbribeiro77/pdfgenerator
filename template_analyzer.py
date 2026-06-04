import re
import os

def analyze_template_variables(template_path):
    """Lê um arquivo de template HTML e extrai nomes de variáveis Jinja2.

    Args:
        template_path (str): O caminho completo para o arquivo de template.

    Returns:
        list: Uma lista única de nomes de variáveis/objetos encontrados (ex: 'titulo', 'coluna.nome'),
              ou None se o arquivo não puder ser lido.
    """
    try:
        with open(template_path, 'r', encoding='utf-8') as f:
            content = f.read()
    except FileNotFoundError:
        print(f"ERRO (analyzer): Template não encontrado em {template_path}")
        return None
    except Exception as e:
        print(f"ERRO (analyzer): Falha ao ler template {template_path}: {e}")
        return None

    # Regex para encontrar {{ variavel }}, {{ objeto.atributo }}, {{ func() }}, etc.
    # Captura o conteúdo entre as chaves duplas, removendo espaços e filtros (| safe, | tojson)
    regex = r'{{\s*([^}]+?)\s*(?:\|\s*\w+\s*)*}}'
    matches = re.findall(regex, content)

    variables = set() # Usar set para evitar duplicatas
    for match in matches:
        # Tenta limpar um pouco (remove filtros, chamadas de função, strings literais)
        cleaned_match = match.strip()
        # Remove filtros comuns
        cleaned_match = re.sub(r'\|\s*\w+$', '', cleaned_match).strip()
        # Pega a primeira parte antes de um ponto (para objeto.atributo -> objeto)
        # Ou antes de um parêntese (para func() -> func)
        # Ou antes de um colchete (para lista[item])
        base_variable = re.split(r'[\.\[\(]', cleaned_match)[0].strip()

        # Ignora se for um número ou string literal simples (ex: {{ 'texto' }} ou {{ 5 }})
        if base_variable and not base_variable.startswith(('"', "'")) and not base_variable.isdigit():
             variables.add(base_variable)

    print(f"LOG (analyzer): Variáveis encontradas em {os.path.basename(template_path)}: {list(variables)}")
    return sorted(list(variables)) # Retorna como lista ordenada

# Exemplo de uso (pode descomentar para testar)
# if __name__ == '__main__':
#     test_path = os.path.join('templates', 'report_template.html') # Ajuste o caminho se necessário
#     found_vars = analyze_template_variables(test_path)
#     if found_vars:
#         print("Variáveis encontradas:", found_vars)
#     else:
#         print("Nenhuma variável encontrada ou erro na leitura.") 