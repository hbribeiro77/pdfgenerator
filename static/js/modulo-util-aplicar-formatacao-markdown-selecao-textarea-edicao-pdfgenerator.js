/**
 * Barra de formatação Markdown (portado de Transcribrothers).
 * @see transcribrothers/frontend/src/modulo_util_aplicar_formatacao_markdown_selecao_textarea_edicao_transcribrothers.ts
 */
(function (global) {
    const PLACEHOLDER_TEXTO = 'texto';
    const PLACEHOLDER_URL = 'https://';
    const MODELO_TABELA = '| Coluna 1 | Coluna 2 |\n| --- | --- |\n|  |  |';

    function normalizarQuebras(valor) {
        return valor.replace(/\r\n/g, '\n');
    }

    function obterExtensaoLinhasCompletas(valor, selectionStart, selectionEnd) {
        const inicio = selectionStart <= 0 ? 0 : valor.lastIndexOf('\n', selectionStart - 1) + 1;
        const indiceNovaLinha = valor.indexOf('\n', selectionEnd);
        const fim = indiceNovaLinha === -1 ? valor.length : indiceNovaLinha;
        return { inicio, fim };
    }

    function aplicarEnvolvimentoMarcadores(valor, selectionStart, selectionEnd, antes, depois, placeholder) {
        const selecionado = valor.slice(selectionStart, selectionEnd);
        const comprimentoMarcadores = antes.length + depois.length;

        if (
            selecionado.length >= comprimentoMarcadores &&
            selecionado.startsWith(antes) &&
            selecionado.endsWith(depois)
        ) {
            const nucleo = selecionado.slice(antes.length, selecionado.length - depois.length);
            const novoValor = valor.slice(0, selectionStart) + nucleo + valor.slice(selectionEnd);
            return { novoValor, selectionStart, selectionEnd: selectionStart + nucleo.length };
        }

        const conteudoInserir = selecionado.length > 0 ? selecionado : placeholder;
        const envolvido = `${antes}${conteudoInserir}${depois}`;
        const novoValor = valor.slice(0, selectionStart) + envolvido + valor.slice(selectionEnd);
        const inicioConteudo = selectionStart + antes.length;
        return {
            novoValor,
            selectionStart: inicioConteudo,
            selectionEnd: inicioConteudo + conteudoInserir.length,
        };
    }

    function todasLinhasTemPrefixo(linhas, prefixo) {
        if (linhas.length === 0) return false;
        return linhas.every((linha) => {
            const trimmed = linha.trimStart();
            return trimmed.length === 0 || trimmed.startsWith(prefixo);
        });
    }

    function removerPrefixoLinha(linha, prefixo) {
        const trimmed = linha.trimStart();
        if (!trimmed.startsWith(prefixo)) return linha;
        const espacos = linha.length - trimmed.length;
        return `${linha.slice(0, espacos)}${trimmed.slice(prefixo.length)}`;
    }

    function aplicarPrefixoLinhas(valor, selectionStart, selectionEnd, prefixo, regexRemoverAlternativo) {
        const { inicio, fim } = obterExtensaoLinhasCompletas(valor, selectionStart, selectionEnd);
        const bloco = valor.slice(inicio, fim);
        const linhas = bloco.split('\n');
        const remover =
            todasLinhasTemPrefixo(linhas, prefixo) ||
            (regexRemoverAlternativo != null &&
                linhas.every((linha) => {
                    const t = linha.trimStart();
                    return t.length === 0 || regexRemoverAlternativo.test(t);
                }));

        const linhasNovas = linhas.map((linha) => {
            if (linha.trim().length === 0) return linha;
            if (remover) {
                if (regexRemoverAlternativo?.test(linha.trimStart())) {
                    return linha.replace(/^\s*\d+\.\s+/, '');
                }
                return removerPrefixoLinha(linha, prefixo);
            }
            const espacos = linha.length - linha.trimStart().length;
            return `${linha.slice(0, espacos)}${prefixo}${linha.trimStart()}`;
        });

        const blocoNovo = linhasNovas.join('\n');
        const novoValor = valor.slice(0, inicio) + blocoNovo + valor.slice(fim);
        const delta = blocoNovo.length - bloco.length;
        return {
            novoValor,
            selectionStart: Math.min(selectionStart, inicio),
            selectionEnd: Math.max(selectionEnd, fim) + delta,
        };
    }

    function aplicarListaNumerada(valor, selectionStart, selectionEnd) {
        const { inicio, fim } = obterExtensaoLinhasCompletas(valor, selectionStart, selectionEnd);
        const bloco = valor.slice(inicio, fim);
        const linhas = bloco.split('\n');
        const remover = linhas.every((linha) => {
            const t = linha.trimStart();
            return t.length === 0 || /^\d+\.\s+/.test(t);
        });

        let indice = 1;
        const linhasNovas = linhas.map((linha) => {
            if (linha.trim().length === 0) return linha;
            const espacos = linha.length - linha.trimStart().length;
            const conteudo = linha.trimStart();
            if (remover) {
                return `${linha.slice(0, espacos)}${conteudo.replace(/^\d+\.\s+/, '')}`;
            }
            const numerada = `${indice}. ${conteudo}`;
            indice += 1;
            return `${linha.slice(0, espacos)}${numerada}`;
        });

        const blocoNovo = linhasNovas.join('\n');
        const novoValor = valor.slice(0, inicio) + blocoNovo + valor.slice(fim);
        const delta = blocoNovo.length - bloco.length;
        return {
            novoValor,
            selectionStart: Math.min(selectionStart, inicio),
            selectionEnd: Math.max(selectionEnd, fim) + delta,
        };
    }

    function aplicarTituloNivel2(valor, selectionStart, selectionEnd) {
        const prefixo = '## ';
        const { inicio, fim } = obterExtensaoLinhasCompletas(valor, selectionStart, selectionEnd);
        const bloco = valor.slice(inicio, fim);
        const linhas = bloco.split('\n');
        const remover = linhas.every((linha) => {
            const t = linha.trimStart();
            return t.length === 0 || /^#{1,6}\s+/.test(t);
        });

        const linhasNovas = linhas.map((linha) => {
            if (linha.trim().length === 0) return linha;
            const espacos = linha.length - linha.trimStart().length;
            const conteudo = linha.trimStart();
            if (remover) {
                return `${linha.slice(0, espacos)}${conteudo.replace(/^#{1,6}\s+/, '')}`;
            }
            const semHash = conteudo.replace(/^#{1,6}\s+/, '');
            return `${linha.slice(0, espacos)}${prefixo}${semHash}`;
        });

        const blocoNovo = linhasNovas.join('\n');
        const novoValor = valor.slice(0, inicio) + blocoNovo + valor.slice(fim);
        const delta = blocoNovo.length - bloco.length;
        return {
            novoValor,
            selectionStart: Math.min(selectionStart, inicio),
            selectionEnd: Math.max(selectionEnd, fim) + delta,
        };
    }

    function inserirTextoNoCursor(valor, selectionStart, selectionEnd, textoInserir) {
        const novoValor = valor.slice(0, selectionStart) + textoInserir + valor.slice(selectionEnd);
        const fim = selectionStart + textoInserir.length;
        return { novoValor, selectionStart: fim, selectionEnd: fim };
    }

    function aplicarFormatacaoMarkdownNaSelecaoTextareaEdicao(valorBruto, selectionStart, selectionEnd, acao) {
        const valor = normalizarQuebras(valorBruto);
        const inicio = Math.max(0, Math.min(selectionStart, valor.length));
        const fim = Math.max(inicio, Math.min(selectionEnd, valor.length));

        switch (acao) {
            case 'negrito':
                return aplicarEnvolvimentoMarcadores(valor, inicio, fim, '**', '**', PLACEHOLDER_TEXTO);
            case 'italico':
                return aplicarEnvolvimentoMarcadores(valor, inicio, fim, '*', '*', PLACEHOLDER_TEXTO);
            case 'tachado':
                return aplicarEnvolvimentoMarcadores(valor, inicio, fim, '~~', '~~', PLACEHOLDER_TEXTO);
            case 'codigo-inline':
                return aplicarEnvolvimentoMarcadores(valor, inicio, fim, '`', '`', 'codigo');
            case 'link': {
                const selecionado = valor.slice(inicio, fim);
                const matchLink = /^\[([^\]]*)\]\(([^)]*)\)$/.exec(selecionado);
                if (matchLink) {
                    const texto = matchLink[1];
                    return {
                        novoValor: valor.slice(0, inicio) + texto + valor.slice(fim),
                        selectionStart: inicio,
                        selectionEnd: inicio + texto.length,
                    };
                }
                const textoLink = selecionado.length > 0 ? selecionado : PLACEHOLDER_TEXTO;
                const envolvido = `[${textoLink}](${PLACEHOLDER_URL})`;
                const novoValor = valor.slice(0, inicio) + envolvido + valor.slice(fim);
                const inicioUrl = inicio + 1 + textoLink.length + 2;
                return {
                    novoValor,
                    selectionStart: inicioUrl,
                    selectionEnd: inicioUrl + PLACEHOLDER_URL.length,
                };
            }
            case 'lista-marcadores':
                return aplicarPrefixoLinhas(valor, inicio, fim, '- ');
            case 'lista-numerada':
                return aplicarListaNumerada(valor, inicio, fim);
            case 'citacao':
                return aplicarPrefixoLinhas(valor, inicio, fim, '> ');
            case 'titulo-2':
                return aplicarTituloNivel2(valor, inicio, fim);
            case 'tabela': {
                const precisaLinhaEmBranco = inicio > 0 && valor[inicio - 1] !== '\n';
                const precisaLinhaDepois = fim < valor.length && valor[fim] !== '\n';
                const prefixo = precisaLinhaEmBranco ? '\n\n' : inicio === 0 ? '' : '\n';
                const sufixo = precisaLinhaDepois ? '\n' : '';
                return inserirTextoNoCursor(valor, inicio, fim, `${prefixo}${MODELO_TABELA}${sufixo}`);
            }
            default:
                return { novoValor: valor, selectionStart: inicio, selectionEnd: fim };
        }
    }

    global.PdfGeneratorFormatacaoMarkdown = {
        aplicarFormatacaoMarkdownNaSelecaoTextareaEdicao,
        BOTOES_FORMATACAO: [
            { acao: 'negrito', titulo: 'Negrito (**texto**)', rotulo: 'Negrito', html: '<strong>B</strong>', extra: 'tb-modal-md-edit-barra-formatacao-btn--negrito' },
            { acao: 'italico', titulo: 'Itálico (*texto*)', rotulo: 'Itálico', html: '<em>I</em>', extra: 'tb-modal-md-edit-barra-formatacao-btn--italico' },
            { acao: 'tachado', titulo: 'Tachado (~~texto~~)', rotulo: 'Tachado', html: '<span class="tb-modal-md-edit-barra-formatacao-tachado">S</span>' },
            { acao: 'codigo-inline', titulo: 'Código inline (`codigo`)', rotulo: 'Código inline', html: '<span class="tb-modal-md-edit-barra-formatacao-codigo">&lt;/&gt;</span>' },
            { acao: 'link', titulo: 'Link ([texto](url))', rotulo: 'Link', html: '🔗' },
            { acao: 'titulo-2', titulo: 'Título (## texto)', rotulo: 'Título nível 2', html: 'H2' },
            { acao: 'lista-marcadores', titulo: 'Lista com marcadores (- item)', rotulo: 'Lista com marcadores', html: '•' },
            { acao: 'lista-numerada', titulo: 'Lista numerada (1. item)', rotulo: 'Lista numerada', html: '1.' },
            { acao: 'citacao', titulo: 'Citação (> texto)', rotulo: 'Citação', html: '❝' },
            { acao: 'tabela', titulo: 'Inserir tabela Markdown', rotulo: 'Tabela', html: '⊞', extra: 'tb-modal-md-edit-barra-formatacao-btn--tabela' },
        ],
    };
})(typeof window !== 'undefined' ? window : globalThis);
