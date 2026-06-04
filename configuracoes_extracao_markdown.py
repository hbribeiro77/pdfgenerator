"""Módulo contendo as configurações para extração de dados do Markdown."""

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


def gerar_conteudo_markdown_minimo_pipeline():
    """
    Conteúdo mínimo usado quando o utilizador gera o relatório sem ficheiro .md.
    Cada secção tem de ter pelo menos uma linha de corpo, senão o extrator não
    preenche a coluna e o pipeline falha com «nenhuma secção encontrada».
    """
    return (
        "### Entregáveis da Sprint\n"
        "*(Pode editar o conteúdo no preview ou voltar à página inicial e anexar um ficheiro .md.)*\n"
        "\n"
        "### Projetos da Sprint\n"
        "*(Vazio — preencha no preview ou anexe um .md.)*\n"
        "\n"
        "### Tarefas Concluídas\n"
        "*(Vazio — preencha no preview ou anexe um .md.)*\n"
        "\n"
        "### Tarefas em Andamento\n"
        "*(Vazio — preencha no preview ou anexe um .md.)*\n"
    )