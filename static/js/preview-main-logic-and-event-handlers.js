// --- Seletores de Elementos ---
const iframe = document.getElementById('previewFrame');
const elementoSelect = document.getElementById('elemento');
const tamanhoFonteInput = document.getElementById('tamanhoFonte');
const restaurarBtn = document.getElementById('restaurarEstilo');
const downloadBtn = document.getElementById('downloadBtn');
const originalMdFilenameInput = document.getElementById('originalMdFilename');
const reportFilenameInput = document.getElementById('reportFilename');
const selectedTemplateNameInput = document.getElementById('selectedTemplateName');
const imageControlsDiv = document.querySelector('.image-controls');
const imgUpBtn = document.getElementById('img-up');
const imgDownBtn = document.getElementById('img-down');
const imgLeftBtn = document.getElementById('img-left');
const imgRightBtn = document.getElementById('img-right');
const imgBiggerBtn = document.getElementById('img-bigger');
const imgSmallerBtn = document.getElementById('img-smaller');
const imgRestoreBtn = document.getElementById('img-restore');
const imgDeleteBtn = document.getElementById('img-delete');
const addImageBtn = document.getElementById('add-image-btn');
const newImageInput = document.getElementById('new-image-input');
const addTextBtn = document.getElementById('add-text-btn');
const dropOverlay = document.getElementById('drop-overlay');
const backLink = document.getElementById('back-link');

// --- Estado da Aplicação ---
let customStyles = {};
let iframeLoaded = false;
let selectedImageElement = null;
let selectedTextElementForStyle = null;
let originalImageStyles = {};
let imageAdjustments = {};
let deletedImagePaths = [];
let newlyAddedFiles = [];
const globalNewImageCache = {};
let currentImageOrder = [];
const highlightClassName = 'selected-image-highlight';
const textStyleHighlightClass = 'style-target-highlight';
let actionHistory = []; // <<< NOVO: Array para histórico de ações (Undo)

// NOTE: imagePaths é definido globalmente no HTML antes deste script ser carregado.
// const imagePaths = {{ image_paths | tojson | safe }}; // REMOVIDO DAQUI

// NOTE: downloadUrl é definido globalmente no HTML

// NOTE: iframeUtils é carregado de static/js/preview-iframe-interaction-utilities.js

// NOTE: textBlockManager é carregado de static/js/preview-text-block-management.js

// --- Funções de Controle Centralizadas ---

// Atualiza o estado do botão DELETAR compartilhado
function updateDeleteButtonState() {
    const isImageSelected = selectedImageElement !== null;
    const isTextSelected = (typeof textBlockManager !== 'undefined' && textBlockManager.getSelectedTextBlock() !== null);
    console.log(`LOG (updateDeleteButtonState): isImageSelected: ${isImageSelected}, isTextSelected: ${isTextSelected}`);

    if (imgDeleteBtn) {
        imgDeleteBtn.disabled = !(isImageSelected || isTextSelected);
        console.log(`LOG (updateDeleteButtonState): imgDeleteBtn.disabled definido para: ${imgDeleteBtn.disabled}`);
        // Opcional: Mudar o texto/tooltip do botão dependendo do que está selecionado
        if (isImageSelected) {
            imgDeleteBtn.title = "Deletar Imagem Selecionada";
            // imgDeleteBtn.textContent = "Deletar Img";
        } else if (isTextSelected) {
            imgDeleteBtn.title = "Deletar Texto Selecionado";
            // imgDeleteBtn.textContent = "Deletar Txt";
        } else {
            imgDeleteBtn.title = "Deletar Item Selecionado";
            // imgDeleteBtn.textContent = "Deletar";
        }
    } else {
        console.error("Botão de deletar (imgDeleteBtn) não encontrado!");
    }
}

// Função chamada quando a seleção (imagem ou texto) muda
function notifySelectionChanged() {
    console.log("LOG: Notificação de mudança de seleção recebida.");
    updateDeleteButtonState();
}

// --- Funções Auxiliares (Restantes) ---

// Aplica um estilo de fonte (guarda e atualiza CSS)
function applyFontStyle(selector, sizePx) {
    if (!iframeLoaded || !selector || isNaN(sizePx) || sizePx < 5) return;
    customStyles[selector] = `${sizePx}px`;
    iframeUtils.regenerateStyleTag(customStyles); // Usa o utilitário
}

// Atualiza o input de tamanho de fonte baseado no elemento selecionado
function updateFontSizeInput() {
    if (!iframeLoaded) return;
    const selector = elementoSelect.value;
    const iframeDoc = iframeUtils.getDoc(); // Usa o utilitário
    if (!iframeDoc || !selector) { tamanhoFonteInput.value = ''; return; }
    let currentSize = customStyles[selector];
    if (!currentSize) {
         try {
            const element = iframeDoc.querySelector(selector);
            if (element) currentSize = window.getComputedStyle(element).fontSize;
            else currentSize = '16px'; // Default
        } catch (e) { currentSize = '16px'; }
    }
    tamanhoFonteInput.value = Math.round(parseFloat(currentSize)) || 16;
}

// Expõe para pós-`applyPreviewState` / debug (condição de corrida com `loadState` assíncrono)
window.updateFontSizeInput = updateFontSizeInput;

// Restaura o tamanho da fonte para o padrão
function restoreFontStyle() {
     const selector = elementoSelect.value;
     if (customStyles[selector]) {
         delete customStyles[selector];
         iframeUtils.regenerateStyleTag(customStyles); // Usa o utilitário
         updateFontSizeInput();
     }
}

// Habilita ou desabilita todos os botões de controle de imagem
// (Não depende diretamente do iframe, mantém-se fora por enquanto)
function setImgControlsDisabled(disabled) {
    [imgUpBtn, imgDownBtn, imgLeftBtn, imgRightBtn, imgBiggerBtn, imgSmallerBtn, imgRestoreBtn].forEach(btn => {
        if (btn) btn.disabled = disabled;
    });
}

// Remove o destaque visual de QUALQUER elemento selecionado
function removeHighlight(onlyImageType = false, onlyTextStyleType = false) {
    // Remove highlight da imagem (se não for pedido para remover só texto)
    if (!onlyTextStyleType && selectedImageElement) {
        selectedImageElement.classList.remove(highlightClassName);
        selectedImageElement.style.outline = '';
        selectedImageElement.style.outlineOffset = '';
        console.log("LOG: Highlight de imagem removido.");
        selectedImageElement = null;
        setImgControlsDisabled(true);
    }

    // Remove highlight do texto gerenciado pelo textBlockManager
    if (!onlyImageType && typeof textBlockManager !== 'undefined' && textBlockManager.removeTextHighlight) {
        textBlockManager.removeTextHighlight(); // Esta função interna dele deve usar a classe correta dele
        console.log("LOG: Highlight de texto (bloco editável) removido.");
    }

    // Remove highlight do texto selecionado para estilo (usando a nova classe)
    if (!onlyImageType && selectedTextElementForStyle) {
        selectedTextElementForStyle.classList.remove(textStyleHighlightClass);
        console.log("LOG: Highlight de texto (para estilo) removido.");
        selectedTextElementForStyle = null;
    }

    // Atualiza o estado do botão delete APÓS limpar tudo
    updateDeleteButtonState(); // Este botão agora só se aplica a Imagem e Texto Editável
}

// --- Novas Funções para Highlight de Texto (para Estilo) ---
function highlightTextElement(element) {
    if (!element) return;
    // Remove highlight de qualquer outra coisa antes
    removeHighlight(false, true); // Remove highlight de texto de estilo anterior (usando a nova classe)
    removeHighlight(true, false); // Remove highlight de imagem
    if (typeof textBlockManager !== 'undefined') textBlockManager.removeTextHighlight(); // Remove highlight de bloco editável

    element.classList.add(textStyleHighlightClass); // <<< USA A NOVA CLASSE
    selectedTextElementForStyle = element;
    console.log("LOG: Highlight de texto (para estilo) adicionado a:", element);
}

function removeTextElementHighlight() {
    if (selectedTextElementForStyle) {
        selectedTextElementForStyle.classList.remove(textStyleHighlightClass); // <<< USA A NOVA CLASSE
        console.log("LOG: Highlight de texto (para estilo) removido.");
    }
    selectedTextElementForStyle = null;
}
// --- Fim Novas Funções ---

// Obtém a chave para usar nos objetos de ajustes/originais (para IMAGENS)
function getAdjustmentsKey(imgElement) {
    if (!imgElement) return null;

    // Para imagens de sessão, a chave é o nome original do arquivo, armazenado em dataset.fileRefName ou extraível do alt.
    if (imgElement.dataset.isSessionImage === 'true' && imgElement.dataset.fileRefName) {
        console.log(`LOG: getAdjustmentsKey for SESSION image, using data-file-ref-name: ${imgElement.dataset.fileRefName}`);
        return imgElement.dataset.fileRefName;
    }
    // Fallback para imagem de sessão se fileRefName não estiver lá por algum motivo, tenta extrair do alt.
    if (imgElement.dataset.isSessionImage === 'true' && imgElement.alt && imgElement.alt.startsWith('Imagem da Sessão: ')) {
        const keyFromAlt = imgElement.alt.substring('Imagem da Sessão: '.length);
        console.log(`LOG: getAdjustmentsKey for SESSION image, using key from alt: ${keyFromAlt}`);
        return keyFromAlt;
    }

    const fullSrc = imgElement.src;
    if (!fullSrc) return null;

    if (fullSrc.startsWith('data:image')) {
         const fileName = imgElement.dataset.fileRefName;
         console.log(`LOG: getAdjustmentsKey for Data URL (new image), using data-file-ref-name: ${fileName}`);
         return fileName || null;
    }

    try {
        const url = new URL(fullSrc, window.location.origin);
        const pathName = url.pathname;
        // Para imagens originais do template (ex: /generated_files/report_images/my_image.png)
        const genFilesPrefix = '/generated_files/';
        if (pathName.startsWith(genFilesPrefix)) {
            const key = pathName.substring(genFilesPrefix.length);
            console.log(`LOG: getAdjustmentsKey for ORIGINAL TEMPLATE image, using path relative to generated_files: ${key}`);
            return key; // Chave: 'report_images/my_image.png'
        }
        console.warn(`LOG: getAdjustmentsKey for an existing image with non-standard src/path: ${pathName}. Falling back to full pathname.`);
        return pathName; // Fallback menos ideal, pode não corresponder às chaves em imageAdjustments
    } catch (e) {
        console.warn("Não foi possível parsear URL para obter key em getAdjustmentsKey:", fullSrc, e);
        return null;
    }
}

// Obtém o path relativo para enviar ao backend para deleção (para IMAGENS)
function getRelativePathForDeletion(fullSrcPathname) {
     if (!fullSrcPathname) return null;
     const prefix = '/generated_files/';
     if (fullSrcPathname.startsWith(prefix)) {
         return fullSrcPathname.substring(prefix.length); // Ex: subdir/img.png
     }
     console.warn("Pathname não começa com /generated_files/:", fullSrcPathname);
     return null; // Retorna null se não conseguir extrair o path esperado
}

// --- Funções Auxiliares (Novas e Modificadas) ---

/**
 * Coleta nomes de ficheiro já usados (colagem do clipboard costuma repetir "image.png").
 * @returns {Set<string>}
 */
function collectReservedNewImageFileNames() {
    const taken = new Set();
    for (const f of newlyAddedFiles) {
        if (f && f.name) taken.add(f.name);
    }
    for (const k of Object.keys(imageAdjustments || {})) {
        taken.add(k);
    }
    for (const k of Object.keys(globalNewImageCache || {})) {
        taken.add(k);
    }
    return taken;
}

function addSuffixBeforeImageExt(filename, n) {
    const m = String(filename).match(/^(.*)(\.[^.]+)$/);
    if (!m) return `${filename}_${n}`;
    return `${m[1]}_${n}${m[2]}`;
}

/**
 * Nome de ficheiro seguro; se não tiver extensão de imagem, assume .png.
 * @param {string} originalName
 * @returns {string}
 */
function safePastedImageFilenameOrDefault(originalName) {
    let s = (originalName && String(originalName).trim()) || "";
    s = s.replace(/[/\\?*:|"<>]+/g, "_");
    if (!s) s = "pasted.png";
    if (!/\.(png|jpe?g|gif|webp|svg)$/i.test(s)) s += ".png";
    return s;
}

/**
 * Garante um nome único entre colagens (ex.: image.png → image_1.png).
 * @param {string} originalName
 * @param {Set<string>} taken
 * @returns {string}
 */
function allocUniqueFileNameForNewImageFile(originalName, taken) {
    const base = safePastedImageFilenameOrDefault(originalName);
    if (!taken.has(base)) {
        taken.add(base);
        return base;
    }
    for (let n = 1; n < 1000; n++) {
        const cand = addSuffixBeforeImageExt(base, n);
        if (!taken.has(cand)) {
            taken.add(cand);
            return cand;
        }
    }
    const fallback = `pasted_${Date.now()}_${Math.random().toString(16).slice(2, 10)}.png`;
    taken.add(fallback);
    return fallback;
}

// Processa uma lista de arquivos (de input, drop ou paste)
function handleFiles(files) {
    if (!files || files.length === 0) return;

    const iframeDoc = iframeUtils.getDoc();
    if (!iframeDoc) {
        console.error("Não foi possível acessar o documento do iframe para adicionar imagem.");
        return;
    }

    const graphArea = iframeDoc.querySelector('.graph-area');
    if (!graphArea) {
        console.error("Container '.graph-area' não encontrado no iframe.");
        alert("Erro interno: Não foi possível encontrar a área para adicionar imagens no preview.");
        return;
    }

    const takenNames = collectReservedNewImageFileNames();
    let filesAdded = 0;
    for (const file of files) {
        if (file.type.startsWith('image/')) {
            const uniqueName = allocUniqueFileNameForNewImageFile(file.name, takenNames);
            const fileToAdd = new File([file], uniqueName, {
                type: file.type,
                lastModified: file.lastModified || Date.now(),
            });
            newlyAddedFiles.push(fileToAdd);
            globalNewImageCache[uniqueName] = fileToAdd;
            console.log(`LOG (handleFiles): File object para [${uniqueName}] adicionado (origem: "${file.name}").`);
            iframeUtils.addPreviewForNewFile(fileToAdd, graphArea, iframeDoc, handleImageClick);
            console.log(`LOG: Chamando addPreviewForNewFile para "${uniqueName}".`);
            filesAdded++;

            if (!imageAdjustments[uniqueName]) {
                imageAdjustments[uniqueName] = {};
                console.log(`LOG (handleFiles): Entrada padrão {} para nova imagem [${uniqueName}] em imageAdjustments.`);
            }
            // Mantém o estado global sincronizado para export/import local.
            window.imageAdjustments = imageAdjustments;
        } else {
            console.warn(`Arquivo "${file.name}" ignorado. Não é uma imagem.`);
        }
    }
     if (filesAdded > 0) {
         console.log(`LOG: ${filesAdded} nova(s) imagem(s) processada(s) por handleFiles.`);
     }
}

// --- Manipuladores de Eventos ---

// Chamada quando uma imagem no iframe é clicada
function handleImageClick(event) {
    console.log("LOG (handleImageClick): Clicada imagem. Event target:", event.target);
    const clickedImg = event.target;
    if (!clickedImg || clickedImg.tagName !== 'IMG') return;

    if (typeof textBlockManager !== 'undefined' && textBlockManager.removeTextHighlight) {
        textBlockManager.removeTextHighlight();
    }

    if (clickedImg === selectedImageElement) {
        removeHighlight();
        console.log("LOG (handleImageClick): Imagem já estava selecionada, deselecionando.");
        return;
    }
    removeHighlight(true); 

    selectedImageElement = clickedImg;
    console.log("LOG (handleImageClick): Nova imagem selecionada (selectedImageElement):", selectedImageElement);
    selectedImageElement.classList.add(highlightClassName);
    selectedImageElement.style.outline = '3px solid #007bff';
    selectedImageElement.style.outlineOffset = '2px';
    if (window.getComputedStyle(selectedImageElement).position === 'static') {
         selectedImageElement.style.position = 'relative';
    }

    const imgSrcKey = getAdjustmentsKey(selectedImageElement);
    if (imgSrcKey && !originalImageStyles[imgSrcKey]) {
         originalImageStyles[imgSrcKey] = {
             top: selectedImageElement.style.top || '0px',
             left: selectedImageElement.style.left || '0px',
             width: selectedImageElement.style.width || 'auto'
         };
         console.log(`LOG: Guardado estilo original img [${imgSrcKey}]`);
     } else if (!imgSrcKey){
          console.warn("Não foi possível obter key img p/ guardar estilo original.");
     }
    setImgControlsDisabled(false);
    notifySelectionChanged(); // Notifica para atualizar botão delete
    removeTextElementHighlight(); // <<< Deseleciona texto de estilo ao clicar na imagem
    if (typeof textBlockManager !== 'undefined') textBlockManager.removeTextHighlight(); // Deseleciona bloco editável
}

// Aplica ajuste de posição ou tamanho na imagem selecionada
function adjustImage(prop, delta) {
    if (!selectedImageElement) return;
    let currentValue, unit, newValue;
    const currentStyleValue = selectedImageElement.style[prop];
    const computedStyle = window.getComputedStyle(selectedImageElement);
    if (prop === 'width') {
        unit = '%';
        currentValue = parseFloat(currentStyleValue);
        if (isNaN(currentValue) || !currentStyleValue.includes('%')) {
             const computedWidthPx = parseFloat(computedStyle.width);
             const parentWidthPx = selectedImageElement.parentElement.offsetWidth;
             currentValue = (parentWidthPx > 0 && !isNaN(computedWidthPx)) ? (computedWidthPx / parentWidthPx) * 100 : 100;
        }
        newValue = Math.max(5, Math.min(200, currentValue + delta));
    } else { // top ou left
        unit = 'px';
        currentValue = parseFloat(currentStyleValue) || 0;
        newValue = currentValue + delta;
    }
    const finalValueStr = `${newValue.toFixed(1)}${unit}`;
    selectedImageElement.style[prop] = finalValueStr;

    // Atualiza objeto de ajustes
    const imgSrcKey = getAdjustmentsKey(selectedImageElement);
    if (imgSrcKey) {
        if (!imageAdjustments[imgSrcKey]) imageAdjustments[imgSrcKey] = {};
        imageAdjustments[imgSrcKey][prop] = finalValueStr;
        console.log(`LOG: Guardado ajuste img [${imgSrcKey}]`);
    } else {
         console.warn("Não foi possível obter key img p/ guardar ajuste.");
    }
}

// Restaura a posição e tamanho originais da imagem selecionada
function restoreSelectedImage() {
     if (!selectedImageElement) return;
     const imgSrcKey = getAdjustmentsKey(selectedImageElement);
     if (imgSrcKey && originalImageStyles[imgSrcKey]) {
         const original = originalImageStyles[imgSrcKey];
         selectedImageElement.style.top = original.top;
         selectedImageElement.style.left = original.left;
         selectedImageElement.style.width = original.width;
         if (imageAdjustments[imgSrcKey]) delete imageAdjustments[imgSrcKey];
         console.log(`LOG: Restaurado estilo original img [${imgSrcKey}]`);
     } else {
          selectedImageElement.style.position = 'relative';
          selectedImageElement.style.top = '0px';
          selectedImageElement.style.left = '0px';
          selectedImageElement.style.width = 'auto';
          if (imgSrcKey && imageAdjustments[imgSrcKey]) delete imageAdjustments[imgSrcKey];
          console.warn(`LOG: Estilo original img não encontrado ou key inválida [${imgSrcKey}], resetando.`);
     }
}

// Modifica função de deleção para lidar com novas imagens (Data URL)
function deleteSelectedImage() {
    if (!selectedImageElement) {
        console.warn("WARN (deleteSelectedImage): Chamada, mas selectedImageElement é null.");
        return;
    }
    console.log("LOG (deleteSelectedImage): Iniciando. Imagem para deletar (selectedImageElement):", selectedImageElement);

    const imageElementToDelete = selectedImageElement; 
    const imgSrcKey = getAdjustmentsKey(imageElementToDelete);
    console.log(`LOG (deleteSelectedImage): imgSrcKey obtida: ${imgSrcKey}`);

    const isNewImage = imageElementToDelete.src.startsWith('data:image');
    const relativePath = isNewImage ? null : getRelativePathForDeletion(imgSrcKey);
    const lastAdjustments = imgSrcKey && imageAdjustments[imgSrcKey] ? { ...imageAdjustments[imgSrcKey] } : {};
    
    // CORREÇÃO: Tenta obter o fileObject de newlyAddedFiles e depois de globalNewImageCache
    let fileObject = null;
    if (isNewImage && imgSrcKey) {
        fileObject = newlyAddedFiles.find(f => f.name === imgSrcKey);
        if (!fileObject) {
            fileObject = globalNewImageCache[imgSrcKey];
            if (fileObject) {
                console.log(`LOG (deleteSelectedImage): fileObject para [${imgSrcKey}] encontrado em globalNewImageCache.`);
            } else {
                console.warn(`WARN (deleteSelectedImage): fileObject para nova imagem [${imgSrcKey}] não encontrado nem em newlyAddedFiles nem em globalNewImageCache.`);
            }
        } else {
            console.log(`LOG (deleteSelectedImage): fileObject para [${imgSrcKey}] encontrado em newlyAddedFiles.`);
        }
    }

    console.log(`LOG: Preparando para deletar imagem. Key: ${imgSrcKey}, é nova: ${isNewImage}, path relativo: ${relativePath}, fileObject encontrado: ${!!fileObject}`);

    // *** NOVO: Guardar ação no histórico ANTES de deletar ***
    const undoInfo = {
        type: 'deleteImage',
        imageInfo: {
            isNew: isNewImage,
            key: imgSrcKey,
            relativePath: relativePath,
            fileObject: fileObject, // Guarda o File object se for imagem nova
            lastAdjustments: lastAdjustments,
            // Poderíamos guardar a posição exata no DOM, mas por ora recriaremos no final
        }
    };
    // Validação mínima da informação capturada
    if (!undoInfo.imageInfo.key || (undoInfo.imageInfo.isNew && !undoInfo.imageInfo.fileObject)) {
        console.error("ERRO: Falha ao capturar informações completas para undo da deleção. Abortando deleção.", undoInfo.imageInfo);
        // Não adiciona ao histórico e não deleta se informações cruciais faltarem
        return;
    }
    actionHistory.push(undoInfo);
    console.log("LOG: Ação deleteImage adicionada ao histórico:", undoInfo);
    // *** FIM NOVO ***

    // 1. Remove da lista de ajustes (se houver)
    if (imgSrcKey && imageAdjustments[imgSrcKey]) {
        delete imageAdjustments[imgSrcKey];
        console.log(`LOG: Ajustes para ${imgSrcKey} removidos.`);
    }
     // 2. Remove da lista de estilos originais (se houver)
     if (imgSrcKey && originalImageStyles[imgSrcKey]) {
         delete originalImageStyles[imgSrcKey];
         console.log(`LOG: Estilo original para ${imgSrcKey} removido.`);
     }

    // *** NOVO: Remover a imagem de currentImageOrder ***
    if (imgSrcKey && currentImageOrder && currentImageOrder.length > 0) {
        const orderIndex = currentImageOrder.indexOf(imgSrcKey);
        if (orderIndex > -1) {
            currentImageOrder.splice(orderIndex, 1);
            console.log(`LOG: Imagem [${imgSrcKey}] removida de currentImageOrder na posição ${orderIndex}. Novo currentImageOrder:`, currentImageOrder);
        } else {
            console.warn(`WARN (deleteSelectedImage): Imagem [${imgSrcKey}] não encontrada em currentImageOrder para remoção.`);
        }
    }
    // *** FIM NOVO ***

    // 3. Adiciona à lista de deleção apropriada
    if (isNewImage && imgSrcKey) {
        // Se for nova, remove do array newlyAddedFiles
        const indexToRemove = newlyAddedFiles.findIndex(file => file.name === imgSrcKey);
        if (indexToRemove > -1) {
            const removed = newlyAddedFiles.splice(indexToRemove, 1);
            console.log(`LOG: Imagem nova "${removed[0].name}" removida de newlyAddedFiles.`);
        } else {
            console.warn(`WARN: Não foi possível encontrar a imagem nova "${imgSrcKey}" em newlyAddedFiles para remover.`);
        }
        // Remove também do cache global para não ser reexportada em ZIP.
        if (globalNewImageCache && Object.prototype.hasOwnProperty.call(globalNewImageCache, imgSrcKey)) {
            delete globalNewImageCache[imgSrcKey];
            console.log(`LOG: Imagem nova "${imgSrcKey}" removida de globalNewImageCache.`);
        }
        // Não adiciona a deletedImagePaths, pois nunca foi salva no servidor
    } else if (relativePath) {
        // Se for existente, adiciona o path relativo à lista para o backend saber
        if (!deletedImagePaths.includes(relativePath)) {
            deletedImagePaths.push(relativePath);
            console.log(`LOG: Path "${relativePath}" adicionado a deletedImagePaths.`);
        }
    } else {
        console.warn(`WARN: Não foi possível determinar o que fazer com a deleção de: ${imgSrcKey}`);
    }

    // 4. Remove o elemento do DOM do iframe
    selectedImageElement.remove();
    console.log("LOG: Elemento da imagem removido do DOM do iframe.");

    // 5. Limpa seleção e atualiza controles
    removeHighlight(); // Isso já chama updateDeleteButtonState
}

// --- Event Listeners dos Controles ---

// Fonte
elementoSelect.addEventListener('change', updateFontSizeInput);
tamanhoFonteInput.addEventListener('change', (e) => applyFontStyle(elementoSelect.value, parseInt(e.target.value, 10)));
tamanhoFonteInput.addEventListener('input', (e) => applyFontStyle(elementoSelect.value, parseInt(e.target.value, 10)));
restaurarBtn.addEventListener('click', restoreFontStyle);

// Imagem (Mantém chamadas às funções externas adjustImage, etc.)
imgUpBtn.addEventListener('click', () => adjustImage('top', -5));
imgDownBtn.addEventListener('click', () => adjustImage('top', 5));
imgLeftBtn.addEventListener('click', () => adjustImage('left', -5));
imgRightBtn.addEventListener('click', () => adjustImage('left', 5));
imgBiggerBtn.addEventListener('click', () => adjustImage('width', 5));
imgSmallerBtn.addEventListener('click', () => adjustImage('width', -5));
imgRestoreBtn.addEventListener('click', restoreSelectedImage);

// Botão DELETAR (Compartilhado)
imgDeleteBtn.addEventListener('click', () => {
    console.log("LOG: Botão Deletar clicado.");
    if (selectedImageElement) {
        console.log(" -> Deletando imagem selecionada...");
        deleteSelectedImage();
    } else if (typeof textBlockManager !== 'undefined' && textBlockManager.getSelectedTextBlock()) {
        console.log(" -> Deletando texto selecionado...");
        textBlockManager.deleteSelectedTextBlock();
    } else {
        console.warn(" -> Botão Deletar clicado, mas nada selecionado?");
    }
});

// Manipulador para o input de arquivo existente
newImageInput.addEventListener('change', (event) => {
    handleFiles(event.target.files);
    // Limpa o valor para permitir selecionar o mesmo arquivo novamente
    event.target.value = null;
});

// Botão para acionar o input de arquivo
addImageBtn.addEventListener('click', () => {
    newImageInput.click();
});

// Adiciona novo listener para o botão de adicionar texto
addTextBtn.addEventListener('click', () => {
    if (typeof textBlockManager !== 'undefined' && textBlockManager.addDraggableTextBlock) {
        textBlockManager.addDraggableTextBlock();
    } else {
        console.error("textBlockManager ou addDraggableTextBlock não estão definidos!");
    }
});

// --- NOVOS LISTENERS para Drag & Drop e Paste ---

// Prevenir comportamentos padrão para dragover e drop no documento inteiro
document.addEventListener('dragover', (event) => {
    event.preventDefault();
    // Mostra o overlay em vez de (ou além de) mudar o body
    if (dropOverlay) dropOverlay.style.display = 'flex'; // Usa flex para centralizar o texto
    // document.body.classList.add('dragover'); // Pode remover ou manter se quiser ambos
});

document.addEventListener('dragleave', (event) => {
    // Para evitar esconder o overlay ao mover entre iframe e janela principal,
    // vamos esconder apenas se o mouse REALMENTE sair da janela.
    // Isso pode ser um pouco complexo, então por simplicidade, vamos
    // confiar no evento 'drop' para esconder o overlay.
    // Poderíamos adicionar uma lógica com event.relatedTarget aqui, mas complica.

    // Se o ponteiro sair da janela inteira
    if (!event.relatedTarget && event.clientX <= 0 && event.clientY <= 0 && event.clientX >= window.innerWidth && event.clientY >= window.innerHeight) {
         if (dropOverlay) dropOverlay.style.display = 'none';
    }
});

document.addEventListener('drop', (event) => {
    event.preventDefault();
    if (dropOverlay) dropOverlay.style.display = 'none'; // Esconde o overlay
    // document.body.classList.remove('dragover'); // Remove se usou
    console.log("LOG: Evento drop detectado.");
    handleFiles(event.dataTransfer.files);
});

// Listener para o evento 'paste' no documento
document.addEventListener('paste', (event) => {
    console.log("LOG: Evento paste detectado.");
    const items = event.clipboardData?.items;
    if (!items) return;

    const filesToHandle = [];
    for (let i = 0; i < items.length; i++) {
        if (items[i].kind === 'file' && items[i].type.startsWith('image/')) {
            const file = items[i].getAsFile();
            if (file) {
                filesToHandle.push(file);
            }
        }
    }

    if (filesToHandle.length > 0) {
        event.preventDefault(); // Previne a ação padrão de colar (se houver)
        handleFiles(filesToHandle);
    }
});

// --- Inicialização quando o Iframe Carrega ---
// O evento `load` do iframe pode já ter acontecido *antes* de se registar o listener
// (carga a partir de cache, rede muito rápida, ou tarefa sincrona). Nesse caso, Fonte/
// Tamanho nunca deixam de `disabled` até ocorrer outro carregamento (ex.: "Salvar e
// atualizar preview" dá `location.reload()` e dispara de novo o `load`).
// Guardamos atributo no documento para não duplicar listeners se `load` e a tentativa
// "documento já completo" forem acionados para o mesmo documento.
const PREVIEW_FRAME_DOC_SETUP_ATTR = 'data-pdfpreview-frame-setup';
function onPreviewFrameLoad() {
    console.log("LOG: Iframe carregado. Iniciando setup do preview...");
    const iframeDoc = iframeUtils.getDoc();

    if (!iframeDoc) {
        console.error("Não foi possível obter o documento do iframe após o load.");
        return;
    }
    if (iframeDoc.documentElement && iframeDoc.documentElement.getAttribute(PREVIEW_FRAME_DOC_SETUP_ATTR) === '1') {
        console.log("LOG: Setup do preview já aplicado a este documento (ignorando passo duplicado).");
        return;
    }

    iframeLoaded = true;

    // --- Injeta CSS para Cursor Pointer e Highlight de Texto ---
    const styleId = 'preview-interaction-styles';
    if (!iframeDoc.getElementById(styleId)) {
        const styleElement = iframeDoc.createElement('style');
        styleElement.id = styleId;
        styleElement.textContent = `
            /* Título principal editável */
            h1[contenteditable="true"] {
                cursor: text;
            }
            /* Cursor para elementos de texto selecionáveis */
            h1,
            .coluna h2,
            .coluna li {
                cursor: pointer;
            }
            /* Estilo de highlight para texto selecionado para formatação (nova classe) */
            /* Aplicando o mesmo estilo dos TextBlocks */
            .${textStyleHighlightClass} {
                border: 2px solid green !important;
                box-shadow: 0 0 5px rgba(0, 128, 0, 0.5) !important;
                /* outline: 2px solid #ffc107 !important; */ /* Remove outline amarelo */
                /* outline-offset: 1px; */
            }
        `;
        iframeDoc.head.appendChild(styleElement);
        console.log("LOG: Estilos de cursor e highlight de texto (verde) injetados no iframe.");
    }
    // --- Fim da Injeção de CSS ---

    const reportTitleH1 = iframeDoc.querySelector("h1");
    if (reportTitleH1) {
        reportTitleH1.setAttribute("contenteditable", "true");
        reportTitleH1.setAttribute("spellcheck", "true");
        reportTitleH1.setAttribute("title", "Clique para editar o título do relatório");
        reportTitleH1.addEventListener("input", () => {
            const tt = iframeDoc.querySelector("title");
            if (tt) {
                const txt = (reportTitleH1.textContent || "").trim();
                if (txt) tt.textContent = txt;
            }
        });
    }

    // Habilitar controles de fonte
    elementoSelect.disabled = false;
    tamanhoFonteInput.disabled = false;
    restaurarBtn.disabled = false; // Habilita restauração geral, mas atualiza estado real
    updateFontSizeInput();

    // --- Adicionar listeners de Drag & Drop AO IFRAME --- 
    iframeDoc.addEventListener('dragover', (event) => {
        event.preventDefault();
        // Mostra o overlay da janela principal
        if (dropOverlay) dropOverlay.style.display = 'flex';
    });

    iframeDoc.addEventListener('dragleave', (event) => {
        // Não faz nada aqui para evitar flicker
    });

    iframeDoc.addEventListener('drop', (event) => {
        event.preventDefault();
        if (dropOverlay) dropOverlay.style.display = 'none'; // Esconde o overlay
        console.log("LOG: Evento drop detectado DENTRO do iframe.");
        handleFiles(event.dataTransfer.files);
    });
    // --- Fim dos listeners de Drag & Drop do Iframe ---

    // --- Listener para Selecionar Elemento de Texto no Iframe (Modificado) ---
    iframeDoc.body.addEventListener('click', (event) => {
        const clickedElement = event.target.nodeType === 3 ? event.target.parentNode : event.target;

        // Ignora cliques em imagens ou blocos de texto editáveis
        if (clickedElement.tagName === 'IMG' || (typeof textBlockManager !== 'undefined' && textBlockManager.isTextBlock && textBlockManager.isTextBlock(clickedElement))) {
            removeTextElementHighlight(); // <<< Remove highlight de texto de estilo se clicar em img/bloco
            return;
        }

        let foundMatch = false;
        for (const option of elementoSelect.options) {
            const selector = option.value;
            if (!selector) continue;
            try {
                const matchedTarget = event.target.closest(selector);

                if (matchedTarget) {
                    console.log(`LOG: Clique em [${event.target.tagName}] mapeado para o seletor: ${selector}`);
                    elementoSelect.value = selector;
                    elementoSelect.dispatchEvent(new Event('change'));
                    highlightTextElement(matchedTarget);
                    foundMatch = true;
                    break;
                }
            } catch (e) {
                console.warn(`WARN: Seletor inválido ou erro no closest(): ${selector}`, e);
            }
        }

        if (!foundMatch) {
            // Se clicou em algo não mapeado (fundo, container, etc.), remove o highlight de texto
             removeTextElementHighlight(); // <<< Remove Highlight
        }

    }, true); // <-- Continua usando captura
    // --- Fim do Listener de Seleção de Texto ---

    // *** NOVO: Adiciona listener de PASTE ao DOCUMENTO DO IFRAME ***
    iframeDoc.addEventListener('paste', (event) => {
        console.log("LOG: Evento paste detectado DENTRO do iframe.");
        // Reutiliza a mesma lógica do listener do documento principal
        const items = event.clipboardData?.items;
        if (!items) return;

        const filesToHandle = [];
        for (let i = 0; i < items.length; i++) {
            if (items[i].kind === 'file' && items[i].type.startsWith('image/')) {
                const file = items[i].getAsFile();
                if (file) {
                    filesToHandle.push(file);
                }
            }
        }

        if (filesToHandle.length > 0) {
            event.preventDefault(); // Previne a ação padrão de colar (se houver)
            handleFiles(filesToHandle); // Chama a mesma função para processar
        }
    });
    // *** FIM NOVO ***

    // *** NOVO: Adiciona listener de keydown ao DOCUMENTO DO IFRAME ***
    iframeDoc.addEventListener('keydown', (event) => {
        // Verifica se a tecla pressionada é Delete (ou Del)
        if (event.key === 'Delete' || event.key === 'Del') {
            // Verifica se o botão de deletar existe e NÃO está desabilitado
            if (imgDeleteBtn && !imgDeleteBtn.disabled) {
                console.log("LOG (iframe): Tecla Delete pressionada com botão ativo. Acionando clique.");
                // Simula o clique no botão
                imgDeleteBtn.click();
            }
        }
    });
    // *** FIM NOVO ***

    // Adicionar listeners de clique às imagens *EXISTENTES* no iframe
    try {
        iframeUtils.injectHighlightStyle(highlightClassName); // Estilo highlight para IMAGENS
        iframeUtils.populateGraphArea(imagePaths, newlyAddedFiles, handleImageClick); // <<< CHAMA A FUNÇÃO CORRETA
    } catch (e) {
        console.error("Erro ao popular área de gráficos ou injetar estilo highlight:", e); // Mensagem de erro mais genérica
    }

    // Inicializa o gerenciador de blocos de texto
    if (typeof textBlockManager !== 'undefined' && textBlockManager.init) {
        textBlockManager.init();
    } else {
        console.error("textBlockManager.init não encontrado!");
    }

    // Garante que nenhum item esteja selecionado inicialmente
    removeHighlight(); // Esta função agora limpa todos os tipos de highlight

    console.log("LOG: Setup do preview concluído.");
    updateDeleteButtonState(); // Estado inicial do botão delete

    if (iframeDoc.documentElement) {
        iframeDoc.documentElement.setAttribute(PREVIEW_FRAME_DOC_SETUP_ATTR, '1');
    }

    // Disparar evento para indicar que as funções globais estão prontas
    console.log("LOG (MainLogic): Todas as funções globais definidas. Disparando evento 'mainLogicReady'.");
    document.dispatchEvent(new CustomEvent('mainLogicReady'));
}

function tryInitPreviewIfIframeDocumentWasAlreadyComplete() {
    let cw;
    try {
        cw = iframe && iframe.contentWindow;
        if (!cw) return;
        if (cw.location && cw.location.protocol === 'about:') return;
    } catch (e) {
        return;
    }
    let d;
    try {
        d = cw.document;
    } catch (e) {
        return;
    }
    if (d && d.readyState === 'complete') {
        onPreviewFrameLoad();
    }
}

iframe.addEventListener('load', onPreviewFrameLoad);
tryInitPreviewIfIframeDocumentWasAlreadyComplete();
setTimeout(tryInitPreviewIfIframeDocumentWasAlreadyComplete, 0);

// Download (código inalterado, já usa downloadUrl global)
if (downloadBtn) {
downloadBtn.addEventListener('click', () => {
    if (!reportFilenameInput.value || !downloadUrl) {
        alert("Erro: Informações necessárias para download não encontradas.");
        return;
    }

    // 1. Coleta todos os dados necessários
    const reportFilename = reportFilenameInput.value;
    const formData = new FormData();

    // Adiciona dados básicos da sessão (recuperados dos inputs hidden)
    formData.append('original_md_filename', originalMdFilenameInput.value);
    formData.append('selected_template_name', selectedTemplateNameInput.value);

    const iframeForDl = document.getElementById('previewFrame');
    const h1ForDl = iframeForDl?.contentWindow?.document?.querySelector('h1');
    const documentTitleValue = h1ForDl && h1ForDl.textContent ? h1ForDl.textContent.trim() : '';
    formData.append('document_title', documentTitleValue);

    // Adiciona estilos customizados
    formData.append('custom_styles', JSON.stringify(customStyles));

    // Adiciona ajustes de imagem (keys já devem estar corretas pelo getAdjustmentsKey)
    formData.append('image_adjustments', JSON.stringify(imageAdjustments));

    // Adiciona paths das imagens a serem deletadas
    formData.append('deleted_image_paths', JSON.stringify(deletedImagePaths));

     // Adiciona os *arquivos* das novas imagens
     newlyAddedFiles.forEach((file, index) => {
         // A chave usada aqui deve ser consistente com como o backend espera recebê-las.
         // Usar um nome como 'new_image_N' pode ser uma opção, mas o backend
         // precisará saber associar isso ao nome do arquivo para usar como key
         // nos ajustes. Vamos simplesmente enviar os arquivos. O backend os salvará
         // e o processador_dados_preview.py provavelmente já lida com isso.
         formData.append('new_image_files', file, file.name); // Envia o File object
     });

     // Adiciona dados dos blocos de texto, se o manager existir
     if (typeof textBlockManager !== 'undefined' && textBlockManager.getTextBlockAdjustments) {
         const textBlockData = textBlockManager.getTextBlockAdjustments();
         formData.append('text_blocks', JSON.stringify(textBlockData));
     } else {
         formData.append('text_blocks', JSON.stringify([])); // Envia array vazio se não houver manager
     }

     console.log("--- Preparando para enviar dados para Download Customizado ---");
     console.log("MD Original:", originalMdFilenameInput.value);
     console.log("Template:", selectedTemplateNameInput.value);
     console.log("Estilos Custom:", customStyles);
     console.log("Ajustes Imagem:", imageAdjustments);
     console.log("Imagens Deletadas (paths):", deletedImagePaths);
     console.log("Novas Imagens (arquivos):");
     newlyAddedFiles.forEach(f => console.log(`  - ${f.name} (${f.size} bytes)`));
      if (typeof textBlockManager !== 'undefined') {
          console.log("Blocos de Texto:", textBlockManager.getTextBlockAdjustments());
      }
      console.log("-------------------------------------------------------------");


    // 2. Envia os dados para o endpoint Flask via POST
    fetch(downloadUrl, {
        method: 'POST',
        body: formData // Envia como FormData, não precisa de Content-Type explícito
    })
    .then(response => {
        if (!response.ok) {
             // Tenta ler a mensagem de erro do corpo, se houver
            return response.json().then(errData => { // Tenta parsear como JSON primeiro
                 const errorMsg = errData && errData.error ? errData.error : `Status: ${response.status} ${response.statusText}`;
                 throw new Error(`Falha ao gerar HTML final: ${errorMsg}`);
             }).catch(() => { // Fallback se não for JSON
                 throw new Error(`Falha ao gerar HTML final: ${response.status} ${response.statusText}`);
             });
        }
        // *** MODIFICADO: Espera JSON com URL, não blob ***
        return response.json(); // Parseia a resposta JSON esperada
    })
    .then(data => {
        // Verifica se o backend indicou sucesso e retornou a URL
        if (data && data.success && data.view_url) {
            console.log("LOG: HTML final gerado com sucesso. Abrindo em nova aba:", data.view_url);
            window.open(data.view_url, '_blank'); // Abre a URL em nova aba
        } else {
            // Se o JSON não veio como esperado (mesmo com response.ok)
            throw new Error(data.error || "Resposta inesperada do servidor após geração do HTML.");
        }
    })
    .catch(error => {
        console.error("Erro ao gerar ou abrir o relatório final:", error);
        alert(`Erro ao preparar o relatório para visualização: ${error.message}`);
    });
});
}

// --- Listener para o Link Voltar ---
if (backLink) {
    backLink.addEventListener('click', (event) => {
        event.preventDefault(); // Impede a navegação imediata
        const confirmationMessage = "Você tem certeza que deseja voltar? Todas as alterações não salvas serão perdidas.";
        if (window.confirm(confirmationMessage)) {
            // Se o usuário confirmar, navega para o URL do link
            window.location.href = event.currentTarget.href;
        }
        // Se o usuário cancelar, não faz nada
    });
} else {
    console.warn("Link 'Voltar' (ID: back-link) não encontrado.");
} 

// *** NOVO: Listener para a tecla Delete ***
document.addEventListener('keydown', (event) => {
    // Verifica se a tecla pressionada é Delete (ou Del)
    if (event.key === 'Delete' || event.key === 'Del') {
        // Verifica se o botão de deletar existe e NÃO está desabilitado
        if (imgDeleteBtn && !imgDeleteBtn.disabled) {
            console.log("LOG: Tecla Delete pressionada com botão ativo. Acionando clique.");
            // Simula o clique no botão
            imgDeleteBtn.click();
            // Opcional: Prevenir comportamento padrão se houver algum
            // event.preventDefault();
        }
    }
});
// *** FIM NOVO *** 

// *** NOVO: Listener e Função para Desfazer (Undo) ***
document.addEventListener('keydown', handleUndoRedoKeydown);
// Adiciona também ao iframe para capturar quando ele tem foco
if (iframe) {
    iframe.addEventListener('load', () => {
        const iframeDoc = iframeUtils.getDoc();
        if (iframeDoc) {
            iframeDoc.addEventListener('keydown', handleUndoRedoKeydown);
        }
    });
}

function handleUndoRedoKeydown(event) {
    // Verifica Ctrl+Z ou Cmd+Z
    if ((event.ctrlKey || event.metaKey) && event.key === 'z') {
        event.preventDefault(); // Previne o desfazer nativo do navegador
        undoLastAction();
    }
    // Poderíamos adicionar Ctrl+Y/Cmd+Shift+Z para Redo aqui no futuro
}

function undoLastAction() {
    if (actionHistory.length === 0) {
        console.log("LOG: Histórico de ações vazio. Nada a desfazer.");
        return;
    }

    const lastAction = actionHistory.pop();
    console.log("LOG: Desfazendo ação:", lastAction);

    if (lastAction.type === 'deleteImage') {
        undoDeleteImage(lastAction.imageInfo);
    } else {
        console.warn("WARN: Tipo de ação desconhecido no histórico:", lastAction.type);
        // Se tivéssemos Redo, poderíamos empurrar para a pilha de Redo aqui
    }
}

function undoDeleteImage(imageInfo) {
    console.log("LOG: Tentando reverter deleção de imagem:", imageInfo);
    let success = false;

    // 1. Restaurar Estado Interno
    try {
        if (imageInfo.isNew && imageInfo.fileObject) {
            // Adiciona de volta ao array de novas imagens se não estiver lá
            if (!newlyAddedFiles.some(f => f.name === imageInfo.key)) {
                newlyAddedFiles.push(imageInfo.fileObject);
                console.log(`LOG: Objeto File para ${imageInfo.key} readicionado a newlyAddedFiles.`);
            } else {
                 console.log(`LOG: Objeto File para ${imageInfo.key} já estava em newlyAddedFiles?`);
            }
        } else if (!imageInfo.isNew && imageInfo.relativePath) {
            // Remove do array de imagens deletadas (se estiver lá)
            const index = deletedImagePaths.indexOf(imageInfo.relativePath);
            if (index > -1) {
                deletedImagePaths.splice(index, 1);
                console.log(`LOG: Path ${imageInfo.relativePath} removido de deletedImagePaths.`);
            } else {
                 console.log(`LOG: Path ${imageInfo.relativePath} não encontrado em deletedImagePaths.`);
            }
        }

        // Restaura os ajustes
        if (imageInfo.key && imageInfo.lastAdjustments) {
            imageAdjustments[imageInfo.key] = { ...imageInfo.lastAdjustments };
            console.log(`LOG: Ajustes para ${imageInfo.key} restaurados.`);
        }

        // 2. Restaurar Elemento DOM
        const iframeDoc = iframeUtils.getDoc();
        const graphArea = iframeDoc ? iframeDoc.querySelector('.graph-area') : null;
        if (!graphArea) {
             console.error("ERRO (Undo): Não foi possível encontrar .graph-area no iframe.");
             throw new Error("Graph area not found in iframe");
        }

        let restoredImgElement = null;
        if (imageInfo.isNew && imageInfo.fileObject) {
             // Recria a preview para a imagem nova
             console.log(`LOG: Recriando preview para imagem nova: ${imageInfo.key}`);
             restoredImgElement = iframeUtils.addPreviewForNewFile(imageInfo.fileObject, graphArea, iframeDoc, handleImageClick);
        } else if (!imageInfo.isNew && imageInfo.relativePath) {
             // Recria o elemento img para imagem existente
             console.log(`LOG: Recriando elemento para imagem existente: ${imageInfo.relativePath}`);
             restoredImgElement = iframeDoc.createElement('img');
             restoredImgElement.src = `/generated_files/${imageInfo.relativePath}`; // Monta a URL correta
             restoredImgElement.alt = "Imagem do Relatório Restaurada";
             restoredImgElement.addEventListener('click', handleImageClick); // Reanexa o listener
             graphArea.appendChild(restoredImgElement);
        }

        // 3. Aplica os ajustes restaurados ao elemento recriado
        if (restoredImgElement && imageInfo.key && imageAdjustments[imageInfo.key]) {
             console.log(`LOG: Reaplicando ajustes ao elemento restaurado:`, imageAdjustments[imageInfo.key]);
             const adjustments = imageAdjustments[imageInfo.key];
             restoredImgElement.style.position = 'relative'; // Garante que pos. funcione
             restoredImgElement.style.top = adjustments.top || '0px';
             restoredImgElement.style.left = adjustments.left || '0px';
             restoredImgElement.style.width = adjustments.width || 'auto';
             // Poderíamos selecionar a imagem restaurada automaticamente
             // handleImageClick({ target: restoredImgElement });
        } else if (restoredImgElement) {
             console.log("LOG: Nenhum ajuste específico para reaplicar ao elemento restaurado.");
        } else {
             console.warn("WARN (Undo): Elemento img não foi recriado, ajustes não aplicados.");
        }
        success = true;
    } catch (error) {
        console.error("ERRO ao tentar desfazer deleção de imagem:", error);
        // Poderia tentar re-empurrar a ação para o histórico se falhou?
        // actionHistory.push(lastAction); // CUIDADO: pode causar loop
        alert("Ocorreu um erro ao tentar desfazer a exclusão da imagem.");
    }
    if (success) {
         console.log("LOG: Desfazer deleção de imagem concluído.");
         // Talvez atualizar outros estados da UI se necessário
    }
}
// *** FIM NOVO *** 

// ============== EXPOSIÇÃO GLOBAL PARA SALVAR/CARREGAR ESTADO (REVISADO) ================
// As variáveis 'imageAdjustments' e 'customStyles' são globais neste script.
// Certifique-se de que window.imageAdjustments aponte para a variável correta ou que ela seja inicializada.
// REMOVIDO: window.imageAdjustments = window.imageAdjustments || imageAdjustments || {};


/**
 * Retorna o objeto contendo todos os ajustes de imagem.
 */
// REMOVIDO: window.getImageAdjustments = function() { ... };

/**
 * Define o objeto de ajustes de imagem e dispara a reconstrução da UI das imagens.
 * @param {Object} newData O novo objeto de ajustes para as imagens.
 */
window.setImageAdjustments = (newAdjustments, newOrderArray) => {
    const dataToSet = newAdjustments || {};
    // Log mais seguro para newAdjustments e newOrderArray
    const loggableNewAdjustments = newAdjustments === undefined ? "undefined" : JSON.stringify(dataToSet);
    const loggableNewOrderArray = newOrderArray === undefined ? "undefined" : JSON.stringify(newOrderArray || []);

    console.log(`LOG (Global window.setImageAdjustments): Chamada com newAdjustments (raw): ${typeof newAdjustments}, newOrderArray (raw): ${typeof newOrderArray}`);
    console.log(`LOG (Global window.setImageAdjustments): Processando newAdjustments (stringified): ${loggableNewAdjustments}, newOrderArray (stringified): ${loggableNewOrderArray}`);
    
    window.imageAdjustments = JSON.parse(JSON.stringify(dataToSet)); // dataToSet é sempre objeto {} ou newAdjustments
    imageAdjustments = window.imageAdjustments; 

    window.currentImageOrder = Array.isArray(newOrderArray) ? [...newOrderArray] : [];
    currentImageOrder = window.currentImageOrder; 

    console.log("LOG (Global window.setImageAdjustments): window.imageAdjustments APÓS atualização:", JSON.parse(JSON.stringify(window.imageAdjustments)));
    console.log("LOG (Global window.setImageAdjustments): window.currentImageOrder APÓS atualização:", JSON.parse(JSON.stringify(window.currentImageOrder)));
    
    if (iframeLoaded && typeof window.rebuildImagesUI === 'function') {
        console.log("LOG (Global window.setImageAdjustments): Chamando rebuildImagesUI após atualizar imageAdjustments e currentImageOrder.");
        window.rebuildImagesUI();
    }
};

window.setCustomStyles = function(newStylesObject) {
    console.log("LOG (Global window.setCustomStyles): Definindo novos estilos customizados:", newStylesObject);
    customStyles = newStylesObject || {}; // Atualiza a variável global do script
    // Assegura que window.customStyles também reflita isso se for usado em outros lugares, embora customStyles seja o principal aqui.
    window.customStyles = customStyles; 
    if (typeof iframeUtils !== 'undefined' && iframeUtils.regenerateStyleTag) {
        iframeUtils.regenerateStyleTag(customStyles);
    } else {
        console.warn("WARN (Global window.setCustomStyles): iframeUtils.regenerateStyleTag não está disponível.");
    }
    // Sincroniza tamanho (e reflete o elemento atual) após a sessão ou outro pós-load aplicar `customStyles`
    if (iframeLoaded && typeof updateFontSizeInput === "function") {
        queueMicrotask(() => { updateFontSizeInput(); });
    }
};

window.getTextBlockAdjustments = () => {
    if (typeof textBlockManager !== 'undefined' && textBlockManager.getTextBlockAdjustments) {
        return textBlockManager.getTextBlockAdjustments();
    }
    return {};
};

window.globalNewImageCache = globalNewImageCache; // <<< EXPOR O CACHE GLOBALMENTE

console.log("LOG: Script principal de lógica e eventos do preview carregado."); 

// Disparar evento para indicar que as funções globais e o script estão prontos
console.log("LOG (MainLogic): Todas as funções globais definidas. Disparando evento 'mainLogicReady'.");
document.dispatchEvent(new CustomEvent('mainLogicReady')); 

window.rebuildImagesUI = function() {
    console.log("LOG (Global window.rebuildImagesUI): Iniciando reconstrução da UI das imagens.");
    const doc = iframeUtils.getDoc();
    if (!doc) {
        console.error("ERRO (rebuildImagesUI): Documento do iframe não encontrado.");
        return;
    }
    const graphArea = doc.querySelector('.graph-area');
    if (!graphArea) {
        console.error("ERRO (rebuildImagesUI): Área de gráficos (.graph-area) não encontrada no iframe.");
        return;
    }
    graphArea.innerHTML = ''; // Limpa imagens existentes
    if (window.getComputedStyle(graphArea).position === 'static') {
        graphArea.style.position = 'relative';
    }

    const consolidatedImageKeys = new Set();

    // 1. Renderizar imagens com base na currentImageOrder
    if (window.currentImageOrder && Array.isArray(window.currentImageOrder)) {
        console.log("LOG (rebuildImagesUI): Processando currentImageOrder:", window.currentImageOrder);
        window.currentImageOrder.forEach(imageKey => {
            if (window.imageAdjustments && window.imageAdjustments[imageKey]) {
                const adj = window.imageAdjustments[imageKey];
                let imgSrcOrKey = imageKey; // Por padrão, a chave é o src ou identificador
                let isNewImg = false; // Determinar se é nova (cache) ou existente (sessão/template)

                if (adj.is_session_image && adj.server_path) {
                    // Imagem de sessão, a chave já é o fileRefName/identificador único
                    // createImageElement espera a chave (imageKey) e ele monta o /serve_session_image/ path
                    console.log(`LOG (rebuildImagesUI): Recriando imagem de SESSÃO [${imageKey}] com server_path: ${adj.server_path}`);
                } else if (globalNewImageCache && globalNewImageCache[imageKey] && globalNewImageCache[imageKey] instanceof File) {
                    console.log(`LOG (rebuildImagesUI): Recriando imagem de CACHE LOCAL [${imageKey}].`);
                    iframeUtils.addPreviewForNewFile(globalNewImageCache[imageKey], graphArea, doc, handleImageClick, window.imageAdjustments);
                    consolidatedImageKeys.add(imageKey);
                    return;
                } else if (imagePaths && imagePaths.includes(imageKey)) {
                    // Imagem original do template. A chave é o relativePath (ex: 'template_images/foo.png')
                    // createImageElement espera o full src path para imagens de template.
                    imgSrcOrKey = `/generated_files/${imageKey}`;
                    console.log(`LOG (rebuildImagesUI): Recriando imagem ORIGINAL DO TEMPLATE [${imageKey}] com src: ${imgSrcOrKey}`);
                } else {
                    console.warn(`WARN (rebuildImagesUI): Imagem [${imageKey}] da imageOrder não é de sessão, nem cache conhecido, nem template original.`);
                    // Não podemos criar se não soubermos o tipo/src
                    consolidatedImageKeys.add(imageKey); // Adiciona para evitar processamento duplicado no passo 2
                    return; // Pula esta imagem
                }

                // O 'imageKey' é o fileRefName para imagens de sessão e novas.
                // Para imagens de template, é o relativePath.
                // A função createImageElement foi ajustada para usar o imageKey como fileRefName em todos os casos que importam para ajustes.
                const imgElement = iframeUtils.createImageElement(imgSrcOrKey, adj.alt || imageKey, handleImageClick, doc, isNewImg, imageKey, window.imageAdjustments);
                if (imgElement) {
                    graphArea.appendChild(imgElement);
                }
                consolidatedImageKeys.add(imageKey);
            } else {
                console.warn(`WARN (rebuildImagesUI): Ajustes não encontrados para a chave [${imageKey}] da currentImageOrder.`);
            }
        });
    }

    // 2. Renderizar imagens restantes de imageAdjustments que não estavam na order (para garantir que tudo seja mostrado)
    if (window.imageAdjustments) {
        console.log("LOG (rebuildImagesUI): Processando imageAdjustments restantes.");
        for (const imageKey in window.imageAdjustments) {
            if (Object.prototype.hasOwnProperty.call(window.imageAdjustments, imageKey) && !consolidatedImageKeys.has(imageKey)) {
                const adj = window.imageAdjustments[imageKey];
                let imgSrcOrKey = imageKey;
                let isNewImg = false;

                if (adj.is_session_image && adj.server_path) {
                    console.log(`LOG (rebuildImagesUI - Restantes): Recriando imagem de SESSÃO [${imageKey}] com server_path: ${adj.server_path}`);
                } else if (globalNewImageCache && globalNewImageCache[imageKey] && globalNewImageCache[imageKey] instanceof File) {
                    console.log(`LOG (rebuildImagesUI - Restantes): Recriando imagem de CACHE LOCAL [${imageKey}].`);
                    iframeUtils.addPreviewForNewFile(globalNewImageCache[imageKey], graphArea, doc, handleImageClick, window.imageAdjustments);
                    consolidatedImageKeys.add(imageKey);
                    continue;
                } else if (imagePaths && imagePaths.includes(imageKey)) {
                    imgSrcOrKey = `/generated_files/${imageKey}`;
                    console.log(`LOG (rebuildImagesUI - Restantes): Recriando imagem ORIGINAL DO TEMPLATE [${imageKey}] com src: ${imgSrcOrKey}`);
                } else {
                    console.warn(`WARN (rebuildImagesUI - Restantes): Imagem [${imageKey}] de imageAdjustments não é de sessão nem template original conhecido. Pulando.`);
                    continue;
                }
                const imgElement = iframeUtils.createImageElement(imgSrcOrKey, adj.alt || imageKey, handleImageClick, doc, isNewImg, imageKey, window.imageAdjustments);
                if (imgElement) {
                    graphArea.appendChild(imgElement);
                }
            }
        }
    }
    console.log("LOG (Global window.rebuildImagesUI): Reconstrução da UI das imagens CONCLUÍDA.");
}; 

// --- Função dedicada para Desselecionar Imagem ---
window.deselectImage = function() {
    if (selectedImageElement) {
        selectedImageElement.classList.remove(highlightClassName);
        selectedImageElement.style.outline = ''; // Limpar estilos de contorno se houver
        selectedImageElement.style.outlineOffset = '';
        console.log("LOG (Global deselectImage): Imagem deselecionada.");
        selectedImageElement = null;
        setImgControlsDisabled(true); // Desabilita controles de imagem
        notifySelectionChanged(); // Notifica a mudança para atualizar a UI (ex: botão delete)
    }
}; 