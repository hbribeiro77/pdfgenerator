/**
 * Clique no preview → número da linha no Markdown (portado de Transcribrothers).
 */
(function (global) {
    function normalizarTextoComparacao(texto) {
        return texto
            .normalize('NFD')
            .replace(/\p{M}/gu, '')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
    }

    function limparMarcacaoInline(texto) {
        return texto
            .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/`([^`]+)`/g, '$1')
            .replace(/\*\*([^*]+)\*\*/g, '$1')
            .replace(/\*([^*]+)\*/g, '$1')
            .replace(/__([^_]+)__/g, '$1')
            .replace(/_([^_]+)_/g, '$1')
            .replace(/<[^>]+>/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function extrairTextoBuscaAPartirLinhaMarkdown(linhaBruta) {
        const trim = linhaBruta.trim();
        if (!trim) return null;
        if (/^```/.test(trim)) return null;
        if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(trim)) return null;

        const heading = trim.match(/^#{1,6}\s+(.+)$/);
        if (heading) return limparMarcacaoInline(heading[1]);

        const citacao = trim.match(/^>\s?(.*)$/);
        if (citacao) return limparMarcacaoInline(citacao[1]);

        const itemLista = trim.match(/^(?:[-*+]|\d+\.)\s+(.+)$/);
        if (itemLista) return limparMarcacaoInline(itemLista[1]);

        const imagem = trim.match(/^!\[([^\]]*)\]/);
        if (imagem) {
            const alt = imagem[1]?.trim();
            if (alt) return alt;
            return null;
        }

        if (/^\[IMAGEM EMBUTIDA/i.test(trim)) return trim;

        if (/^\|/.test(trim)) {
            const celulas = trim
                .split('|')
                .map((c) => c.trim())
                .filter((c) => c && !/^[-:]+$/.test(c));
            if (celulas.length > 0) return limparMarcacaoInline(celulas[0]);
            return null;
        }

        return limparMarcacaoInline(trim);
    }

    function obterTrechoTextoNoPontoClique(clientX, clientY) {
        const doc = document;
        let no = null;
        let offset = 0;

        if (typeof doc.caretRangeFromPoint === 'function') {
            const range = doc.caretRangeFromPoint(clientX, clientY);
            if (range) {
                no = range.startContainer;
                offset = range.startOffset;
            }
        } else {
            const pos = doc.caretPositionFromPoint?.(clientX, clientY);
            if (pos) {
                no = pos.offsetNode;
                offset = pos.offset;
            }
        }

        if (!no) return null;

        if (no.nodeType === Node.TEXT_NODE) {
            const texto = no.textContent ?? '';
            const inicio = Math.max(0, offset - 48);
            const fim = Math.min(texto.length, offset + 48);
            const trecho = texto.slice(inicio, fim).trim();
            return trecho.length >= 3 ? trecho : null;
        }

        if (no instanceof HTMLElement) {
            const texto = (no.innerText ?? '').trim();
            return texto.length >= 3 ? texto.slice(0, 120) : null;
        }

        return null;
    }

    function localizarNumeroLinhaPorTrechoTextoPreview(markdown, trechoPreview) {
        const alvo = normalizarTextoComparacao(trechoPreview);
        if (alvo.length < 3) return null;

        const linhas = markdown.replace(/\r\n/g, '\n').split('\n');
        let melhor = null;

        for (let indice = 0; indice < linhas.length; indice += 1) {
            const linhaBruta = linhas[indice];
            const textoLinha =
                extrairTextoBuscaAPartirLinhaMarkdown(linhaBruta) ?? linhaBruta.trim();
            const normLinha = normalizarTextoComparacao(textoLinha);
            if (!normLinha) continue;

            if (normLinha === alvo) return indice + 1;

            if (normLinha.includes(alvo) || alvo.includes(normLinha)) {
                const pontuacao =
                    Math.min(normLinha.length, alvo.length) / Math.max(normLinha.length, alvo.length, 1);
                if (!melhor || pontuacao > melhor.pontuacao) {
                    melhor = { numeroLinha: indice + 1, pontuacao };
                }
            }
        }

        return melhor?.numeroLinha ?? null;
    }

    const SELETOR_BLOCO_PREVIEW =
        'h1,h2,h3,h4,h5,h6,p,li,blockquote,td,th,pre,code,figcaption,.tb-modal-md-edit-bloco-wrap';

    function obterNumeroLinhaMarkdownAPartirCliquePreview(
        alvo,
        containerPreview,
        markdown,
        secoesH2,
        coordenadasClique,
    ) {
        if (coordenadasClique) {
            const trechoNoPonto = obterTrechoTextoNoPontoClique(
                coordenadasClique.clientX,
                coordenadasClique.clientY,
            );
            if (trechoNoPonto) {
                const linhaPorTrecho = localizarNumeroLinhaPorTrechoTextoPreview(markdown, trechoNoPonto);
                if (linhaPorTrecho != null) return linhaPorTrecho;
            }
        }

        const comAncora = alvo.closest('[data-tb-linha-inicio]');
        if (comAncora) {
            const numero = Number.parseInt(comAncora.getAttribute('data-tb-linha-inicio') ?? '', 10);
            if (numero > 0) return numero;
        }

        const comIdLinha = alvo.closest('[id^="tb-md-linha-"]');
        if (comIdLinha?.id) {
            const correspondencia = comIdLinha.id.match(/^tb-md-linha-(\d+)$/);
            if (correspondencia) return Number.parseInt(correspondencia[1], 10);
        }

        const headingSecao = alvo.closest('h2[id],h3[id]');
        if (headingSecao?.id) {
            const secao = secoesH2.find((s) => s.slugIdAncoraPreview === headingSecao.id);
            if (secao) return secao.numeroLinha;
        }

        const bloco = alvo.closest(SELETOR_BLOCO_PREVIEW);
        if (bloco) {
            const primeiraLinha = (bloco.innerText ?? '').trim().split(/\n/)[0]?.trim() ?? '';
            if (primeiraLinha) {
                const linha = localizarNumeroLinhaPorTrechoTextoPreview(
                    markdown,
                    primeiraLinha.slice(0, 160),
                );
                if (linha != null) return linha;
            }
        }

        if (alvo instanceof HTMLImageElement && alvo.alt) {
            const linhaImagem = localizarNumeroLinhaPorTrechoTextoPreview(markdown, alvo.alt);
            if (linhaImagem != null) return linhaImagem;
        }

        const proporcao =
            containerPreview.scrollHeight > 0
                ? (alvo.getBoundingClientRect().top -
                      containerPreview.getBoundingClientRect().top +
                      containerPreview.scrollTop) /
                  containerPreview.scrollHeight
                : 0;

        const linhas = markdown.replace(/\r\n/g, '\n').split('\n');
        return Math.max(
            1,
            Math.min(linhas.length, Math.round(proporcao * Math.max(linhas.length - 1, 0)) + 1),
        );
    }

    const SELETOR_ELEMENTOS_BUSCA_TEXTO_PREVIEW =
        'h1,h2,h3,h4,h5,h6,p,li,blockquote,td,th,pre,code,figcaption,.tb-modal-md-edit-bloco-wrap';

    function obterTopoPxMarcadorRelativoEnvoltorioParaTrechoTextoNoElemento(
        envoltorio,
        elemento,
        textoBusca,
    ) {
        const busca = textoBusca.trim();
        if (!busca) return null;
        const buscaLower = busca.toLowerCase();
        const envRect = envoltorio.getBoundingClientRect();
        const walker = document.createTreeWalker(elemento, NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
            const content = node.textContent ?? '';
            const idx = content.toLowerCase().indexOf(buscaLower);
            if (idx < 0) continue;
            const range = document.createRange();
            range.setStart(node, idx);
            range.setEnd(node, Math.min(content.length, idx + busca.length));
            const rect = range.getBoundingClientRect();
            if (rect.height === 0 && rect.width === 0) continue;
            return rect.top - envRect.top;
        }
        return elemento.getBoundingClientRect().top - envRect.top;
    }

    function localizarTopoTrechoTextoEmQualquerNoPreview(containerPreview, envoltorioScroll, textoBusca) {
        const buscaLower = textoBusca.toLowerCase();
        const envRect = envoltorioScroll.getBoundingClientRect();
        const walker = document.createTreeWalker(containerPreview, NodeFilter.SHOW_TEXT);
        let node;
        let melhor = null;
        while ((node = walker.nextNode())) {
            const content = node.textContent ?? '';
            const idx = content.toLowerCase().indexOf(buscaLower);
            if (idx < 0) continue;
            const pai =
                node.parentElement?.closest(SELETOR_ELEMENTOS_BUSCA_TEXTO_PREVIEW) ??
                node.parentElement;
            if (!pai) continue;
            const range = document.createRange();
            range.setStart(node, idx);
            range.setEnd(node, Math.min(content.length, idx + textoBusca.length));
            const rect = range.getBoundingClientRect();
            const topoPx = rect.top - envRect.top;
            const offsetTop = pai.offsetTop;
            if (!melhor || offsetTop < melhor.offsetTop || (offsetTop === melhor.offsetTop && topoPx < melhor.topoPx)) {
                melhor = { elemento: pai, topoPx, offsetTop };
            }
        }
        return melhor;
    }

    function localizarTrechoPreviewMarkdownPorTextoLinha(
        containerPreview,
        envoltorioScroll,
        textoBusca,
        opcoes,
    ) {
        const busca = textoBusca.trim();
        if (busca.length < 2) return null;

        const alvo = normalizarTextoComparacao(busca);
        const candidatos = [];

        containerPreview.querySelectorAll(SELETOR_ELEMENTOS_BUSCA_TEXTO_PREVIEW).forEach((no) => {
            if (!(no instanceof HTMLElement)) return;
            const textoElemento = normalizarTextoComparacao(no.innerText ?? '');
            if (!textoElemento) return;
            if (textoElemento === alvo || textoElemento.includes(alvo)) candidatos.push(no);
        });

        if (candidatos.length === 0) {
            const topoTrecho = localizarTopoTrechoTextoEmQualquerNoPreview(
                containerPreview,
                envoltorioScroll,
                busca,
            );
            if (topoTrecho == null) return null;
            return { elemento: topoTrecho.elemento, topoPxRelativoEnvoltorio: topoTrecho.topoPx };
        }

        const exatos = candidatos.filter(
            (el) => normalizarTextoComparacao(el.innerText ?? '') === alvo,
        );
        let pool = exatos.length > 0 ? exatos : candidatos;

        const headingsNoPool = pool.filter((el) => /^H[1-6]$/i.test(el.tagName));
        if (headingsNoPool.length > 0) {
            const headingPreferido =
                headingsNoPool.find(
                    (el) => normalizarTextoComparacao(el.innerText ?? '') === alvo,
                ) ?? headingsNoPool[0];
            pool = [headingPreferido];
        }

        const totalLinhas = opcoes?.totalLinhasDocumento ?? 1;
        const numeroLinha = opcoes?.numeroLinhaReferencia ?? 1;
        const proporcaoDocumento = totalLinhas <= 1 ? 0 : (numeroLinha - 1) / (totalLinhas - 1);
        const alvoScrollAproximado = proporcaoDocumento * containerPreview.scrollHeight;

        const elementoEscolhido = pool
            .map((el) => ({
                el,
                distanciaScroll: Math.abs(el.offsetTop - alvoScrollAproximado),
                tamanhoTexto: (el.innerText ?? '').length,
            }))
            .sort((a, b) => {
                if (a.distanciaScroll !== b.distanciaScroll) return a.distanciaScroll - b.distanciaScroll;
                return a.tamanhoTexto - b.tamanhoTexto;
            })[0]?.el;

        if (!elementoEscolhido) return null;

        const topoPx =
            obterTopoPxMarcadorRelativoEnvoltorioParaTrechoTextoNoElemento(
                envoltorioScroll,
                elementoEscolhido,
                busca,
            ) ??
            elementoEscolhido.getBoundingClientRect().top -
                envoltorioScroll.getBoundingClientRect().top;

        return { elemento: elementoEscolhido, topoPxRelativoEnvoltorio: topoPx };
    }

    global.PdfGeneratorLocalizarLinhaMarkdownPreview = {
        obterNumeroLinhaMarkdownAPartirCliquePreview,
        extrairTextoBuscaAPartirLinhaMarkdown,
        localizarNumeroLinhaPorTrechoTextoPreview,
        localizarTrechoPreviewMarkdownPorTextoLinha,
    };
})(typeof window !== 'undefined' ? window : globalThis);
