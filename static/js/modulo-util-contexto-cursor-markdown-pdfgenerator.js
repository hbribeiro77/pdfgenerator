/**
 * Contexto de cursor / seções no editor Markdown (portado de Transcribrothers).
 */
(function (global) {
    const ROTULOS_TIPO_BLOCO = {
        'titulo-h1': 'Título principal',
        'secao-h2': 'Seção ##',
        'subsecao-h3': 'Subseção ###',
        'heading-outro': 'Título',
        imagem: 'Imagem',
        lista: 'Lista',
        codigo: 'Código',
        citacao: 'Citação',
        separador: 'Separador',
        tabela: 'Tabela',
        paragrafo: 'Parágrafo',
        outro: 'Bloco',
    };

    function contarNumeroLinhaAPartirOffset(texto, offsetCaracteres) {
        const limite = Math.max(0, Math.min(offsetCaracteres, texto.length));
        let linhas = 1;
        for (let i = 0; i < limite; i += 1) {
            if (texto[i] === '\n') linhas += 1;
        }
        return linhas;
    }

    function gerarSlugIdAncora(titulo) {
        const normalizado = titulo
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9\s-]/g, '')
            .replace(/\s+/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-+|-+$/g, '');
        return normalizado || 'secao';
    }

    function linhaMarkdownIniciaNovoBlocoAposParagrafo(trim) {
        if (!trim) return true;
        if (/^```/.test(trim)) return true;
        if (/^#{1,6}\s/.test(trim)) return true;
        if (/^>\s?/.test(trim)) return true;
        if (/^!\[/.test(trim) || /^<img\s/i.test(trim)) return true;
        if (/^[-*+]\s+/.test(trim) || /^\d+\.\s+/.test(trim)) return true;
        if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(trim)) return true;
        if (/^\|/.test(trim)) return true;
        return false;
    }

    function listarAncorasBlocoMarkdownEmOrdemDocumento(markdown) {
        const linhas = markdown.replace(/\r\n/g, '\n').split('\n');
        const ancoras = [];
        let dentroBlocoCodigo = false;
        let dentroBlockquote = false;

        for (let indice = 0; indice < linhas.length; indice += 1) {
            const numeroLinha = indice + 1;
            const linha = linhas[indice];
            const trim = linha.trim();

            if (/^```/.test(trim)) {
                if (!dentroBlocoCodigo) ancoras.push({ numeroLinha, tipo: 'codigo' });
                dentroBlocoCodigo = !dentroBlocoCodigo;
                continue;
            }
            if (dentroBlocoCodigo) continue;

            if (/^>\s?/.test(trim)) {
                if (!dentroBlockquote) ancoras.push({ numeroLinha, tipo: 'citacao' });
                dentroBlockquote = true;
                continue;
            }
            dentroBlockquote = false;

            if (!trim) continue;

            if (/^#{1,6}\s/.test(trim)) {
                ancoras.push({ numeroLinha, tipo: descreverTipoBlocoNaLinha(trim) });
                continue;
            }
            if (/^!\[/.test(trim) || /^<img\s/i.test(trim) || /^\[IMAGEM EMBUTIDA/i.test(trim)) {
                ancoras.push({ numeroLinha, tipo: 'imagem' });
                continue;
            }
            if (/^[-*+]\s+/.test(trim) || /^\d+\.\s+/.test(trim)) {
                ancoras.push({ numeroLinha, tipo: 'lista' });
                continue;
            }
            if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(trim)) {
                ancoras.push({ numeroLinha, tipo: 'separador' });
                continue;
            }
            if (/^\|/.test(trim)) {
                ancoras.push({ numeroLinha, tipo: 'tabela' });
                continue;
            }

            const trimAnterior = indice > 0 ? (linhas[indice - 1] ?? '').trim() : '';
            const inicioNovoParagrafo =
                indice === 0 ||
                !trimAnterior ||
                descreverTipoBlocoNaLinha(trimAnterior) !== 'paragrafo';
            if (inicioNovoParagrafo) ancoras.push({ numeroLinha, tipo: 'paragrafo' });
        }

        return ancoras;
    }

    function obterNumeroLinhaBlocoAncoraAtivaNoCursor(markdown, numeroLinhaCursor) {
        const ancoras = listarAncorasBlocoMarkdownEmOrdemDocumento(markdown);
        let ultimaAncora = 1;
        for (const ancora of ancoras) {
            if (ancora.numeroLinha > numeroLinhaCursor) break;
            ultimaAncora = ancora.numeroLinha;
        }
        return ultimaAncora;
    }

    function listarSecoesHeadingParaNavegacao(markdown) {
        const linhas = markdown.replace(/\r\n/g, '\n').split('\n');
        const brutas = [];
        let dentroBlocoCodigo = false;

        for (let indice = 0; indice < linhas.length; indice += 1) {
            const linha = linhas[indice];
            const trim = linha.trim();
            if (/^```/.test(trim)) {
                dentroBlocoCodigo = !dentroBlocoCodigo;
                continue;
            }
            if (dentroBlocoCodigo) continue;

            const match = trim.match(/^(#{2,3})(?!#)\s+(.+)$/);
            if (!match) continue;

            let titulo = match[2].trim();
            while (titulo.endsWith('#')) titulo = titulo.slice(0, -1).trimEnd();
            if (!titulo) continue;
            brutas.push({ titulo, numeroLinha: indice + 1, nivel: match[1].length });
        }

        const contagemSlugBase = new Map();
        return brutas.map(({ titulo, numeroLinha, nivel }) => {
            const slugBase = gerarSlugIdAncora(titulo);
            const ocorrencia = contagemSlugBase.get(slugBase) ?? 0;
            contagemSlugBase.set(slugBase, ocorrencia + 1);
            const slugIdAncoraPreview = ocorrencia === 0 ? slugBase : `${slugBase}-${ocorrencia}`;
            return { titulo, numeroLinha, slugIdAncoraPreview, nivel };
        });
    }

    function listarSecoesHeadingNivel2(markdown) {
        const linhas = markdown.replace(/\r\n/g, '\n').split('\n');
        const brutas = [];
        let dentroBlocoCodigo = false;

        for (let indice = 0; indice < linhas.length; indice += 1) {
            const linha = linhas[indice];
            const trim = linha.trim();
            if (/^```/.test(trim)) {
                dentroBlocoCodigo = !dentroBlocoCodigo;
                continue;
            }
            if (dentroBlocoCodigo) continue;

            const match = trim.match(/^##(?!#)\s+(.+)$/);
            if (!match) continue;

            let titulo = match[1].trim();
            while (titulo.endsWith('#')) {
                titulo = titulo.slice(0, -1).trimEnd();
            }
            if (!titulo) continue;
            brutas.push({ titulo, numeroLinha: indice + 1 });
        }

        const contagemSlugBase = new Map();
        return brutas.map(({ titulo, numeroLinha }) => {
            const slugBase = gerarSlugIdAncora(titulo);
            const ocorrencia = contagemSlugBase.get(slugBase) ?? 0;
            contagemSlugBase.set(slugBase, ocorrencia + 1);
            const slugIdAncoraPreview = ocorrencia === 0 ? slugBase : `${slugBase}-${ocorrencia}`;
            return { titulo, numeroLinha, slugIdAncoraPreview };
        });
    }

    function obterSecaoAtivaNaLinha(secoes, numeroLinha) {
        let ativa = null;
        for (const secao of secoes) {
            if (secao.numeroLinha <= numeroLinha) ativa = secao;
            else break;
        }
        return ativa;
    }

    function descreverTipoBlocoNaLinha(linhaBruta) {
        const trim = linhaBruta.trim();
        if (!trim) return 'outro';
        if (/^```/.test(trim)) return 'codigo';
        if (/^!\[[^\]]*\]\([^)]+\)/.test(trim) || /^<img\s/i.test(trim)) return 'imagem';
        if (/^#{1,6}(?:\s|$)/.test(trim)) {
            const nivel = trim.match(/^#+/)?.[0].length ?? 0;
            if (nivel === 1) return 'titulo-h1';
            if (nivel === 2) return 'secao-h2';
            if (nivel === 3) return 'subsecao-h3';
            return 'heading-outro';
        }
        if (/^[-*+]\s+/.test(trim) || /^\d+\.\s+/.test(trim)) return 'lista';
        if (/^>\s?/.test(trim)) return 'citacao';
        if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(trim)) return 'separador';
        if (/^\|.+\|/.test(trim)) return 'tabela';
        return 'paragrafo';
    }

    function obterLinhaTexto(markdown, numeroLinha) {
        const linhas = markdown.replace(/\r\n/g, '\n').split('\n');
        if (numeroLinha < 1 || numeroLinha > linhas.length) return '';
        return linhas[numeroLinha - 1] ?? '';
    }

    function obterContextoPosicaoEditor(markdown, selectionStart) {
        const numeroLinhaCursor = contarNumeroLinhaAPartirOffset(markdown, selectionStart);
        const linhaAtual = obterLinhaTexto(markdown, numeroLinhaCursor);
        const tipoBlocoAtivo = descreverTipoBlocoNaLinha(linhaAtual);
        const numeroLinhaBlocoAtivo = obterNumeroLinhaBlocoAncoraAtivaNoCursor(markdown, numeroLinhaCursor);
        const secoes = listarSecoesHeadingParaNavegacao(markdown);
        const secaoAtiva = obterSecaoAtivaNaLinha(secoes, numeroLinhaCursor);
        return {
            numeroLinhaCursor,
            numeroLinhaBlocoAtivo,
            tipoBlocoAtivo,
            secaoAtiva,
            rotuloTipoBloco: ROTULOS_TIPO_BLOCO[tipoBlocoAtivo] || 'Bloco',
            rotuloSecao: secaoAtiva
                ? `Seção «${secaoAtiva.titulo}»`
                : 'Antes da primeira seção ## ou ###',
        };
    }

    function injetarAncorasLinhaFonteNoPreviewHtml(previewScrollEl, markdown) {
        const ancoras = listarAncorasBlocoMarkdownEmOrdemDocumento(markdown);
        previewScrollEl
            .querySelectorAll('[data-tb-linha-inicio], [id^="tb-md-linha-"]')
            .forEach((el) => {
                el.removeAttribute('data-tb-linha-inicio');
                el.removeAttribute('data-tb-tipo-bloco');
                if (el.id?.startsWith('tb-md-linha-')) el.removeAttribute('id');
            });

        const seletorCandidatos =
            'h1,h2,h3,h4,h5,h6,p,li,pre,hr,img,blockquote,table';
        const todos = Array.from(previewScrollEl.querySelectorAll(seletorCandidatos));
        const elementosOrdenados = [];

        todos.forEach((el) => {
            if (!(el instanceof HTMLElement)) return;
            const ancestralIncluido = elementosOrdenados.some(
                (existente) => existente !== el && existente.contains(el),
            );
            if (ancestralIncluido) return;
            const descendenteJaIncluido = elementosOrdenados.some(
                (existente) => existente !== el && el.contains(existente),
            );
            if (descendenteJaIncluido) {
                const idx = elementosOrdenados.findIndex((e) => el.contains(e));
                if (idx >= 0) elementosOrdenados.splice(idx, 1);
            }
            elementosOrdenados.push(el);
        });

        let indiceAncora = 0;
        elementosOrdenados.forEach((el) => {
            if (indiceAncora >= ancoras.length) return;
            const ancora = ancoras[indiceAncora];
            el.setAttribute('data-tb-linha-inicio', String(ancora.numeroLinha));
            el.setAttribute('data-tb-tipo-bloco', ancora.tipo);
            if (/^H[1-6]$/i.test(el.tagName)) {
                el.id = `tb-md-linha-${ancora.numeroLinha}`;
            }
            indiceAncora += 1;
        });
    }

    function atribuirIdsSecoesNoPreviewHtml(previewScrollEl, markdown) {
        const secoes = listarSecoesHeadingParaNavegacao(markdown);
        const headings = previewScrollEl.querySelectorAll('h2,h3');
        let indiceHeading = 0;
        secoes.forEach((secao) => {
            while (indiceHeading < headings.length) {
                const heading = headings[indiceHeading];
                indiceHeading += 1;
                const tagNivel = heading.tagName === 'H2' ? 2 : heading.tagName === 'H3' ? 3 : 0;
                if (tagNivel === secao.nivel) {
                    heading.id = secao.slugIdAncoraPreview;
                    break;
                }
            }
        });
        injetarAncorasLinhaFonteNoPreviewHtml(previewScrollEl, markdown);
        return secoes;
    }

    function rolarPreviewParaSecaoAtiva(previewScrollEl, secao) {
        if (!secao) return;
        const alvo = previewScrollEl.querySelector(`#${CSS.escape(secao.slugIdAncoraPreview)}`);
        if (alvo) {
            alvo.scrollIntoView({ block: 'center', behavior: 'smooth' });
            alvo.classList.add('tb-modal-md-edit-bloco-ativo-cursor', 'tb-modal-md-edit-bloco-ativo-cursor--pulso');
            window.setTimeout(() => {
                alvo.classList.remove('tb-modal-md-edit-bloco-ativo-cursor--pulso');
            }, 700);
        }
    }

    global.PdfGeneratorContextoMarkdown = {
        contarNumeroLinhaAPartirOffset,
        listarSecoesHeadingNivel2,
        listarSecoesHeadingParaNavegacao,
        listarAncorasBlocoMarkdownEmOrdemDocumento,
        obterContextoPosicaoEditor,
        atribuirIdsSecoesNoPreviewHtml,
        injetarAncorasLinhaFonteNoPreviewHtml,
        rolarPreviewParaSecaoAtiva,
    };
})(typeof window !== 'undefined' ? window : globalThis);
