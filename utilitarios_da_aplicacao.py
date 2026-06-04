"""Módulo contendo funções utilitárias gerais para a aplicação."""

import os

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