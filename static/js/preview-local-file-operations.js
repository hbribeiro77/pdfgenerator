document.addEventListener('DOMContentLoaded', () => {
    console.log("LOG (LocalFileOps): Módulo de operações com arquivos locais carregado.");

    const reportFilenameHidden = document.getElementById('reportFilename');
    const loadPreviewStateBtn = document.getElementById('loadPreviewStateBtn');
    const loadPreviewStateInput = document.getElementById('loadPreviewStateInput');
    const exportPreviewStateBtn = document.getElementById('exportPreviewStateBtn');

    if (!reportFilenameHidden || !loadPreviewStateBtn || !loadPreviewStateInput || !exportPreviewStateBtn) {
        console.error("ERRO (LocalFileOps): Um ou mais elementos essenciais para operações de arquivo local não foram encontrados. A funcionalidade de Importar/Exportar pode não funcionar.");
        return;
    }
    
    const iframe = document.getElementById('previewFrame');

    function triggerDownload(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    function clearGlobalNewImageCache() {
        if (typeof window.globalNewImageCache !== 'object' || window.globalNewImageCache === null) return;
        for (const key of Object.keys(window.globalNewImageCache)) {
            delete window.globalNewImageCache[key];
        }
    }

    async function updateHtmlBaseAndReloadIframe() {
        const reportFilenameHTML = reportFilenameHidden ? reportFilenameHidden.value : null;
        if (!reportFilenameHTML) return;
        const updateResponse = await fetch(`/update_markdown/${encodeURIComponent(reportFilenameHTML.replace(/\.html$/i, '.md'))}?report_html_filename=${encodeURIComponent(reportFilenameHTML)}`, {
            method: 'POST'
        });
        const updateData = await updateResponse.json();
        if (!updateResponse.ok || !updateData.success) {
            throw new Error(updateData.error || `Erro ${updateResponse.status} ao atualizar o HTML base.`);
        }
        if (iframe && iframe.contentWindow) {
            iframe.contentWindow.location.reload();
        }
    }

    async function applyImportedState(loadedState) {
        applyPreviewState(loadedState);
        if (typeof window.sessionManager?.saveState === 'function') {
            await window.sessionManager.saveState(false);
        } else {
            console.warn("WARN (LocalFileOps): window.sessionManager.saveState não definida para salvar após importação.");
        }
        await updateHtmlBaseAndReloadIframe();
    }

    async function buildExportZip(previewState, reportFilenameBase) {
        if (typeof JSZip === 'undefined') {
            throw new Error("Biblioteca JSZip não está disponível para exportação.");
        }
        const zip = new JSZip();
        zip.file('project_export.json', JSON.stringify(previewState, null, 2));

        const imageAdjustments = previewState.imageAdjustments || {};
        const activeOrder = Array.isArray(previewState.imageOrder) ? previewState.imageOrder : [];
        const activeOrderSet = new Set(activeOrder);
        const imageKeys = new Set(Object.keys(imageAdjustments));
        if (window.globalNewImageCache && typeof window.globalNewImageCache === 'object') {
            for (const cacheKey of Object.keys(window.globalNewImageCache)) {
                // Só inclui cache que esteja ativo na ordem atual ou com ajustes presentes.
                if (activeOrderSet.has(cacheKey) || Object.prototype.hasOwnProperty.call(imageAdjustments, cacheKey)) {
                    imageKeys.add(cacheKey);
                }
                if (!imageAdjustments[cacheKey]) {
                    imageAdjustments[cacheKey] = {};
                }
            }
        }
        const addedKeys = new Set();

        // 1) Imagens locais em cache (novas coladas/arrastadas).
        if (window.globalNewImageCache && typeof window.globalNewImageCache === 'object') {
            for (const imageKey of imageKeys) {
                const fileObj = window.globalNewImageCache[imageKey];
                if (fileObj instanceof File || fileObj instanceof Blob) {
                    zip.file(`images/${imageKey}`, fileObj);
                    addedKeys.add(imageKey);
                }
            }
        }

        // 2) Imagens de sessão no servidor (caso não estejam no cache local).
        for (const imageKey of imageKeys) {
            if (addedKeys.has(imageKey)) continue;
            const adj = imageAdjustments[imageKey];
            if (!adj || !adj.is_session_image || !adj.server_path) continue;
            try {
                const resp = await fetch(`/serve_session_image/${encodeURIComponent(adj.server_path)}`);
                if (!resp.ok) {
                    console.warn(`WARN (LocalFileOps export zip): Não foi possível baixar imagem de sessão [${imageKey}] (${resp.status}).`);
                    continue;
                }
                const blob = await resp.blob();
                zip.file(`images/${imageKey}`, blob);
                addedKeys.add(imageKey);
            } catch (error) {
                console.warn(`WARN (LocalFileOps export zip): Falha ao buscar imagem de sessão [${imageKey}].`, error);
            }
        }

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        return { blob: zipBlob, filename: `${reportFilenameBase}.project_export.zip`, imageCount: addedKeys.size };
    }

    async function loadStateFromZip(file) {
        if (typeof JSZip === 'undefined') {
            throw new Error("Biblioteca JSZip não está disponível para importação.");
        }
        const zip = await JSZip.loadAsync(file);
        const jsonEntry = zip.file('project_export.json');
        if (!jsonEntry) {
            throw new Error("ZIP inválido: arquivo 'project_export.json' não encontrado.");
        }
        const loadedState = JSON.parse(await jsonEntry.async('string'));

        // Reidrata cache local de imagens para as chaves presentes no ZIP.
        clearGlobalNewImageCache();
        const imageFiles = zip.file(/^images\/.+/);
        for (const entry of imageFiles) {
            if (entry.dir) continue;
            const rel = entry.name.replace(/^images\//, '');
            if (!rel) continue;
            const blob = await entry.async('blob');
            const fileObj = new File([blob], rel, { type: blob.type || 'application/octet-stream' });
            window.globalNewImageCache[rel] = fileObj;

            if (!loadedState.imageAdjustments) loadedState.imageAdjustments = {};
            if (!loadedState.imageAdjustments[rel]) loadedState.imageAdjustments[rel] = {};
        }
        return loadedState;
    }

    // Lógica de Exportação para arquivo .zip local
    exportPreviewStateBtn.addEventListener('click', async () => {
        console.log("LOG (LocalFileOps): Botão 'Exportar Ajustes' clicado.");
        if (window.previewSessionLoadPromise) {
            try {
                await window.previewSessionLoadPromise;
            } catch (error) {
                console.warn("WARN (LocalFileOps): Falha ao aguardar previewSessionLoadPromise antes do export.", error);
            }
        }
        const previewState = getCurrentPreviewState();
        const currentReportHTMLFile = reportFilenameHidden ? reportFilenameHidden.value : null;
        const reportFilenameBase = currentReportHTMLFile ? currentReportHTMLFile.replace(/\.html$/, '') : 'preview_settings';
        try {
            const zipped = await buildExportZip(previewState, reportFilenameBase);
            triggerDownload(zipped.blob, zipped.filename);
            showToast(`Ajustes exportados em ZIP (${zipped.imageCount} imagem(ns)).`);
        } catch (error) {
            console.error("ERRO (LocalFileOps): Falha ao exportar ZIP.", error);
            // Fallback de compatibilidade: exporta JSON simples.
            const exportFilename = `${reportFilenameBase}.project_export.json`;
            const jsonString = JSON.stringify(previewState, null, 2);
            const blob = new Blob([jsonString], { type: 'application/json' });
            triggerDownload(blob, exportFilename);
            showToast(`Export ZIP falhou; JSON exportado como fallback (${exportFilename}).`, 5000);
        }
    });

    // Lógica de Carregamento de arquivo local (.json ou .zip)
    loadPreviewStateBtn.addEventListener('click', () => {
        console.log("LOG (LocalFileOps): Botão 'Carregar Ajustes' clicado.");
        loadPreviewStateInput.click();
    });

    loadPreviewStateInput.addEventListener('change', async (event) => {
        console.log("LOG (LocalFileOps): Arquivo selecionado para carregar.");
        const file = event.target.files[0];
        if (file) {
            const reader = new FileReader();
            if (file.name.toLowerCase().endsWith('.zip')) {
                try {
                    const loadedState = await loadStateFromZip(file);
                    await applyImportedState(loadedState);
                    showToast("Ajustes e imagens carregados do ZIP.");
                } catch (error) {
                    showToast('Erro ao carregar ou aplicar o arquivo ZIP.', 5000);
                    console.error('ERRO (LocalFileOps): Erro ao processar ZIP.', error);
                }
            } else {
                reader.onload = async (e) => {
                    try {
                        const loadedState = JSON.parse(e.target.result);
                        await applyImportedState(loadedState);
                        showToast("Ajustes carregados e aplicados do arquivo local.");
                    } catch (error) {
                        showToast('Erro ao carregar ou aplicar o arquivo JSON.', 5000);
                        console.error('ERRO (LocalFileOps): Erro ao processar o JSON do arquivo.', error);
                    }
                };
                reader.readAsText(file);
            }
            loadPreviewStateInput.value = '';
        }
    });
}); 