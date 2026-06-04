document.addEventListener('DOMContentLoaded', () => {
    console.log("LOG (ResetLogic): Módulo de reset de ajustes carregado.");

    const reportFilenameHidden = document.getElementById('reportFilename');
    const resetPreviewAdjustmentsBtn = document.getElementById('resetPreviewAdjustmentsBtn');

    if (!reportFilenameHidden) {
        console.error("ERRO (ResetLogic): Elemento essencial 'reportFilename' não foi encontrado.");
        return;
    }
    if (!resetPreviewAdjustmentsBtn) {
        // Botão opcional na UI atual.
        return;
    }

    /**
     * Reseta completamente os ajustes no frontend e solicita a limpeza da sessão no servidor.
     */
    async function resetAllAdjustments() {
        console.log("LOG (ResetLogic): Iniciando reset de todos os ajustes.");

        // Reseta blocos de texto
        if (typeof window.setTextBlockAdjustments === 'function' && typeof window.textBlockManager?.rebuildTextBlocksUIFromCurrentData === 'function') {
            window.setTextBlockAdjustments({});
            window.textBlockManager.rebuildTextBlocksUIFromCurrentData();
        }

        // Reseta imagens e o cache de novas imagens
        if (typeof window.setImageAdjustments === 'function' && typeof window.rebuildImagesUI === 'function') {
            window.setImageAdjustments({}, []);
            if (typeof window.globalNewImageCache === 'object' && window.globalNewImageCache !== null) {
                for (const key in window.globalNewImageCache) {
                    if (Object.prototype.hasOwnProperty.call(window.globalNewImageCache, key)) {
                        delete window.globalNewImageCache[key];
                    }
                }
            }
            window.rebuildImagesUI();
        }

        // Reseta estilos customizados
        if (typeof window.setCustomStyles === 'function' && typeof window.iframeUtils?.regenerateStyleTag === 'function') {
            window.setCustomStyles({});
            window.iframeUtils.regenerateStyleTag({});
        }

        showToast("Ajustes locais resetados. Limpando sessão do servidor...", 2500);

        // Solicita limpeza da sessão no servidor
        const currentReportHTMLFile = reportFilenameHidden ? reportFilenameHidden.value : null;
        let serverCleanupMessage = "Sessão do servidor não pôde ser identificada para limpeza.";
        if (currentReportHTMLFile) {
            const formData = new FormData();
            formData.append('report_filename_html', currentReportHTMLFile);
            try {
                const response = await fetch('/api/clear_session_adjustments', { method: 'POST', body: formData });
                const data = await response.json();
                serverCleanupMessage = (response.ok && data.success) ? (data.message || "Sessão do servidor limpa!") : ("Falha ao limpar sessão: " + (data.error || "Erro."));
            } catch (error) {
                serverCleanupMessage = "Erro de comunicação ao limpar sessão: " + error.message;
            }
        }
        showToast(serverCleanupMessage, 4000);

        // Recarrega o iframe para exibir o estado limpo
        const iframe = document.getElementById('previewFrame');
        if (iframe && iframe.contentWindow) {
            iframe.contentWindow.location.reload();
        }
    }

    // Adiciona o listener ao botão de reset
    resetPreviewAdjustmentsBtn.addEventListener('click', () => {
        console.log("LOG (ResetLogic): Botão 'Resetar Ajustes' clicado.");
        if (confirm("Tem certeza que deseja resetar TODOS os ajustes?\nIsso limpará os ajustes atuais e a sessão salva no servidor (se houver).\nEsta ação não pode ser desfeita.")) {
            resetAllAdjustments();
        }
    });
}); 