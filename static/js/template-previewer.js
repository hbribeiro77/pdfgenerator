// Script para exibir um preview visual da estrutura do template selecionado

(function() {
    // --- Seletores ---
    const templateSelector = document.getElementById('template-selector');
    const infoIcon = document.getElementById('template-info-icon');
    const modal = document.getElementById('template-preview-modal');
    const modalContent = document.getElementById('template-preview-content');
    const previewVisualDiv = document.getElementById('template-preview-visual');
    const closeModalBtn = document.getElementById('template-preview-close-btn');
    const templateInfoDisplay = document.getElementById('template-info-display'); // Div abaixo do select

    // Verifica elementos essenciais
    if (!templateSelector || !infoIcon || !modal || !previewVisualDiv || !closeModalBtn || !templateInfoDisplay) {
        console.warn("Template Previewer: Elementos essenciais não encontrados. Funcionalidade desabilitada.");
        if(infoIcon) infoIcon.style.display = 'none'; // Esconde o ícone se algo faltar
        return;
    }

    // --- Funções Auxiliares ---
    function showModal() {
        if (modal) modal.style.display = 'flex';
    }
    function hideModal() {
        if (modal) modal.style.display = 'none';
        previewVisualDiv.innerHTML = ''; // Limpa conteúdo ao fechar
    }

    // --- Geração do HTML de Preview Simplificado ---
    function generatePreviewHTML(variables) {
        if (!variables || variables.length === 0) {
            return '<p><i>Nenhuma variável principal encontrada para este template.</i></p>';
        }

        let html = '';

        // Verifica variáveis comuns de Capa
        if (variables.includes('cover_title')) {
            html += '<div class="preview-h1">Título Principal (Ex: Diretoria...)</div>';
            if (variables.includes('cover_subtitle')) html += '<p class="preview-field">Subtítulo (Ex: Report Sprint...)</p>';
            if (variables.includes('cover_author')) html += '<p class="preview-field">Autor (Ex: por Fulano...)</p>';
            if (variables.includes('cover_version')) html += '<p class="preview-field" style="margin-top: 20px; font-size: 0.8em;">Versão Rodapé</p>';
            if (variables.includes('cover_date')) html += '<p class="preview-field" style="font-size: 0.8em;">Data Rodapé</p>';
        }
        // Verifica variáveis comuns de Relatório
        else if (variables.includes('titulo_relatorio')) {
            // Título do Relatório
            html += `<div class="preview-h1">${variables.includes('titulo_relatorio') ? 'Título do Relatório (Ex: Relatório Sprint 42)' : ''}</div>`;

            // Verifica se variáveis internas dos loops/condicionais existem
            const hasColumnsFeature = variables.includes('coluna'); // Variável do loop {% for coluna ... %}
            const hasImagesFeature = variables.includes('image_info'); // Variável do loop {% for image_info ... %}
            const hasTextBlocksFeature = variables.includes('text_blocks_data'); // Variável do condicional {% if text_blocks_data ... %}

            let columnsHtml = '';
            if (hasImagesFeature || hasColumnsFeature) {
                columnsHtml += '<div class="preview-columns" style="display: flex; gap: 15px; margin-top: 15px;">'; // Container para todas as colunas

                // 1. Coluna de Imagens (se aplicável)
                if (hasImagesFeature) {
                    columnsHtml += `<div class="preview-column" style="flex: 1; border: 1px dashed #ccc; padding: 10px;">
                                        <h5 style="text-align:center; margin-bottom: 10px;">🖼️ Imagens/Gráficos 🖼️</h5>
                                        <p class="preview-field" style="text-align:center; font-size: 0.8em;">(Conteúdo dos H2 no MD que não são títulos de coluna. Ex: ## Gráfico de Burndown)</p>
                                     </div>`;
                }

                // 2. Colunas de Conteúdo (se aplicável)
                if (hasColumnsFeature) {
                    // Assume 4 colunas de conteúdo baseado na estrutura conhecida do template de sprint
                    const colHeaders = [
                        { title: "Entregáveis", source: "H3 'Entregáveis'" },
                        { title: "Projetos", source: "H3 'Projetos'" },
                        { title: "Manut. Concluída", source: "H3 'Manutenção Concluída'" },
                        { title: "Manut. Não Concluída", source: "H3 'Manutenção Não Concluída'" }
                    ];
                    for (let i = 0; i < colHeaders.length; i++) {
                        columnsHtml += `<div class="preview-column" style="flex: 1; padding: 10px;">
                                            <h5>Coluna ${i + 1} (${colHeaders[i].title})</h5>
                                            <p class="preview-field" style="font-size: 0.8em;">(Conteúdo das listas sob ${colHeaders[i].source} no MD)</p>
                                         </div>`;
                    }
                }
                columnsHtml += '</div>'; // Fecha preview-columns
            }

            html += columnsHtml;

            // 3. Blocos de Texto Adicionais (se aplicável)
            if (hasTextBlocksFeature) {
                 html += '<div style="margin-top:15px; padding: 10px; border: 1px dashed blue; color: blue; font-size: 0.9em;">📄 + Blocos de Texto Adicionais (Conteúdo de parágrafos/elementos fora das seções acima)</div>';
            }

        } else {
            // Caso genérico, apenas lista as variáveis
            html += '<p>Este template utiliza as seguintes variáveis principais:</p><ul>';
            variables.forEach(v => { html += `<li><code>${v}</code></li>`; });
            html += '</ul>';
        }

        return html;
    }

    // --- Lógica Principal: Buscar Info e Mostrar Modal ---
    async function showTemplatePreview() {
        const selectedTemplate = templateSelector.value;
        if (!selectedTemplate) {
            alert("Por favor, selecione um template primeiro.");
            return;
        }

        previewVisualDiv.innerHTML = '<p><i>Carregando informações...</i></p>';
        showModal();

        try {
            const response = await fetch(`/template_info/${selectedTemplate}`);
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || `Erro ${response.status}`);
            }
            const data = await response.json();
            const previewHtml = generatePreviewHTML(data.variables);
            previewVisualDiv.innerHTML = previewHtml;

        } catch (error) {
            console.error("Erro ao buscar informações do template:", error);
            previewVisualDiv.innerHTML = `<p style="color: red;">Erro ao carregar informações: ${error.message}</p>`;
        }
    }

    // --- Event Listeners ---
    infoIcon.addEventListener('click', showTemplatePreview);
    closeModalBtn.addEventListener('click', hideModal);

    // Fechar modal ao clicar fora
    modal.addEventListener('click', (event) => {
        if (event.target === modal) hideModal();
    });
    // Fechar modal com Escape
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && modal.style.display !== 'none') hideModal();
    });

    console.log("Template Previewer: Script carregado.");

})(); 