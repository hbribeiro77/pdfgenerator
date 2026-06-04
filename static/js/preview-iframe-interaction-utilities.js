// NOTE: Este script assume que a constante 'iframe' está definida globalmente
//       no escopo onde ele é carregado (provavelmente em preview_logic.js ou no HTML).
//       Também assume que imagePaths e handleImageClick (ou similar) serão passados
//       para as funções que precisam deles.

const iframeUtils = (() => {
    function getDoc() {
        try {
            return iframe && iframe.contentDocument ? iframe.contentDocument : iframe.contentWindow.document;
        } catch (e) {
            console.error("Erro ao acessar documento do iframe:", e);
            return null;
        }
    }

    // Função auxiliar para obter uma chave de path de uma URL completa (simplificada)
    // Usada por createImageElement para determinar a chave nos imageAdjustments
    function getPathKeyFromSrc(src, isNew, fileRefName, isPotentiallySessionImage = false, serverPathIfSession = null) {
        if (isNew) { // Novas imagens (DataURL)
            return fileRefName;
        }
        if (isPotentiallySessionImage && serverPathIfSession) { // Imagens de sessão já carregadas
            // O serverPathIfSession JÁ É a chave que queremos (ex: 'report_session_images/img.png')
            // No contexto de obter a chave de um SRC, o serverPathIfSession é o que vem DEPOIS de /serve_session_image/
            // E também é o que está em imageAdjustments[key].server_path
            // Portanto, se estamos aqui porque o src era /serve_session_image/ALGUMA_COISA,
            // e ALGUMA_COISA é o serverPathIfSession, então ele é a chave.
            return serverPathIfSession;
        }
        if (!src || src.startsWith('data:')) return null; // Ignora DataURLs aqui se não for nova

        try {
            const url = new URL(src, window.location.origin);
            const pathSegments = url.pathname.split('/');

            // Se for uma imagem original do template (ex: /generated_files/report_images/my_image.png)
            if (pathSegments.length > 2 && pathSegments[1] === 'generated_files') {
                return pathSegments.slice(2).join('/'); // Chave: 'report_images/my_image.png'
            }
            
            // Se for uma imagem de sessão sendo servida (ex: /serve_session_image/report_session_images/my_image.png)
            // Este é o caso onde src é a URL completa da imagem de sessão.
            // A chave que queremos é a parte DEPOIS de '/serve_session_image/'
            if (pathSegments.length > 2 && pathSegments[1] === 'serve_session_image') {
                return pathSegments.slice(2).join('/'); // Chave: 'report_session_images/my_image.png'
            }

            console.warn(`iframeUtils: getPathKeyFromSrc - Padrão de src não reconhecido para obter chave: ${src}`);
            return url.pathname; // Fallback, menos ideal
        } catch (e) {
            console.warn("iframeUtils: Não foi possível parsear URL para obter path key:", src, e);
            return null;
        }
    }

    // Modificada para aceitar imageAdjustments e aplicá-los
    // srcOrKey: pode ser um src real (DataURL, /generated_files/...), ou uma CHAVE para uma imagem de sessão.
    // fileRefName: nome original do arquivo (para novas imagens ou como fallback de chave)
    function createImageElement(srcOrKey, alt, clickHandler, doc, isNew = false, fileRefName = null, currentImageAdjustments = {}) {
        const img = doc.createElement('img');
        let finalSrc;
        let keyToUseForAdjustments;
        let isSessionImage = false;
        let sessionServerPath = null; // O path relativo DENTRO de PROJECT_DATA_FOLDER

        // Primeiro, verifica se srcOrKey é uma chave para uma imagem de sessão existente em currentImageAdjustments
        if (typeof srcOrKey === 'string' && currentImageAdjustments && currentImageAdjustments[srcOrKey] && currentImageAdjustments[srcOrKey].is_session_image && currentImageAdjustments[srcOrKey].server_path) {
            const sessionAdjustment = currentImageAdjustments[srcOrKey];
            isSessionImage = true;
            sessionServerPath = sessionAdjustment.server_path; // ex: "NOMEDORELATORIO_session_images/nome_da_imagem.png"
            finalSrc = `/serve_session_image/${sessionServerPath}`; // Monta a URL para o endpoint Flask
            keyToUseForAdjustments = srcOrKey; // A própria chave que foi passada (srcOrKey)
            img.dataset.isSessionImage = "true";
            img.dataset.serverPath = sessionServerPath; // Armazena o server_path original
            img.dataset.fileRefName = keyToUseForAdjustments; // Garante que a chave de ajuste seja armazenada como fileRefName
            console.log(`LOG (iframeUtils - createImageElement): Imagem de SESSÃO via CHAVE [${keyToUseForAdjustments}]. Src final: ${finalSrc}`);
        } else if (isNew && fileRefName && typeof srcOrKey === 'string' && srcOrKey.startsWith('data:')) {
            // Nova imagem (DataURL), srcOrKey é o DataURL. fileRefName é a chave.
            finalSrc = srcOrKey;
            keyToUseForAdjustments = fileRefName;
            img.dataset.fileRefName = fileRefName; // Para referência
            console.log(`LOG (iframeUtils - createImageElement): Imagem NOVA (DataURL). Chave [${keyToUseForAdjustments}].`);
        } else if (typeof srcOrKey === 'string' && !isNew && !isSessionImage) {
            // Imagem original do template, srcOrKey é o src completo (ex: /generated_files/...)
            // Não deve ser uma imagem de sessão que não foi encontrada pela chave acima.
            finalSrc = srcOrKey;
            keyToUseForAdjustments = getPathKeyFromSrc(finalSrc, false, fileRefName); // fileRefName pode ser o relativePath aqui
            console.log(`LOG (iframeUtils - createImageElement): Imagem ORIGINAL do template. Src: ${finalSrc}, Chave extraída: [${keyToUseForAdjustments}].`);
        } else {
            console.error("LOG (iframeUtils - createImageElement): Condição de entrada inesperada ou inválida para srcOrKey/tipo. srcOrKey:", srcOrKey, "isNew:", isNew, "fileRefName:", fileRefName);
            // Define um src placeholder ou quebra? Por ora, define um src que provavelmente falhará
            finalSrc = "about:blank#errorCreatingImage";
            keyToUseForAdjustments = fileRefName || (typeof srcOrKey === 'string' ? srcOrKey.substring(0,50) : "unknown_key");
        }

        img.src = finalSrc;
        img.alt = alt || (isNew ? fileRefName : (isSessionImage ? sessionServerPath : (keyToUseForAdjustments || 'Imagem do relatório')));
        img.addEventListener('click', clickHandler);
        
        // Aplica ajustes de estilo (posição, tamanho)
        if (keyToUseForAdjustments && currentImageAdjustments && currentImageAdjustments[keyToUseForAdjustments]) {
            const adjustments = currentImageAdjustments[keyToUseForAdjustments];
            console.log(`LOG (iframeUtils - createImageElement): Aplicando ajustes para imagem [${keyToUseForAdjustments}]:`, adjustments);
            img.style.position = 'relative'; 
            if (adjustments.top) img.style.top = adjustments.top;
            if (adjustments.left) img.style.left = adjustments.left;
            if (adjustments.width) img.style.width = adjustments.width;
            // Adicionar outros ajustes se houver (ex: height, zIndex)
        } else {
            // Aplica padrões se não houver ajustes específicos
            img.style.position = 'relative';
            img.style.top = '0px';
            img.style.left = '0px';
            console.log(`LOG (iframeUtils - createImageElement): Sem ajustes encontrados ou chave inválida [${keyToUseForAdjustments}] para src [${finalSrc.substring(0,100)}...]. Aplicando padrões.`);
        }
        return img;
    }

    // Modificada para aceitar e passar currentImageAdjustments
    function populateGraphArea(originalImagePaths, newlyAddedFileObjects, clickHandler, currentImageAdjustments = {}) {
        const doc = getDoc();
        if (!doc) return;
        const graphArea = doc.querySelector('.graph-area');
        if (!graphArea) {
            console.error("LOG (iframeUtils): Container .graph-area não encontrado.");
            return;
        }
        graphArea.innerHTML = ''; 
        if (window.getComputedStyle(graphArea).position === 'static') {
            graphArea.style.position = 'relative';
            console.log("LOG (iframeUtils): Definido position: relative para .graph-area");
        }

        console.log("LOG (iframeUtils): Populando .graph-area com imagens originais:", originalImagePaths);
        originalImagePaths.forEach(relativePath => {
            // relativePath é algo como 'report_name_images/image.jpg'
            const fullSrc = `/generated_files/${relativePath}`;
            // A chave para imageAdjustments é o próprio relativePath
            const img = createImageElement(fullSrc, `Imagem: ${relativePath}`, clickHandler, doc, false, relativePath, currentImageAdjustments);
            graphArea.appendChild(img);
            // Tornar a imagem arrastável e redimensionável
            // if (window.makeDraggableAndResizable) { // Comentado pois a funcionalidade foi removida
            //     window.makeDraggableAndResizable(img, doc, true, window.imageAdjustments, relativePath);
            // }
        });

        console.log("LOG (iframeUtils): Populando .graph-area com novas imagens (File objects):", newlyAddedFileObjects);
        newlyAddedFileObjects.forEach(fileObj => {
            const reader = new FileReader();
            reader.onload = (e) => {
                // Para novas imagens, a chave em imageAdjustments é fileObj.name
                const img = createImageElement(e.target.result, `Nova: ${fileObj.name}`, clickHandler, doc, true, fileObj.name, currentImageAdjustments);
                graphArea.appendChild(img);
                // Tornar a imagem arrastável e redimensionável
                // if (window.makeDraggableAndResizable) { // Comentado pois a funcionalidade foi removida
                //     window.makeDraggableAndResizable(img, doc, true, window.imageAdjustments, fileObj.name);
                // }
            };
            reader.readAsDataURL(fileObj);
        });
    }

    // Modificada para aceitar e passar currentImageAdjustments
    function addPreviewForNewFile(file, graphArea, doc, clickHandler, currentImageAdjustments = {}) {
        if (!file.type.startsWith('image/')) return;
        const reader = new FileReader();
        reader.onload = function(e) {
            // Para novas imagens, a chave em imageAdjustments é file.name
            const imgElement = createImageElement(e.target.result, file.name, clickHandler, doc, true, file.name, currentImageAdjustments);
            graphArea.appendChild(imgElement);
            // Tornar a imagem arrastável e redimensionável
            // if (window.makeDraggableAndResizable) { // Comentado pois a funcionalidade foi removida
            //     window.makeDraggableAndResizable(imgElement, doc, true, window.imageAdjustments, file.name);
            // }
        };
        reader.readAsDataURL(file);
    }

    function injectHighlightStyle(className) {
        const doc = getDoc();
        if (!doc || !doc.head) return;
        const styleId = 'image-highlight-style';
        if (doc.getElementById(styleId)) return;
        const styleElement = doc.createElement('style');
        styleElement.id = styleId;
        styleElement.textContent = `
            .${className} {
                outline: 3px solid #007bff !important;
                outline-offset: 2px;
                box-shadow: 0 0 8px rgba(0,123,255,0.5);
            }
        `;
        doc.head.appendChild(styleElement);
    }

    // <<< NOVA FUNÇÃO para (re)gerar a tag de estilo para fontes customizadas >>>
    function regenerateStyleTag(stylesObject) {
        const doc = getDoc();
        if (!doc || !doc.head) {
            console.error("iframeUtils: Documento do iframe ou head não encontrado para regenerateStyleTag.");
            return;
        }

        const styleId = 'custom-font-styles';
        let styleElement = doc.getElementById(styleId);

        if (!styleElement) {
            styleElement = doc.createElement('style');
            styleElement.id = styleId;
            doc.head.appendChild(styleElement);
            console.log("iframeUtils: Tag <style id='custom-font-styles'> criada no iframe.");
        }

        let cssString = "";
        for (const selector in stylesObject) {
            if (Object.prototype.hasOwnProperty.call(stylesObject, selector) && stylesObject[selector]) {
                // Adiciona !important para garantir que o estilo do usuário tenha precedência
                cssString += `${selector} { font-size: ${stylesObject[selector]} !important; }\n`;
            }
        }

        if (styleElement.textContent !== cssString) {
            styleElement.textContent = cssString;
            console.log("iframeUtils: Estilos de fonte customizados atualizados no iframe:", stylesObject);
        } else {
            // console.log("iframeUtils: Estilos de fonte customizados não precisaram de atualização.");
        }
    }

    return {
        getDoc,
        populateGraphArea,
        addPreviewForNewFile,
        injectHighlightStyle,
        regenerateStyleTag, // <<< EXPOR A NOVA FUNÇÃO
        createImageElement // Exposta para fins de teste ou se for útil externamente
    };
})(); 