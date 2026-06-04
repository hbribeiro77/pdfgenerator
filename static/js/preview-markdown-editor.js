/**
 * Modal de edição Markdown (UI Transcribrothers) integrado ao fluxo de preview do pdfgenerator.
 */
(function () {
    const editMarkdownBtn = document.getElementById('edit-markdown-btn');
    const overlay = document.getElementById('markdown-editor-modal');
    const textarea = document.getElementById('markdown-textarea');
    const saveBtn = document.getElementById('markdown-save-btn');
    const cancelBtn = document.getElementById('markdown-cancel-btn');
    const closeBtn = document.getElementById('markdown-modal-close-btn');
    const originalMdFilenameInput = document.getElementById('originalMdFilename');
    const iframe = document.getElementById('previewFrame');
    const mappingInfoContainer = document.getElementById('markdown-mapping-info');
    const contextoEl = document.getElementById('markdown-editor-contexto');
    const previewScrollEl = document.getElementById('markdown-preview-scroll');
    const previewBadgeEl = document.getElementById('markdown-preview-badge-cursor');
    const toolbarEl = document.getElementById('markdown-format-toolbar');
    const espelharSwitch = document.getElementById('markdown-espelhar-preview-switch');
    const espelharAgoraBtn = document.getElementById('markdown-espelhar-agora-btn');
    const mobileBar = document.getElementById('markdown-mobile-bar');
    const mobileToggleBtn = document.getElementById('markdown-mobile-toggle-btn');
    const modalCorpo = document.getElementById('markdown-modal-corpo');
    const confirmDiscardOverlay = document.getElementById('markdown-discard-confirm-overlay');
    const envoltorioEditorMarkdown = textarea.closest('.tb-modal-md-edit-editor-envoltorio-scroll');
    const previewEnvoltorioScrollEl =
        previewScrollEl.closest('.tb-modal-md-edit-preview-envoltorio-scroll') ?? previewScrollEl;

    if (
        !editMarkdownBtn ||
        !overlay ||
        !textarea ||
        !saveBtn ||
        !cancelBtn ||
        !originalMdFilenameInput ||
        !iframe ||
        !previewScrollEl
    ) {
        console.error('Erro (Markdown Editor): elementos essenciais não encontrados.');
        return;
    }

    const CHAVE_ESPELHAMENTO = 'pdfgenerator.modal-md-edit.espelhamento-editor-para-preview';
    const LARGURA_MOBILE_PX = 980;
    const DEBOUNCE_ESPELHAR_MS = 280;

    let currentMarkdownFilename = null;
    let isSaving = false;
    let isModalVisible = false;
    let initialContentForEditor = '';
    let lastKnownMarkdownContent = '';
    let markdownSalvoAoAbrir = '';
    let imageDataMappings = [];
    let painelMobile = 'editor';
    let debounceEspelharTimer = null;

    function lerEspelhamentoHabilitado() {
        try {
            return localStorage.getItem(CHAVE_ESPELHAMENTO) !== 'false';
        } catch {
            return true;
        }
    }

    function persistirEspelhamento(habilitado) {
        try {
            localStorage.setItem(CHAVE_ESPELHAMENTO, habilitado ? 'true' : 'false');
        } catch {
            /* ignore */
        }
    }

    let espelhamentoHabilitado = lerEspelhamentoHabilitado();
    if (espelharSwitch) espelharSwitch.checked = espelhamentoHabilitado;

    if (confirmDiscardOverlay) {
        confirmDiscardOverlay.hidden = true;
        confirmDiscardOverlay.style.display = 'none';
    }

    const historico = PdfGeneratorHistoricoMarkdown.criarHistoricoUndoRedoMarkdown(
        () => textarea.value,
        (valor) => {
            textarea.value = valor;
            atualizarPreviewAoVivo();
            atualizarContextoUI();
            agendarEspelharDebounced();
        },
    );

    const espelhamentoEditorParaPreview =
        window.PdfGeneratorEspelhamentoEditorParaPreviewMarkdown?.criarControladorEspelhamentoEditorParaPreview?.() ??
        null;
    let removerListenerScrollPreview = null;

    function restoreEmbeddedImages(content) {
        if (!content || !Array.isArray(imageDataMappings) || imageDataMappings.length === 0) {
            return content || '';
        }
        let restored = content;
        for (const mapping of imageDataMappings) {
            if (!mapping?.placeholder || !mapping.originalTag) continue;
            restored = restored.split(mapping.placeholder).join(mapping.originalTag);
        }
        return restored;
    }

    function substituirImagensEmbutidasPorPlaceholders(content) {
        imageDataMappings = [];
        const imageRegex = /!\[(.*?)\]\((data:image\/[^;]+;base64,[a-zA-Z0-9+/=]+)\)/g;
        return (content || '').replace(imageRegex, (match, altText) => {
            const placeholderIndex = imageDataMappings.length + 1;
            const placeholder = `[IMAGEM EMBUTIDA ${placeholderIndex}${altText ? `: ${altText}` : ''}]`;
            imageDataMappings.push({ placeholder, originalTag: match });
            return placeholder;
        });
    }

    function displayMappingInfo() {
        if (!mappingInfoContainer) return;
        if (typeof markdownMapping !== 'undefined' && markdownMapping && Object.keys(markdownMapping).length > 0) {
            const displayToMarkdownMap = {};
            for (const markdownTitle in markdownMapping) {
                displayToMarkdownMap[markdownMapping[markdownTitle]] = markdownTitle;
            }
            const sortedDisplayTitles = Object.keys(displayToMarkdownMap).sort();
            let htmlContent =
                '<summary>Mapeamento de títulos (Markdown → coluna do relatório)</summary><ul>';
            sortedDisplayTitles.forEach((displayTitle) => {
                const markdownTitle = displayToMarkdownMap[displayTitle];
                htmlContent += `<li>Use <code>${markdownTitle}</code> para a coluna <strong>${displayTitle}</strong></li>`;
            });
            htmlContent += '</ul>';
            mappingInfoContainer.innerHTML = htmlContent;
        } else {
            mappingInfoContainer.innerHTML =
                '<summary>Mapeamento de colunas</summary><em>Informações de mapeamento não disponíveis.</em>';
        }
    }

    function configurarMarked() {
        if (typeof marked === 'undefined') return;
        marked.setOptions({ gfm: true, breaks: true });
    }

    function renderizarPreviewHtml(conteudoEditor) {
        if (typeof marked === 'undefined') {
            return '<p><em>Pré-visualização indisponível (marked.js não carregado).</em></p>';
        }
        const comPlaceholdersDestacados = (conteudoEditor || '').replace(
            /\[IMAGEM EMBUTIDA[^\]]*\]/g,
            (m) => `<span class="pdf-md-edit-placeholder-imagem">${m}</span>`,
        );
        return marked.parse(comPlaceholdersDestacados);
    }

    function atualizarPreviewAoVivo() {
        const html = renderizarPreviewHtml(textarea.value);
        previewScrollEl.innerHTML = html;
        PdfGeneratorContextoMarkdown.atribuirIdsSecoesNoPreviewHtml(previewScrollEl, textarea.value);
    }

    function atualizarContextoUI() {
        const ctx = PdfGeneratorContextoMarkdown.obterContextoPosicaoEditor(
            textarea.value,
            textarea.selectionStart ?? 0,
        );
        if (contextoEl) {
            contextoEl.innerHTML = `
                <span class="tb-modal-md-edit-contexto-linha">Linha ${ctx.numeroLinhaCursor}</span>
                <span class="tb-modal-md-edit-contexto-separador" aria-hidden="true">·</span>
                <span class="tb-modal-md-edit-contexto-bloco">${ctx.rotuloTipoBloco}</span>
                <span class="tb-modal-md-edit-contexto-separador" aria-hidden="true">·</span>
                <span class="tb-modal-md-edit-contexto-secao">${ctx.rotuloSecao}</span>`;
        }
        if (previewBadgeEl) {
            previewBadgeEl.textContent = `Bloco · linha ${ctx.numeroLinhaBlocoAtivo}`;
        }
        return ctx;
    }

    function obterContextoEditorAtual() {
        return PdfGeneratorContextoMarkdown.obterContextoPosicaoEditor(
            textarea.value,
            textarea.selectionStart ?? 0,
        );
    }

    function espelharPreviewComCursor(forcar) {
        if (!espelhamentoEditorParaPreview) return;
        if (!forcar && !espelhamentoHabilitado) return;
        espelhamentoEditorParaPreview.sincronizarPreviewComCursorEditor({
            textarea,
            containerPreview: previewScrollEl,
            envoltorioPreview: previewEnvoltorioScrollEl,
            markdown: textarea.value,
            contexto: obterContextoEditorAtual(),
            espelhamentoHabilitado,
            forcar,
        });
    }

    function espelharPreviewUmaVezComCursorEditor() {
        if (!espelhamentoEditorParaPreview) return;
        espelhamentoEditorParaPreview.alinharPreviewComCursorEditor({
            textarea,
            containerPreview: previewScrollEl,
            envoltorioPreview: previewEnvoltorioScrollEl,
            markdown: textarea.value,
            obterContexto: obterContextoEditorAtual,
            espelhamentoHabilitado,
            forcarMesmoSeUsuarioRolouPreview: true,
        });
    }

    function agendarEspelharDebounced() {
        if (!espelhamentoHabilitado || !espelhamentoEditorParaPreview) return;
        window.clearTimeout(debounceEspelharTimer);
        debounceEspelharTimer = window.setTimeout(() => {
            espelhamentoEditorParaPreview.alinharPreviewComCursorEditor({
                textarea,
                containerPreview: previewScrollEl,
                envoltorioPreview: previewEnvoltorioScrollEl,
                markdown: textarea.value,
                obterContexto: obterContextoEditorAtual,
                espelhamentoHabilitado: true,
                forcarMesmoSeUsuarioRolouPreview: false,
            });
        }, DEBOUNCE_ESPELHAR_MS);
    }

    function atualizarLayoutMobile() {
        const estreito = window.innerWidth <= LARGURA_MOBILE_PX;
        if (mobileBar) mobileBar.hidden = !estreito;
        if (!modalCorpo) return;
        modalCorpo.classList.remove(
            'tb-modal-md-edit-corpo--mobile-editor',
            'tb-modal-md-edit-corpo--mobile-preview',
        );
        if (!estreito) return;
        if (painelMobile === 'preview') {
            modalCorpo.classList.add('tb-modal-md-edit-corpo--mobile-preview');
            if (mobileToggleBtn) mobileToggleBtn.textContent = 'Voltar ao editor';
        } else {
            modalCorpo.classList.add('tb-modal-md-edit-corpo--mobile-editor');
            if (mobileToggleBtn) mobileToggleBtn.textContent = 'Ver preview';
        }
    }

    function setEditorContentFromRaw(rawContent) {
        lastKnownMarkdownContent = rawContent || '';
        const processed = substituirImagensEmbutidasPorPlaceholders(lastKnownMarkdownContent);
        historico.alterarValorComHistorico(processed, { registrarUndo: false });
        atualizarPreviewAoVivo();
        atualizarContextoUI();
    }

    /**
     * Fonte canónica do Markdown editável (mesma ordem que o backend usa em update_markdown):
     * 1) markdownContent na sessão persistida (project_session.json)
     * 2) cache em memória desta página
     * 3) ficheiro .md em uploads/
     */
    async function obterMarkdownCanonicamenteParaEditor() {
        const reportFilenameHTML = document.getElementById('reportFilename')?.value;

        if (reportFilenameHTML) {
            try {
                const response = await fetch(
                    `/api/load_session_adjustments?report_filename_html=${encodeURIComponent(reportFilenameHTML)}`,
                );
                const data = await response.json();
                if (
                    response.ok &&
                    data.success &&
                    data.adjustments_data &&
                    typeof data.adjustments_data.markdownContent === 'string'
                ) {
                    return data.adjustments_data.markdownContent;
                }
            } catch (error) {
                console.warn('WARN (MDe): Falha ao ler markdownContent da sessão:', error);
            }
        }

        if (lastKnownMarkdownContent) {
            return lastKnownMarkdownContent;
        }

        if (currentMarkdownFilename) {
            const response = await fetch(
                `/get_markdown/${encodeURIComponent(currentMarkdownFilename)}`,
            );
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return await response.text();
        }

        return '';
    }

    async function carregarMarkdownCanonicamenteNoEditor() {
        if (!currentMarkdownFilename) return;
        textarea.placeholder = `Carregando ${currentMarkdownFilename}...`;
        try {
            const markdownContent = await obterMarkdownCanonicamenteParaEditor();
            setEditorContentFromRaw(markdownContent);
            markdownSalvoAoAbrir = lastKnownMarkdownContent;
        } catch (error) {
            console.error('Erro ao carregar Markdown para o editor:', error);
            historico.alterarValorComHistorico('/* Erro ao carregar o arquivo. */', {
                registrarUndo: false,
            });
            atualizarPreviewAoVivo();
        }
    }

    async function showModal() {
        if (typeof window.deselectImage === 'function') window.deselectImage();
        if (typeof window.textBlockManager?.deselectActiveTextBlock === 'function') {
            window.textBlockManager.deselectActiveTextBlock();
        }

        displayMappingInfo();
        configurarMarked();
        atualizarLayoutMobile();

        overlay.style.display = 'flex';
        overlay.setAttribute('aria-hidden', 'false');
        document.body.setAttribute('data-pdf-md-edit-aberto', '');
        isModalVisible = true;

        await carregarMarkdownCanonicamenteNoEditor();
        initialContentForEditor = '';

        if (espelhamentoEditorParaPreview) {
            espelhamentoEditorParaPreview.resetarUsuarioRolouPreviewManualmente();
            if (removerListenerScrollPreview) removerListenerScrollPreview();
            removerListenerScrollPreview =
                espelhamentoEditorParaPreview.registrarListenerScrollPreview(previewScrollEl);
        }

        window.requestAnimationFrame(() => {
            textarea.focus();
            espelharPreviewComCursor(true);
        });
    }

    async function showModalFromButton() {
        currentMarkdownFilename = originalMdFilenameInput.value;
        if (!currentMarkdownFilename) {
            alert('Erro: não foi possível encontrar o nome do arquivo Markdown original.');
            return;
        }
        await showModal();
    }

    function ocultarMarcadorCaretNoEditor() {
        if (envoltorioEditorMarkdown && window.PdfGeneratorEspelhoCursorMarkdown) {
            window.PdfGeneratorEspelhoCursorMarkdown.ocultarMarcadorCaretColadoNoEspelho(
                envoltorioEditorMarkdown,
                textarea,
            );
        }
    }

    function hideModal() {
        if (markdownSalvoAoAbrir) {
            lastKnownMarkdownContent = markdownSalvoAoAbrir;
        }
        if (window.PdfGeneratorEspelhoCursorMarkdown?.desativarRolagemExtraInferiorPersistenteEditorMarkdown) {
            window.PdfGeneratorEspelhoCursorMarkdown.desativarRolagemExtraInferiorPersistenteEditorMarkdown(
                textarea,
            );
        }
        ocultarMarcadorCaretNoEditor();
        if (removerListenerScrollPreview) {
            removerListenerScrollPreview();
            removerListenerScrollPreview = null;
        }
        if (espelhamentoEditorParaPreview) {
            espelhamentoEditorParaPreview.limparDestaqueBlocoAtivoPreview(previewScrollEl);
        }
        overlay.style.display = 'none';
        overlay.setAttribute('aria-hidden', 'true');
        document.body.removeAttribute('data-pdf-md-edit-aberto');
        textarea.value = '';
        currentMarkdownFilename = null;
        isSaving = false;
        imageDataMappings = [];
        isModalVisible = false;
        ocultarOverlayDescartarAlteracoes();
        if (iframe.contentWindow) iframe.contentWindow.focus();
        if (typeof window.deselectActiveElement === 'function') window.deselectActiveElement();
    }

    function temAlteracoesNaoSalvas() {
        return restoreEmbeddedImages(textarea.value) !== markdownSalvoAoAbrir;
    }

    function mostrarOverlayDescartarAlteracoes() {
        if (!confirmDiscardOverlay) return;
        confirmDiscardOverlay.hidden = false;
        confirmDiscardOverlay.style.display = 'flex';
    }

    function ocultarOverlayDescartarAlteracoes() {
        if (!confirmDiscardOverlay) return;
        confirmDiscardOverlay.hidden = true;
        confirmDiscardOverlay.style.display = 'none';
    }

    function solicitarFechar() {
        if (isSaving || !isModalVisible) return;
        if (temAlteracoesNaoSalvas()) {
            mostrarOverlayDescartarAlteracoes();
            return;
        }
        hideModal();
    }


    async function saveMarkdownAndUpdate() {
        if (isSaving || !currentMarkdownFilename) return;

        isSaving = true;
        saveBtn.textContent = 'Salvando e atualizando…';
        saveBtn.disabled = true;
        cancelBtn.disabled = true;
        if (closeBtn) closeBtn.disabled = true;

        try {
            const reportFilenameHTML = document.getElementById('reportFilename')?.value;
            if (!reportFilenameHTML) {
                throw new Error('Nome do arquivo HTML do relatório não encontrado.');
            }

            lastKnownMarkdownContent = restoreEmbeddedImages(textarea.value);

            await window.sessionManager.saveState(false);

            const updateResponse = await fetch(
                `/update_markdown/${encodeURIComponent(currentMarkdownFilename)}?report_html_filename=${encodeURIComponent(reportFilenameHTML)}`,
                { method: 'POST' },
            );
            const updateData = await updateResponse.json();
            if (!updateResponse.ok || !updateData.success) {
                throw new Error(updateData.error || `Erro ${updateResponse.status} ao atualizar HTML base.`);
            }

            markdownSalvoAoAbrir = lastKnownMarkdownContent;
            initialContentForEditor = '';
            hideModal();
            if (iframe.contentWindow) iframe.contentWindow.location.reload();
        } catch (error) {
            console.error('Erro ao salvar Markdown:', error);
            alert(`Falha ao atualizar o preview: ${error.message}`);
        } finally {
            isSaving = false;
            saveBtn.textContent = 'Salvar alterações e atualizar preview';
            saveBtn.disabled = false;
            cancelBtn.disabled = false;
            if (closeBtn) closeBtn.disabled = false;
        }
    }

    function montarBarraFormatacao() {
        if (!toolbarEl || !PdfGeneratorFormatacaoMarkdown) return;
        toolbarEl.innerHTML = '';
        PdfGeneratorFormatacaoMarkdown.BOTOES_FORMATACAO.forEach((botao) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = ['tb-modal-md-edit-barra-formatacao-btn', botao.extra || '']
                .filter(Boolean)
                .join(' ');
            btn.title = botao.titulo;
            btn.setAttribute('aria-label', botao.rotulo);
            btn.innerHTML = botao.html;
            btn.addEventListener('mousedown', (e) => e.preventDefault());
            btn.addEventListener('click', () => {
                const resultado = PdfGeneratorFormatacaoMarkdown.aplicarFormatacaoMarkdownNaSelecaoTextareaEdicao(
                    textarea.value,
                    textarea.selectionStart,
                    textarea.selectionEnd,
                    botao.acao,
                );
                historico.alterarValorComHistorico(resultado.novoValor);
                textarea.setSelectionRange(resultado.selectionStart, resultado.selectionEnd);
                atualizarPreviewAoVivo();
                atualizarContextoUI();
                agendarEspelharDebounced();
                textarea.focus();
            });
            toolbarEl.appendChild(btn);
        });
    }

    montarBarraFormatacao();

    let markdownValorAntesInput = '';
    function capturarValorAntesEdicaoTextarea() {
        markdownValorAntesInput = textarea.value;
    }
    textarea.addEventListener('focus', capturarValorAntesEdicaoTextarea);
    ['keydown', 'paste', 'cut'].forEach((nomeEvento) => {
        textarea.addEventListener(nomeEvento, capturarValorAntesEdicaoTextarea);
    });

    editMarkdownBtn.addEventListener('click', () => {
        void showModalFromButton();
    });
    saveBtn.addEventListener('click', saveMarkdownAndUpdate);
    cancelBtn.addEventListener('click', solicitarFechar);
    if (closeBtn) closeBtn.addEventListener('click', solicitarFechar);

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && isModalVisible) solicitarFechar();
    });

    textarea.addEventListener('input', () => {
        ocultarMarcadorCaretNoEditor();
        const novo = textarea.value;
        lastKnownMarkdownContent = restoreEmbeddedImages(novo);
        if (markdownValorAntesInput !== novo) {
            historico.alterarValorComHistorico(novo, { valorAnterior: markdownValorAntesInput });
        }
        markdownValorAntesInput = novo;
        atualizarPreviewAoVivo();
        atualizarContextoUI();
        agendarEspelharDebounced();
    });

    textarea.addEventListener('click', () => {
        ocultarMarcadorCaretNoEditor();
        atualizarContextoUI();
        agendarEspelharDebounced();
    });

    textarea.addEventListener('keyup', () => {
        atualizarContextoUI();
        agendarEspelharDebounced();
    });

    textarea.addEventListener('select', () => {
        atualizarContextoUI();
        agendarEspelharDebounced();
    });

    textarea.addEventListener('keydown', (event) => {
        if (historico.tratarAtalhoTeclado(event)) {
            atualizarPreviewAoVivo();
            atualizarContextoUI();
            agendarEspelharDebounced();
            return;
        }
        if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'p') {
            event.preventDefault();
            espelharPreviewUmaVezComCursorEditor();
        }
    });

    if (espelharSwitch) {
        espelharSwitch.addEventListener('change', () => {
            espelhamentoHabilitado = espelharSwitch.checked;
            persistirEspelhamento(espelhamentoHabilitado);
            if (!espelhamentoHabilitado) {
                window.clearTimeout(debounceEspelharTimer);
                debounceEspelharTimer = null;
                espelhamentoEditorParaPreview?.limparDestaqueBlocoAtivoPreview(previewScrollEl);
                return;
            }
            espelharPreviewComCursor(true);
        });
    }

    if (espelharAgoraBtn) {
        espelharAgoraBtn.addEventListener('click', () => espelharPreviewUmaVezComCursorEditor());
    }

    if (mobileToggleBtn) {
        mobileToggleBtn.addEventListener('click', () => {
            painelMobile = painelMobile === 'editor' ? 'preview' : 'editor';
            atualizarLayoutMobile();
            if (painelMobile === 'preview') {
                window.requestAnimationFrame(() => espelharPreviewComCursor(true));
            }
        });
    }

    window.addEventListener('resize', atualizarLayoutMobile);

    previewScrollEl.addEventListener('click', (event) => {
        if (!isModalVisible || !envoltorioEditorMarkdown || !window.PdfGeneratorEspelhoCursorMarkdown) {
            return;
        }

        if (espelhamentoEditorParaPreview) {
            espelhamentoEditorParaPreview.marcarUsuarioRolouPreviewManualmente();
            espelhamentoEditorParaPreview.limparDestaqueBlocoAtivoPreview(previewScrollEl);
        }

        const secoes = PdfGeneratorContextoMarkdown.listarSecoesHeadingParaNavegacao(textarea.value);
        const sincronizou = window.PdfGeneratorEspelhoCursorMarkdown.sincronizarEditorComCliquePreview(
            event,
            textarea,
            envoltorioEditorMarkdown,
            textarea.value,
            secoes,
            previewScrollEl,
        );

        if (sincronizou) {
            atualizarContextoUI();
        }
    });

    const discardConfirmBtn = document.getElementById('markdown-discard-confirm-btn');
    const discardCancelBtn = document.getElementById('markdown-discard-cancel-btn');
    if (discardConfirmBtn) discardConfirmBtn.addEventListener('click', hideModal);
    if (discardCancelBtn) {
        discardCancelBtn.addEventListener('click', ocultarOverlayDescartarAlteracoes);
    }

    window.getMarkdownContent = function () {
        if (isModalVisible && textarea) {
            return restoreEmbeddedImages(textarea.value);
        }
        if (initialContentForEditor) return initialContentForEditor;
        if (lastKnownMarkdownContent) return lastKnownMarkdownContent;
        return '';
    };

    window.setMarkdownContent = function (content) {
        const normalizado = content || '';
        lastKnownMarkdownContent = normalizado;
        initialContentForEditor = '';
        if (isModalVisible) {
            setEditorContentFromRaw(normalizado);
            markdownSalvoAoAbrir = lastKnownMarkdownContent;
        }
    };

    async function preloadMarkdownContentForState() {
        const initialFilename = originalMdFilenameInput?.value;
        if (!initialFilename) return;
        currentMarkdownFilename = initialFilename;
        try {
            const markdownContent = await obterMarkdownCanonicamenteParaEditor();
            lastKnownMarkdownContent = markdownContent || '';
        } catch (error) {
            console.warn('WARN (MDe preload):', error);
        } finally {
            currentMarkdownFilename = null;
        }
    }

    void preloadMarkdownContentForState();
    console.log('LOG (Markdown Editor): modal estilo Transcribrothers inicializado.');
})();
