/**
 * Espelho do caret e rolagem do textarea ao clicar no preview (portado de Transcribrothers).
 */
(function (global) {
    const ATRIBUTO_ESPELHO = 'data-pdf-espelho-medicao-cursor-textarea-markdown';
    const CLASSE_ESPELHO_VISIVEL = 'tb-modal-md-edit-espelho-cursor-textarea--marcador-caret-visivel';
    const CLASSE_ESPELHO_PULSO = 'tb-modal-md-edit-espelho-cursor-textarea--marcador-caret-pulso';
    const DURACAO_OCULTAR_MARCADOR_MS = 8000;
    const DURACAO_PULSO_MARCADOR_MS = 2100;
    const CLASSE_ROLAGEM_EXTRA_INFERIOR_EDITOR =
        'tb-modal-md-edit-textarea--rolagem-extra-inferior-editor';

    let timerOcultarMarcador = null;
    let timerPulsoMarcador = null;
    let rolagemExtraInferiorEditorPersistenteAtiva = false;

    function obterOffsetInicioLinhaMarkdown(markdown, numeroLinha) {
        const linhas = markdown.replace(/\r\n/g, '\n').split('\n');
        if (numeroLinha < 1) return 0;
        let offset = 0;
        for (let indice = 0; indice < numeroLinha - 1 && indice < linhas.length; indice += 1) {
            offset += linhas[indice].length + 1;
        }
        return offset;
    }

    function posicionarCursorTextareaNaLinhaMarkdown(textarea, markdown, numeroLinha) {
        const fonte = textarea.value.length > 0 || markdown.length === 0 ? textarea.value : markdown;
        const offset = obterOffsetInicioLinhaMarkdown(fonte, numeroLinha);
        textarea.focus();
        textarea.setSelectionRange(offset, offset);
        return offset;
    }

    function obterOuCriarEspelho(envoltorio) {
        let existente = envoltorio.querySelector(`[${ATRIBUTO_ESPELHO}]`);
        if (existente) return existente;
        const espelho = document.createElement('div');
        espelho.setAttribute(ATRIBUTO_ESPELHO, 'true');
        espelho.setAttribute('aria-hidden', 'true');
        espelho.className = 'tb-modal-md-edit-espelho-cursor-textarea';
        envoltorio.appendChild(espelho);
        return espelho;
    }

    function sincronizarEstilosEspelho(espelho, textarea, envoltorio) {
        const estilo = window.getComputedStyle(textarea);
        const e = espelho.style;
        e.font = estilo.font;
        e.letterSpacing = estilo.letterSpacing;
        e.tabSize = estilo.tabSize;
        e.padding = estilo.padding;
        e.border = estilo.border;
        e.boxSizing = estilo.boxSizing;
        e.lineHeight = estilo.lineHeight;
        e.textIndent = estilo.textIndent;
        e.textTransform = estilo.textTransform;
        e.wordSpacing = estilo.wordSpacing;
        e.whiteSpace = 'pre-wrap';
        e.wordWrap = 'break-word';
        e.overflow = 'hidden';
        e.visibility = 'hidden';
        e.pointerEvents = 'none';
        e.position = 'absolute';
        e.zIndex = '1';
        const rectTextarea = textarea.getBoundingClientRect();
        const rectEnvoltorio = envoltorio.getBoundingClientRect();
        e.top = `${rectTextarea.top - rectEnvoltorio.top}px`;
        e.left = `${rectTextarea.left - rectEnvoltorio.left}px`;
        e.width = `${textarea.clientWidth}px`;
        e.height = `${textarea.clientHeight}px`;
    }

    function montarMarcadorCaretInline() {
        const ancora = document.createElement('span');
        ancora.className = 'tb-modal-md-edit-espelho-caret-marcador-inline';
        ancora.setAttribute('data-tb-caret-marcador-inline', 'true');
        ancora.textContent = '\u200b';
        return ancora;
    }

    function montarDestaqueLinhaHorizontal() {
        const destaque = document.createElement('span');
        destaque.className =
            'tb-modal-md-edit-espelho-caret-marcador-inline__destaque-linha-horizontal';
        destaque.setAttribute('data-tb-destaque-linha-horizontal-caret', 'true');
        destaque.setAttribute('aria-hidden', 'true');
        return destaque;
    }

    function obterAlturaLinhaPx(textarea) {
        const estilo = window.getComputedStyle(textarea);
        const altura = Number.parseFloat(estilo.lineHeight);
        if (Number.isFinite(altura) && altura > 0) return altura;
        return (Number.parseFloat(estilo.fontSize) || 14) * 1.45;
    }

    function posicionarDestaqueLinhaHorizontalColadoNoCaret(envoltorio, textarea) {
        const espelho = envoltorio.querySelector(`[${ATRIBUTO_ESPELHO}]`);
        const ancora = espelho?.querySelector('[data-tb-caret-marcador-inline]');
        if (!ancora) return;

        let destaque = envoltorio.querySelector('[data-tb-destaque-linha-horizontal-caret]');
        if (!destaque) {
            destaque = montarDestaqueLinhaHorizontal();
            envoltorio.append(destaque);
        } else if (destaque.parentElement !== envoltorio) {
            envoltorio.append(destaque);
        }

        const alturaLinhaPx = obterAlturaLinhaPx(textarea);
        const ancoraRect = ancora.getBoundingClientRect();
        const envoltorioRect = envoltorio.getBoundingClientRect();
        destaque.style.top = `${ancoraRect.top - envoltorioRect.top}px`;
        destaque.style.left = `${ancoraRect.left - envoltorioRect.left}px`;
        destaque.style.height = `${alturaLinhaPx}px`;
    }

    function obterMargemReservaScrollInferior(textarea) {
        return Math.max(48, Math.round(textarea.clientHeight * 0.42));
    }

    function aplicarScrollTopComMargemInferior(textarea, alvoScrollBruto) {
        const maxScroll = Math.max(0, textarea.scrollHeight - textarea.clientHeight);
        const margem = obterMargemReservaScrollInferior(textarea);
        const tetoScroll = Math.max(0, maxScroll - margem);
        const scrollTop = Math.min(tetoScroll, Math.max(0, alvoScrollBruto));
        textarea.scrollTop = scrollTop;
        return scrollTop;
    }

    /** Espaço “fake” no fim do textarea para permitir rolar o caret até linhas do final do documento. */
    function ativarRolagemExtraInferiorPersistenteEditorMarkdown(textarea) {
        if (!textarea || rolagemExtraInferiorEditorPersistenteAtiva) return;
        textarea.classList.add(CLASSE_ROLAGEM_EXTRA_INFERIOR_EDITOR);
        rolagemExtraInferiorEditorPersistenteAtiva = true;
        void textarea.offsetHeight;
    }

    function desativarRolagemExtraInferiorPersistenteEditorMarkdown(textarea) {
        if (!textarea) return;
        textarea.classList.remove(CLASSE_ROLAGEM_EXTRA_INFERIOR_EDITOR);
        rolagemExtraInferiorEditorPersistenteAtiva = false;
    }

    function medirOffsetTopCaretNoEspelho(envoltorio, textarea, offsetCaracteres) {
        const valorTextarea = textarea.value;
        const offset = Math.max(0, Math.min(offsetCaracteres, valorTextarea.length));
        const espelho = obterOuCriarEspelho(envoltorio);
        sincronizarEstilosEspelho(espelho, textarea, envoltorio);
        espelho.scrollTop = 0;
        espelho.scrollLeft = 0;
        const textoAntes = valorTextarea.slice(0, offset);
        espelho.replaceChildren();
        if (textoAntes) espelho.append(document.createTextNode(textoAntes));
        espelho.append(montarMarcadorCaretInline());
        const textoDepois = valorTextarea.slice(offset);
        if (textoDepois) espelho.append(document.createTextNode(textoDepois));
        const ancora = espelho.querySelector('[data-tb-caret-marcador-inline]');
        return ancora?.offsetTop ?? null;
    }

    function rolarTextareaParaOffsetCaret(envoltorio, textarea, offsetCaracteres, fracaoVerticalNoViewport = 0.35) {
        const offsetTopCaret = medirOffsetTopCaretNoEspelho(envoltorio, textarea, offsetCaracteres);
        if (offsetTopCaret == null) return;
        const alvoScroll = offsetTopCaret - fracaoVerticalNoViewport * textarea.clientHeight;
        const scrollTop = aplicarScrollTopComMargemInferior(textarea, alvoScroll);
        const espelho = envoltorio.querySelector(`[${ATRIBUTO_ESPELHO}]`);
        if (espelho) {
            espelho.scrollTop = scrollTop;
            espelho.scrollLeft = textarea.scrollLeft;
        }
    }

    function rolarTextareaParaNumeroLinha(envoltorio, textarea, markdown, numeroLinha) {
        const fonte = textarea.value.length > 0 || markdown.length === 0 ? textarea.value : markdown;
        const offset = obterOffsetInicioLinhaMarkdown(fonte, numeroLinha);
        rolarTextareaParaOffsetCaret(envoltorio, textarea, offset);
    }

    function exibirMarcadorCaretColadoNoEspelho(envoltorio, textarea, offsetCaracteres) {
        if (!textarea.isConnected || !envoltorio.isConnected) return false;

        const valorTextarea = textarea.value;
        const offset = Math.max(0, Math.min(offsetCaracteres, valorTextarea.length));
        const espelho = obterOuCriarEspelho(envoltorio);
        sincronizarEstilosEspelho(espelho, textarea, envoltorio);
        espelho.scrollTop = textarea.scrollTop;
        espelho.scrollLeft = textarea.scrollLeft;

        const textoAntes = valorTextarea.slice(0, offset);
        espelho.replaceChildren();
        if (textoAntes) espelho.append(document.createTextNode(textoAntes));
        espelho.append(montarMarcadorCaretInline());
        const textoDepois = valorTextarea.slice(offset);
        if (textoDepois) espelho.append(document.createTextNode(textoDepois));

        const reposicionar = () => {
            espelho.scrollTop = textarea.scrollTop;
            espelho.scrollLeft = textarea.scrollLeft;
            posicionarDestaqueLinhaHorizontalColadoNoCaret(envoltorio, textarea);
        };
        reposicionar();
        window.requestAnimationFrame(reposicionar);

        espelho.classList.add(CLASSE_ESPELHO_VISIVEL);
        espelho.classList.remove(CLASSE_ESPELHO_PULSO);
        void espelho.offsetWidth;
        espelho.classList.add(CLASSE_ESPELHO_PULSO);
        return true;
    }

    function ocultarMarcadorCaretColadoNoEspelho(envoltorio, textarea) {
        const espelho = envoltorio.querySelector(`[${ATRIBUTO_ESPELHO}]`);
        if (!espelho) return;
        espelho.classList.remove(CLASSE_ESPELHO_VISIVEL, CLASSE_ESPELHO_PULSO);
        espelho.replaceChildren();
        envoltorio.querySelector('[data-tb-destaque-linha-horizontal-caret]')?.remove();
        if (textarea) {
            textarea.classList.remove('tb-modal-md-edit-textarea--caret-destaque-espelho-preview');
            sincronizarEstilosEspelho(espelho, textarea, envoltorio);
        }
        if (timerOcultarMarcador != null) {
            window.clearTimeout(timerOcultarMarcador);
            timerOcultarMarcador = null;
        }
        if (timerPulsoMarcador != null) {
            window.clearTimeout(timerPulsoMarcador);
            timerPulsoMarcador = null;
        }
    }

    function aplicarMarcadorCaretAposCliquePreview(envoltorio, textarea) {
        const offsetCaret = textarea.selectionStart;
        const exibiu = exibirMarcadorCaretColadoNoEspelho(envoltorio, textarea, offsetCaret);
        if (!exibiu) {
            ocultarMarcadorCaretColadoNoEspelho(envoltorio, textarea);
            return;
        }

        textarea.classList.add('tb-modal-md-edit-textarea--caret-destaque-espelho-preview');

        const destaqueCaret = envoltorio.querySelector('[data-tb-destaque-linha-horizontal-caret]');
        destaqueCaret?.classList.add(
            'tb-modal-md-edit-espelho-caret-marcador-inline__destaque-linha-horizontal--pulso',
        );
        if (timerPulsoMarcador != null) window.clearTimeout(timerPulsoMarcador);
        timerPulsoMarcador = window.setTimeout(() => {
            destaqueCaret?.classList.remove(
                'tb-modal-md-edit-espelho-caret-marcador-inline__destaque-linha-horizontal--pulso',
            );
        }, DURACAO_PULSO_MARCADOR_MS);

        if (timerOcultarMarcador != null) window.clearTimeout(timerOcultarMarcador);
        timerOcultarMarcador = window.setTimeout(() => {
            ocultarMarcadorCaretColadoNoEspelho(envoltorio, textarea);
        }, DURACAO_OCULTAR_MARCADOR_MS);
    }

    function sincronizarEditorComCliquePreview(evento, textarea, envoltorioEditor, markdown, secoesH2, containerPreview) {
        const alvo = evento.target;
        if (!(alvo instanceof HTMLElement)) return false;

        if (alvo.closest('a[href]') || alvo.closest('button')) return false;

        const numeroLinha = global.PdfGeneratorLocalizarLinhaMarkdownPreview.obterNumeroLinhaMarkdownAPartirCliquePreview(
            alvo,
            containerPreview,
            markdown,
            secoesH2,
            { clientX: evento.clientX, clientY: evento.clientY },
        );

        if (numeroLinha == null) return false;

        evento.preventDefault();

        ativarRolagemExtraInferiorPersistenteEditorMarkdown(textarea);

        const executarPosicionamentoERolagem = () => {
            const offsetCaret = posicionarCursorTextareaNaLinhaMarkdown(
                textarea,
                markdown,
                numeroLinha,
            );
            textarea.classList.add('tb-modal-md-edit-textarea--caret-destaque-espelho-preview');
            rolarTextareaParaOffsetCaret(envoltorioEditor, textarea, offsetCaret);
        };

        executarPosicionamentoERolagem();
        window.requestAnimationFrame(() => {
            executarPosicionamentoERolagem();
            window.requestAnimationFrame(() => {
                aplicarMarcadorCaretAposCliquePreview(envoltorioEditor, textarea);
            });
        });

        return { numeroLinha };
    }

    global.PdfGeneratorEspelhoCursorMarkdown = {
        posicionarCursorTextareaNaLinhaMarkdown,
        rolarTextareaParaNumeroLinha,
        rolarTextareaParaOffsetCaret,
        ocultarMarcadorCaretColadoNoEspelho,
        aplicarMarcadorCaretAposCliquePreview,
        sincronizarEditorComCliquePreview,
        ativarRolagemExtraInferiorPersistenteEditorMarkdown,
        desativarRolagemExtraInferiorPersistenteEditorMarkdown,
    };
})(typeof window !== 'undefined' ? window : globalThis);
