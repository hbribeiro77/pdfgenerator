// NOTE: Este script assume que 'iframeUtils' e 'iframe' estão definidos globalmente,
//       e que existe uma função global 'notifySelectionChanged()' para atualizar controles.
//       Ele gerencia a criação, edição, seleção, drag-and-drop e deleção de blocos de texto.

const textBlockManager = (() => {
    // --- Estado Interno ---
    let textBlockCounter = 0;
    let textBlockAdjustments = {};
    let isDragging = false;
    let isEditing = false;
    let currentTextBlock = null; // Bloco sendo arrastado OU editado
    let selectedTextBlockElement = null; // Bloco atualmente selecionado
    const highlightClassName = 'selected-text-highlight';
    let offsetX, offsetY;

    // --- Funções de Controle e Seleção ---

    function removeTextHighlight() {
        if (selectedTextBlockElement) {
            selectedTextBlockElement.classList.remove(highlightClassName);
            console.log("LOG (TextBlockMgr): Highlight removido.");
        }
        selectedTextBlockElement = null;
        if (typeof notifySelectionChanged === 'function') {
            notifySelectionChanged();
        }
    }

    function handleTextBlockClick(event) {
        const clickedBlock = event.currentTarget;
        if (isEditing && clickedBlock === currentTextBlock) return;

        const wasSelected = selectedTextBlockElement === clickedBlock;
        const previousSelection = selectedTextBlockElement;

        if (selectedTextBlockElement) {
             selectedTextBlockElement.classList.remove(highlightClassName);
        }

        if (wasSelected) {
            selectedTextBlockElement = null;
            console.log(`LOG (TextBlockMgr): Bloco [${clickedBlock.id}] deselecionado.`);
        } else {
            selectedTextBlockElement = clickedBlock;
            selectedTextBlockElement.classList.add(highlightClassName);
            console.log(`LOG (TextBlockMgr): Bloco [${clickedBlock.id}] selecionado.`);
        }

        event.stopPropagation();
    }

    function deleteSelectedTextBlock() {
        if (!selectedTextBlockElement) {
            console.warn("LOG (TextBlockMgr): Tentativa de deletar sem bloco de texto selecionado.");
            return false;
        }
        const blockId = selectedTextBlockElement.id;
        console.log(`LOG (TextBlockMgr): Deletando bloco [${blockId}]`);

        if (textBlockAdjustments[blockId]) {
            delete textBlockAdjustments[blockId];
            console.log(` -> Ajustes removidos para ${blockId}. textBlockAdjustments agora:`, JSON.parse(JSON.stringify(textBlockAdjustments)));
        } else {
            console.warn(`WARN (TextBlockMgr): Bloco ${blockId} não encontrado em textBlockAdjustments para deleção.`);
        }
        selectedTextBlockElement.remove();
        console.log(` -> Elemento ${blockId} removido do DOM.`);

        const deletedElement = selectedTextBlockElement;
        selectedTextBlockElement = null;
        return true;
    }

    // --- Funções Internas de Drag and Drop (Modificadas) ---
    function startDrag(event, element, doc) {
        if (isEditing || !element || event.button !== 0) return;

        if (selectedTextBlockElement) {
             removeTextHighlight();
        }

        isDragging = true;
        currentTextBlock = element;
        const body = doc.body;
        const iframeRect = iframe.getBoundingClientRect();
        const bodyRect = body.getBoundingClientRect();
        const mouseXInBody = event.clientX - iframeRect.left - bodyRect.left;
        const mouseYInBody = event.clientY - iframeRect.top - bodyRect.top;
        const elementTopInBody = parseFloat(element.style.top) || 0;
        const elementLeftInBody = parseFloat(element.style.left) || 0;
        offsetX = mouseXInBody - elementLeftInBody;
        offsetY = mouseYInBody - elementTopInBody;

        element.style.cursor = 'grabbing';
        element.style.userSelect = 'none';
        doc.addEventListener('mousemove', dragMove);
        doc.addEventListener('mouseup', stopDrag);
        event.preventDefault();
    }

    function dragMove(event) {
        if (!isDragging || !currentTextBlock) return;
        const iframeDoc = iframeUtils.getDoc();
        if (!iframeDoc) return;
        const body = iframeDoc.body;
        const iframeRect = iframe.getBoundingClientRect();
        const bodyRect = body.getBoundingClientRect();
        let mouseX = event.clientX - iframeRect.left - bodyRect.left;
        let mouseY = event.clientY - iframeRect.top - bodyRect.top;
        let newTop = mouseY - offsetY;
        let newLeft = mouseX - offsetX;

        const elementRect = currentTextBlock.getBoundingClientRect();
        const maxTop = body.scrollHeight - elementRect.height;
        const maxLeft = body.scrollWidth - elementRect.width;
        newTop = Math.max(0, Math.min(newTop, maxTop));
        newLeft = Math.max(0, Math.min(newLeft, maxLeft));

        currentTextBlock.style.top = `${newTop}px`;
        currentTextBlock.style.left = `${newLeft}px`;
    }

    function stopDrag(event) {
        if (!isDragging || !currentTextBlock) return;
        const iframeDoc = iframeUtils.getDoc();
        if (iframeDoc) {
            iframeDoc.removeEventListener('mousemove', dragMove);
            iframeDoc.removeEventListener('mouseup', stopDrag);
        }

        const blockId = currentTextBlock.id;
        if (blockId && textBlockAdjustments[blockId]) {
            textBlockAdjustments[blockId].top = currentTextBlock.style.top;
            textBlockAdjustments[blockId].left = currentTextBlock.style.left;
            console.log(`LOG (TextBlockMgr): Posição final do texto [${blockId}] salva:`, textBlockAdjustments[blockId]);
        } else {
            console.warn("LOG (TextBlockMgr): Não foi possível salvar posição final do texto - ID ou objeto não encontrado");
        }

        currentTextBlock.style.cursor = 'move';
        currentTextBlock.style.userSelect = '';
        isDragging = false;
        currentTextBlock = null;
    }

    // Função interna auxiliar para criar e configurar um bloco de texto com base nos dados
    function _createTextElement(blockId, data) {
        const iframeDoc = iframeUtils.getDoc();
        if (!iframeDoc || !iframeDoc.body) return null;

        const textBlock = iframeDoc.createElement('div');
        textBlock.id = blockId;
        textBlock.textContent = data.content || "Inovação vs Manutenção";
        textBlock.style.position = 'absolute';
        textBlock.style.top = data.top || '10px';
        textBlock.style.left = data.left || '10px';
        textBlock.style.padding = data.padding || '5px';
        textBlock.style.border = data.border || '1px dashed gray';
        textBlock.style.cursor = 'move';
        textBlock.style.backgroundColor = data.backgroundColor || 'rgba(255, 255, 255, 0.8)';
        textBlock.style.userSelect = 'none';
        textBlock.style.zIndex = data.zIndex || '10'; // Usar o zIndex dos dados ou um padrão
        if(data.width) textBlock.style.width = data.width;
        if(data.height) textBlock.style.height = data.height;
        if(data.color) textBlock.style.color = data.color;
        if(data.fontSize) textBlock.style.fontSize = data.fontSize;
        if(data.textAlign) textBlock.style.textAlign = data.textAlign;

        textBlock.contentEditable = "true"; // Sempre editável ao criar

        // Re-adicionar Listeners Essenciais
        textBlock.addEventListener('mousedown', (e) => {
            // Prevenir drag se o clique for em algo que não seja o próprio bloco diretamente (ex: scrollbar interna se tiver)
            if (e.target === textBlock) startDrag(e, textBlock, iframeDoc);
        });
        textBlock.addEventListener('click', (e) => {
            handleTextBlockClick(e);
            if (typeof notifySelectionChanged === 'function') {
                 notifySelectionChanged();
            }
        });
        textBlock.addEventListener('dblclick', (e) => {
            if (selectedTextBlockElement === textBlock) {
                 removeTextHighlight();
                 if (typeof notifySelectionChanged === 'function') {
                      notifySelectionChanged();
                 }
            }
            isEditing = true;
            currentTextBlock = textBlock;
            textBlock.style.cursor = 'text';
            textBlock.style.userSelect = 'text';
            textBlock.style.border = '1px solid blue'; 
            textBlock.focus();
            console.log(`LOG (TextBlockMgr): Entrando modo edição para [${blockId}]`);
            // Selecionar todo o texto ao entrar em modo de edição por dblclick
            const selection = iframeDoc.getSelection();
            const range = iframeDoc.createRange();
            range.selectNodeContents(textBlock);
            selection.removeAllRanges();
            selection.addRange(range);
            e.stopPropagation();
        });
        textBlock.addEventListener('blur', (e) => {
            if (isEditing && e.target === currentTextBlock) {
                const newContent = e.target.textContent;
                const currentBlockId = e.target.id;
                if (textBlockAdjustments[currentBlockId]) {
                    textBlockAdjustments[currentBlockId].content = newContent;
                    // Salvar outros estilos que poderiam ser editados diretamente no contentEditable (menos comum)
                    console.log(`LOG (TextBlockMgr): Conteúdo atualizado para [${currentBlockId}]: "${newContent}"`);
                }
                e.target.style.cursor = 'move';
                e.target.style.userSelect = 'none';
                e.target.style.border = textBlockAdjustments[currentBlockId]?.border || '1px dashed gray'; // Restaurar borda original
                isEditing = false;
                currentTextBlock = null;
                console.log(`LOG (TextBlockMgr): Saindo modo edição para [${currentBlockId}]`);
            }
        });
        return textBlock;
    }

    function _clearAllTextBlocksFromUI() {
        const iframeDoc = iframeUtils.getDoc();
        if (!iframeDoc || !iframeDoc.body) return;
        const existingBlocks = iframeDoc.body.querySelectorAll('div[id^="text-block-"]');
        existingBlocks.forEach(block => {
            // Adicionar verificação se o bloco é gerenciado por este manager, se necessário
            // (ex: block.classList.contains('managed-text-block'))
            block.remove();
        });
        console.log("LOG (TextBlockMgr): Todos os blocos de texto da UI foram removidos.");
    }

    function _renderAllTextBlocksFromData() {
        console.log("LOG (TextBlockMgr): _renderAllTextBlocksFromData() INICIADA. Estado atual de textBlockAdjustments:", JSON.parse(JSON.stringify(textBlockAdjustments)));
        _clearAllTextBlocksFromUI();
        const iframeDoc = iframeUtils.getDoc();
        if (!iframeDoc || !iframeDoc.body) {
            console.error("ERROR (TextBlockMgr): Iframe doc ou body não encontrado em _renderAllTextBlocksFromData.");
            return;
        }
         // Garante que o body do iframe seja posicionável
        if (window.getComputedStyle(iframeDoc.body).position === 'static') {
            iframeDoc.body.style.position = 'relative';
        }

        let maxId = 0;
        if (Object.keys(textBlockAdjustments).length === 0) {
            console.log("LOG (TextBlockMgr): textBlockAdjustments está vazio. Nenhum bloco para renderizar.");
        }
        for (const blockId in textBlockAdjustments) {
            if (textBlockAdjustments.hasOwnProperty(blockId)) {
                const blockData = textBlockAdjustments[blockId];
                console.log(`LOG (TextBlockMgr): Tentando renderizar bloco ID: ${blockId}, Dados:`, JSON.parse(JSON.stringify(blockData)));
                const textBlockElement = _createTextElement(blockId, blockData);
                if (textBlockElement) {
                    iframeDoc.body.appendChild(textBlockElement);
                    console.log(`LOG (TextBlockMgr): Bloco de texto [${blockId}] recriado a partir dos dados.`);
                    const idNum = parseInt(blockId.split('-')[2]);
                    if (!isNaN(idNum) && idNum > maxId) {
                        maxId = idNum;
                    }
                } else {
                    console.warn(`WARN (TextBlockMgr): _createTextElement retornou null para o bloco ID: ${blockId}`);
                }
            }
        }
        textBlockCounter = maxId; 
        console.log(`LOG (TextBlockMgr): _renderAllTextBlocksFromData() CONCLUÍDA. Próximo ID: ${textBlockCounter + 1}`);
    }

    // --- Função Pública para Adicionar Bloco (Modificada para usar _createTextElement) ---
    function addDraggableTextBlock() {
        const iframeDoc = iframeUtils.getDoc();
        if (!iframeDoc || !iframeDoc.body) return;
        if (window.getComputedStyle(iframeDoc.body).position === 'static') {
            iframeDoc.body.style.position = 'relative';
             console.log("LOG (TextBlockMgr): Definido position: relative para body do iframe ao adicionar texto");
        }
        textBlockCounter++;
        const blockId = `text-block-${textBlockCounter}`;
        const defaultData = {
            content: "Inovação vs Manutenção",
            top: '10px',
            left: '10px',
            padding: '5px',
            border: '1px dashed gray',
            backgroundColor: 'rgba(255, 255, 255, 0.8)',
            zIndex: '10'
            // Outros estilos padrão podem ser adicionados aqui
        };
        textBlockAdjustments[blockId] = { ...defaultData }; // Salva os dados padrão imediatamente

        const textBlockElement = _createTextElement(blockId, defaultData);
        if (textBlockElement) {
            iframeDoc.body.appendChild(textBlockElement);
            console.log(`LOG (TextBlockMgr): Bloco de texto adicionado com ID: ${blockId}`);
            // Selecionar o novo bloco automaticamente
            handleTextBlockClick({ currentTarget: textBlockElement, stopPropagation: () => {} });
            if (typeof notifySelectionChanged === 'function') {
                notifySelectionChanged();
            }
        }
    }

    // --- Função Pública para Obter Ajustes ---
    function getTextBlockAdjustments() {
        const adjustmentsToReturn = JSON.parse(JSON.stringify(textBlockAdjustments));
        console.log("LOG (TextBlockMgr): getTextBlockAdjustments() chamado. Retornando:", adjustmentsToReturn);
        return adjustmentsToReturn;
    }

    // --- Função Pública para verificar seleção ---
    function getSelectedTextBlock() {
        return selectedTextBlockElement;
    }

    // --- Função de Inicialização ---
    function init() {
         // Não precisa mais do botão, apenas injeta estilos e listener do body
         const iframeDoc = iframeUtils.getDoc();
         if (!iframeDoc) return;

         // Injeta estilo de highlight para texto
         if (!iframeDoc.getElementById('text-highlight-style')) {
             let styleTag = iframeDoc.createElement('style');
             styleTag.id = 'text-highlight-style';
             styleTag.textContent = `
                .${highlightClassName} {
                     border: 2px solid green !important;
                     box-shadow: 0 0 5px rgba(0, 128, 0, 0.5);
                }
             `;
             if (iframeDoc.head) iframeDoc.head.appendChild(styleTag);
             else console.warn("Iframe head não encontrado para text highlight style.");
         }

         // Deseleciona texto ao clicar no fundo do iframe
         iframeDoc.body.addEventListener('click', (e) => {
            if (e.target === iframeDoc.body) {
                removeTextHighlight();
                if (typeof notifySelectionChanged === 'function') {
                    notifySelectionChanged();
                }
            }
         });
    }

    // Retorna o objeto público
    return {
        init: init,
        addDraggableTextBlock: addDraggableTextBlock,
        getTextBlockAdjustments: getTextBlockAdjustments,
        setInternalTextBlockAdjustments: function(newData) {
            console.log("LOG (TextBlockMgr): setInternalTextBlockAdjustments INICIADA com newData:", JSON.parse(JSON.stringify(newData)));
            textBlockAdjustments = newData || {};
            console.log("LOG (TextBlockMgr): textBlockAdjustments DEPOIS da atribuição em setInternal:", JSON.parse(JSON.stringify(textBlockAdjustments)));
        },
        rebuildTextBlocksUIFromCurrentData: function() {
            console.log("LOG (TextBlockMgr): Chamada para rebuildTextBlocksUIFromCurrentData().");
            _renderAllTextBlocksFromData();
        },
        deleteSelectedTextBlock: deleteSelectedTextBlock,
        getSelectedTextBlock: getSelectedTextBlock,
        removeTextHighlight: removeTextHighlight,
        deselectActiveTextBlock: removeTextHighlight
    };
})(); 

// EXPOR O MANAGER GLOBALMENTE
window.textBlockManager = textBlockManager;

// ============== EXPOSIÇÃO GLOBAL PARA SALVAR/CARREGAR ESTADO (REVISADO) ================

/**
 * Retorna o objeto contendo todos os ajustes de blocos de texto,
 * delegando para a função exposta pelo textBlockManager.
 */
window.getTextBlockAdjustments = function() {
    if (typeof textBlockManager !== 'undefined' && typeof textBlockManager.getTextBlockAdjustments === 'function') {
        return textBlockManager.getTextBlockAdjustments();
    }
    console.warn(`textBlockManager ou textBlockManager.getTextBlockAdjustments não está definido. Retornando {}.`);
    return {}; 
};

/**
 * Define o objeto de ajustes de blocos de texto,
 * delegando para uma nova função no textBlockManager.
 * @param {Object} newData O novo objeto de ajustes para os blocos de texto.
 */
window.setTextBlockAdjustments = function(newData) {
    if (typeof textBlockManager !== 'undefined' && typeof textBlockManager.setInternalTextBlockAdjustments === 'function') {
        textBlockManager.setInternalTextBlockAdjustments(newData || {});
    } else {
        console.warn(`textBlockManager ou textBlockManager.setInternalTextBlockAdjustments não está definido.`);
    }
}; 