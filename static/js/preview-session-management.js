document.addEventListener('DOMContentLoaded', () => {
    console.log("LOG (SessionManager): Módulo de gerenciamento de sessão do servidor carregado.");
    // Promise compartilhada para outros módulos (ex.: export local) aguardarem o autoload.
    window.previewSessionLoadPromise = null;

    const reportFilenameHidden = document.getElementById('reportFilename');
    const savePreviewStateBtn = document.getElementById('savePreviewStateBtn');

    if (!reportFilenameHidden) {
        console.error("ERRO (SessionManager): Elemento essencial 'reportFilename' não foi encontrado.");
        return;
    }

    /**
     * Salva o estado atual do preview (ajustes, novas imagens) na sessão do servidor.
     * @param {boolean} showAlerts - Se true, exibe alertas de erro para o usuário.
     * @returns {Promise<boolean>} - True se salvou com sucesso, false caso contrário.
     */
    async function saveCurrentPreviewStateToServerInternal(showAlerts = true) {
        const previewState = getCurrentPreviewState();
        const currentReportHTMLFile = reportFilenameHidden ? reportFilenameHidden.value : null;

        if (!currentReportHTMLFile) {
            if (showAlerts) { alert("Erro: Não foi possível identificar o arquivo de relatório atual para salvar os ajustes no servidor."); }
            console.warn("WARN (saveCurrentPreviewStateToServerInternal): report_filename_html não encontrado.");
            return false;
        }

        const formData = new FormData();
        formData.append('report_filename_html', currentReportHTMLFile);
        formData.append('adjustments_data_json_string', JSON.stringify(previewState));

        if (window.globalNewImageCache) {
            let imagesSentCount = 0;
            for (const imageName in window.globalNewImageCache) {
                if (Object.prototype.hasOwnProperty.call(window.globalNewImageCache, imageName)) {
                    const fileObject = window.globalNewImageCache[imageName];
                    if (fileObject && typeof fileObject.name === 'string') {
                        formData.append('new_image_files', fileObject, imageName);
                        imagesSentCount++;
                    }
                }
            }
            console.log(`LOG (saveCurrentPreviewStateToServerInternal): ${imagesSentCount} imagem(ns) do cache adicionada(s) ao FormData.`);
        }

        try {
            const response = await fetch('/api/save_session_adjustments', { method: 'POST', body: formData });
            const data = await response.json();
            if (response.ok && data.success) {
                showToast(data.message || "Ajustes salvos com sucesso!");
                if (data.updated_adjustments_data) {
                    if (typeof window.setImageAdjustments === 'function') {
                        window.setImageAdjustments(data.updated_adjustments_data.imageAdjustments || {}, previewState.imageOrder || []);
                    }
                }
                return true;
            } else {
                console.error("ERRO (saveCurrentPreviewStateToServerInternal): Falha ao salvar ajustes na sessão.", data.error);
                if (showAlerts) { alert("ERRO ao salvar ajustes na sessão do servidor:\n" + (data.error || 'Erro desconhecido.')); }
                return false;
            }
        } catch (error) {
            console.error("ERRO (saveCurrentPreviewStateToServerInternal): Erro de rede/JSON ao salvar.", error);
            if (showAlerts) { alert("ERRO de comunicação ao salvar ajustes na sessão do servidor.\n" + error.message); }
            return false;
        }
    }

    /**
     * Carrega automaticamente os ajustes da sessão do servidor para o relatório atual.
     */
    async function autoLoadSessionAdjustmentsInternal() {
        console.log("LOG (SessionManager - autoLoad): Tentando carregar ajustes da sessão.");
        const currentReportHTMLFile = reportFilenameHidden ? reportFilenameHidden.value : null;
        if (!currentReportHTMLFile) {
            console.warn("WARN (SessionManager - AutoLoad): Nome do arquivo HTML do relatório não encontrado para autoload.");
            return;
        }
        try {
            const response = await fetch(`/api/load_session_adjustments?report_filename_html=${encodeURIComponent(currentReportHTMLFile)}`);
            const data = await response.json();
            if (response.ok && data.success) {
                applyPreviewState(data.adjustments_data);
                showToast("Ajustes da sessão anterior carregados.", 3000);
            } else if (data.not_found) {
                console.log("INFO (SessionManager - AutoLoad): Nenhum ajuste de sessão prévio encontrado no servidor.");
            } else {
                console.error("ERRO (SessionManager - AutoLoad): Falha ao carregar ajustes da sessão.", data.error);
            }
        } catch (error) {
            console.error("ERRO (SessionManager - AutoLoad): Erro de rede ou JSON parse ao carregar ajustes da sessão.", error);
        }
    }

    // Expor funções globalmente para que outros módulos possam chamá-las.
    window.sessionManager = {
        saveState: saveCurrentPreviewStateToServerInternal,
        loadState: autoLoadSessionAdjustmentsInternal
    };

    // Mantém uma versão "trackeada" para consumidores aguardarem conclusão de loadState.
    window.sessionManager.loadStateTracked = async () => {
        const p = autoLoadSessionAdjustmentsInternal();
        window.previewSessionLoadPromise = p;
        try {
            await p;
        } finally {
            window.previewSessionLoadPromise = null;
        }
    };

    // Adicionar listener apenas se o botão existir na UI.
    if (savePreviewStateBtn) {
        savePreviewStateBtn.addEventListener('click', async () => {
            console.log("LOG (SessionManager): Botão 'Salvar Ajustes' clicado.");
            await window.sessionManager.saveState(true); // Chama a função exposta
        });
    }
}); 