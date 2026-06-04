// Funções Utilitárias para gerenciar o estado do preview

/**
 * Mapeia seletores CSS (dropdown "Fonte" em preview.html) → chaves legíveis no JSON.
 * @type {{ key: string, selector: string }[]}
 */
const FONT_SIZE_ROLE_MAP = [
    { key: "tituloPrincipal", selector: "h1" },
    { key: "cabecalhoCol1", selector: ".coluna:nth-of-type(1) h2" },
    { key: "textoCol1", selector: ".coluna:nth-of-type(1) .conteudo" },
    { key: "cabecalhoCol2", selector: ".coluna:nth-of-type(2) h2" },
    { key: "textoCol2", selector: ".coluna:nth-of-type(2) .conteudo" },
    { key: "cabecalhoCol3", selector: ".coluna:nth-of-type(3) h2" },
    { key: "textoCol3", selector: ".coluna:nth-of-type(3) .conteudo" },
    { key: "cabecalhoCol4", selector: ".coluna:nth-of-type(4) h2" },
    { key: "textoCol4", selector: ".coluna:nth-of-type(4) .conteudo" },
];

/**
 * Extrai tamanhos (px como número) para o objeto `fontSizes` a partir de `customStyles`.
 * @param {Record<string, string>|undefined} customStyles
 * @returns {Record<string, number>}
 */
const extractFontSizesFromCustomStyles = (customStyles) => {
    const out = {};
    if (!customStyles || typeof customStyles !== "object") {
        return out;
    }
    for (const { key, selector } of FONT_SIZE_ROLE_MAP) {
        const raw = customStyles[selector];
        if (raw == null) continue;
        const m = String(raw).trim().match(/^(\d+(?:\.\d+)?)\s*px$/i);
        if (m) {
            const n = parseFloat(m[1]);
            if (!Number.isNaN(n)) {
                out[key] = n;
            }
        }
    }
    return out;
};

/**
 * Completa `fontSizes` usando computed style do iframe quando não houver em customStyles.
 * Isso evita export incompleto quando o utilizador não ajustou manualmente todas as fontes.
 * @param {Record<string, number>} current
 * @param {Document|null|undefined} iframeDoc
 * @returns {Record<string, number>}
 */
const fillMissingFontSizesFromIframe = (current, iframeDoc) => {
    const out = { ...(current || {}) };
    if (!iframeDoc) return out;
    for (const { key, selector } of FONT_SIZE_ROLE_MAP) {
        if (out[key] != null) continue;
        try {
            const el = iframeDoc.querySelector(selector);
            if (!el) continue;
            const raw = window.getComputedStyle(el).fontSize;
            const n = parseFloat(raw);
            if (!Number.isNaN(n) && n > 0) {
                out[key] = Math.round(n);
            }
        } catch (error) {
            console.warn(`WARN (fillMissingFontSizesFromIframe): Falha ao ler selector '${selector}'.`, error);
        }
    }
    return out;
};

/**
 * Aplica `fontSizes` (números) sobre `customStyles` (preservando outras chaves, ex. futuras).
 * @param {Record<string, string>|undefined} baseStyles
 * @param {Record<string, number|string|undefined>|undefined} fontSizes
 * @returns {Record<string, string>}
 */
const mergeFontSizesIntoCustomStyles = (baseStyles, fontSizes) => {
    const out = { ...(baseStyles || {}) };
    if (!fontSizes || typeof fontSizes !== "object") {
        return out;
    }
    for (const { key, selector } of FONT_SIZE_ROLE_MAP) {
        const v = fontSizes[key];
        if (v == null || v === "") {
            continue;
        }
        const n = Number(v);
        if (!Number.isNaN(n) && n > 0) {
            out[selector] = `${n}px`;
        }
    }
    return out;
};

let toastTimeout = null;
/**
 * Exibe uma notificação toast na tela.
 * @param {string} message A mensagem a ser exibida.
 * @param {number} [duration=3000] A duração em milissegundos.
 */
const showToast = (message, duration = 3000) => {
    const toastElement = document.getElementById('toast-notification');
    if (!toastElement) return;
    toastElement.textContent = message;
    toastElement.classList.add('toast-visible');
    if (toastTimeout) {
        clearTimeout(toastTimeout);
    }
    toastTimeout = setTimeout(() => {
        toastElement.classList.remove('toast-visible');
    }, duration);
};

/**
 * Coleta o estado atual de todos os ajustes do preview.
 * @returns {object} Um objeto contendo todos os ajustes.
 */
const getCurrentPreviewState = () => {
    const iframe = document.getElementById('previewFrame');
    const iframeDoc = iframe?.contentWindow?.document;
    const imageOrder = [];
    if (iframeDoc) {
        const graphArea = iframeDoc.querySelector('.graph-area');
        if (graphArea) {
            graphArea.querySelectorAll('img').forEach(imgElement => {
                const imageKey = imgElement.dataset.fileRefName;
                if (imageKey) {
                    imageOrder.push(imageKey);
                } else {
                    console.warn("WARN (getCurrentPreviewState): Imagem encontrada no graph-area sem data-file-ref-name:", imgElement.outerHTML.substring(0, 100) + "...");
                }
            });
        }
    }

    // Pega o conteúdo do editor de markdown, se ele existir
    const markdownContent = window.getMarkdownContent ? window.getMarkdownContent() : '';

    let documentTitle = '';
    if (iframeDoc) {
        const h1 = iframeDoc.querySelector('h1');
        if (h1) {
            documentTitle = (h1.textContent || '').trim();
        }
    }

    const customStyles = (typeof window.getCustomStyles === "function" ? window.getCustomStyles() : window.customStyles) || {};
    const extractedFontSizes = extractFontSizesFromCustomStyles(customStyles);
    const fontSizes = fillMissingFontSizesFromIframe(extractedFontSizes, iframeDoc);

    const state = {
        textBlockAdjustments: (typeof window.getTextBlockAdjustments === "function" ? window.getTextBlockAdjustments() : window.textBlockAdjustments) || {},
        imageAdjustments: (typeof window.getImageAdjustments === "function" ? window.getImageAdjustments() : window.imageAdjustments) || {},
        customStyles: customStyles,
        fontSizes: fontSizes,
        imageOrder: imageOrder,
        markdownContent: markdownContent, // conteúdo do MD
        documentTitle: documentTitle,
    };
    const stateToSave = JSON.parse(JSON.stringify(state));
    console.log("LOG (PreviewHTML - getCurrentPreviewState): Estado a ser salvo:", stateToSave);
    return stateToSave;
};

/**
 * Aplica um estado de ajustes salvo ao preview.
 * @param {object} state O objeto de estado a ser aplicado.
 */
const applyPreviewState = (state) => {
    console.log("LOG (applyPreviewState): FUNÇÃO INICIADA.");
    if (!state) {
        console.error("ERROR (applyPreviewState): chamado com estado NULO ou INDEFINIDO.");
        return;
    }
    console.log("LOG (applyPreviewState): Estado recebido:", JSON.parse(JSON.stringify(state)));

    // Aplica o conteúdo do markdown ao editor, se existir
    if (state.markdownContent && typeof window.setMarkdownContent === 'function') {
        window.setMarkdownContent(state.markdownContent);
    }

    const iframeForTitle = document.getElementById('previewFrame');
    const iframeDocForTitle = iframeForTitle?.contentWindow?.document;
    if (iframeDocForTitle && state.documentTitle != null && String(state.documentTitle).trim() !== '') {
        const h1restore = iframeDocForTitle.querySelector('h1');
        if (h1restore) {
            const t = String(state.documentTitle).trim();
            h1restore.textContent = t;
            const titleTag = iframeDocForTitle.querySelector('title');
            if (titleTag) titleTag.textContent = t;
        }
    }

    if (typeof window.setTextBlockAdjustments === 'function') {
        window.setTextBlockAdjustments(state.textBlockAdjustments || {});
    } else { console.warn('WARN (applyPreviewState): window.setTextBlockAdjustments is not defined.'); }

    if (typeof window.setImageAdjustments === 'function') {
        window.setImageAdjustments(state.imageAdjustments || {}, state.imageOrder || []);
    } else { console.warn('WARN (applyPreviewState): window.setImageAdjustments is not defined.'); }

    if (typeof window.setCustomStyles === "function") {
        const base = state.customStyles || {};
        const merged = mergeFontSizesIntoCustomStyles(base, state.fontSizes);
        window.setCustomStyles(merged);
    } else { console.warn('WARN (applyPreviewState): window.setCustomStyles is not defined.'); }

    if (typeof window.textBlockManager?.rebuildTextBlocksUIFromCurrentData === 'function') {
        try {
            window.textBlockManager.rebuildTextBlocksUIFromCurrentData();
        } catch (error) { console.error('ERROR (applyPreviewState): Erro ao chamar textBlockManager.rebuildTextBlocksUIFromCurrentData()', error); }
    } else { console.warn('WARN (applyPreviewState): textBlockManager.rebuildTextBlocksUIFromCurrentData() não disponível.'); }

    if (typeof window.rebuildImagesUI === 'function') {
        console.log("LOG (applyPreviewState): Chamando window.rebuildImagesUI()...");
        try {
            window.rebuildImagesUI();
            console.log("LOG (applyPreviewState): window.rebuildImagesUI() chamado com sucesso.");
        } catch (error) {
            console.error('ERROR (applyPreviewState): Erro ao chamar window.rebuildImagesUI()', error);
        }
    } else {
        console.warn('WARN (applyPreviewState): window.rebuildImagesUI() não disponível.');
    }

    console.log("LOG (applyPreviewState): CONCLUÍDA.");
}; 