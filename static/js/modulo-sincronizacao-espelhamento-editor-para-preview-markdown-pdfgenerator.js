/**
 * Espelhamento contínuo editor → pré-visualização (portado de Transcribrothers).
 */
(function (global) {
    const DURACAO_MS_PULSO_BLOCO_ATIVO_PREVIEW = 650;

    function obterLinhaTextoMarkdown(markdown, numeroLinha) {
        const linhas = markdown.replace(/\r\n/g, '\n').split('\n');
        if (numeroLinha < 1 || numeroLinha > linhas.length) return '';
        return linhas[numeroLinha - 1] ?? '';
    }

    function contarTotalLinhasMarkdown(markdown) {
        return markdown.replace(/\r\n/g, '\n').split('\n').length;
    }

    function obterElementoDomPreviewParaNumeroLinha(container, numeroLinhaAlvo) {
        return (
            container.querySelector(`#tb-md-linha-${numeroLinhaAlvo}`) ??
            container.querySelector(`[data-tb-linha-inicio="${numeroLinhaAlvo}"]`)
        );
    }

    function obterOffsetTopoElementoRelativoContainerScroll(elemento, container) {
        const elementoRect = elemento.getBoundingClientRect();
        const containerRect = container.getBoundingClientRect();
        return elementoRect.top - containerRect.top + container.scrollTop;
    }

    function obterFracaoVerticalLinhaNoViewportTextarea(textarea, numeroLinha) {
        const estilo = window.getComputedStyle(textarea);
        const alturaLinha =
            Number.parseFloat(estilo.lineHeight) || Number.parseFloat(estilo.fontSize) * 1.45 || 20;
        const paddingTopo = Number.parseFloat(estilo.paddingTop) || 0;
        const offsetLinhaNoConteudo = paddingTopo + Math.max(0, numeroLinha - 1) * alturaLinha;
        const posicaoNoViewport = offsetLinhaNoConteudo - textarea.scrollTop;
        return Math.min(1, Math.max(0, posicaoNoViewport / Math.max(textarea.clientHeight, 1)));
    }

    function rolarContainerScrollAlinharElementoComFracaoVertical(
        container,
        elemento,
        fracaoVerticalNoViewport,
        margemTopoPx = 8,
    ) {
        const offsetElemento = obterOffsetTopoElementoRelativoContainerScroll(elemento, container);
        const alvoScroll = offsetElemento - fracaoVerticalNoViewport * container.clientHeight + margemTopoPx;
        const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
        container.scrollTo({
            top: Math.min(maxScroll, Math.max(0, alvoScroll)),
            behavior: 'smooth',
        });
    }

    function rolarPreviewMarkdownProporcionalPorNumeroLinha(
        container,
        numeroLinha,
        totalLinhas,
        fracaoVerticalNoViewport = 0,
    ) {
        if (totalLinhas <= 1) {
            container.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        const proporcaoDocumento = (numeroLinha - 1) / (totalLinhas - 1);
        const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
        const alvoScroll = proporcaoDocumento * maxScroll - fracaoVerticalNoViewport * container.clientHeight;
        container.scrollTo({
            top: Math.min(maxScroll, Math.max(0, alvoScroll)),
            behavior: 'smooth',
        });
    }

    function criarControladorEspelhamentoEditorParaPreview() {
        let usuarioRolouPreviewManualmente = false;
        let ignorarProximoScrollPreview = false;
        let timerPulsoIndicadorBloco = null;
        let elementoBlocoAtivoDestaque = null;

        function marcarIgnorarScrollProgramaticoPreview() {
            ignorarProximoScrollPreview = true;
            window.setTimeout(() => {
                ignorarProximoScrollPreview = false;
            }, 500);
        }

        function aplicarIndicadorVisualBlocoAtivoPreview(containerPreview, elemento) {
            containerPreview
                .querySelectorAll('.tb-modal-md-edit-bloco-ativo-cursor')
                .forEach((no) => {
                    no.classList.remove(
                        'tb-modal-md-edit-bloco-ativo-cursor',
                        'tb-modal-md-edit-bloco-ativo-cursor--pulso',
                    );
                });

            elementoBlocoAtivoDestaque = elemento;

            if (!elemento) return;

            elemento.classList.add('tb-modal-md-edit-bloco-ativo-cursor', 'tb-modal-md-edit-bloco-ativo-cursor--pulso');

            if (timerPulsoIndicadorBloco != null) window.clearTimeout(timerPulsoIndicadorBloco);
            timerPulsoIndicadorBloco = window.setTimeout(() => {
                elemento.classList.remove('tb-modal-md-edit-bloco-ativo-cursor--pulso');
            }, DURACAO_MS_PULSO_BLOCO_ATIVO_PREVIEW);
        }

        function rolarPreviewParaContextoEditor(
            textarea,
            containerPreview,
            envoltorioPreview,
            markdown,
            contexto,
            destacarBlocoNoPreview,
        ) {
            if (!containerPreview || !contexto) return;

            const fracaoVerticalCursorNoEditor = textarea
                ? obterFracaoVerticalLinhaNoViewportTextarea(textarea, contexto.numeroLinhaCursor)
                : 0;

            marcarIgnorarScrollProgramaticoPreview();

            const linhaTextoCursor = obterLinhaTextoMarkdown(markdown, contexto.numeroLinhaCursor);
            const textoBuscaNaLinha =
                global.PdfGeneratorLocalizarLinhaMarkdownPreview.extrairTextoBuscaAPartirLinhaMarkdown(
                    linhaTextoCursor,
                );

            const totalLinhas = contarTotalLinhasMarkdown(markdown);

            if (textoBuscaNaLinha && envoltorioPreview) {
                const localizado =
                    global.PdfGeneratorLocalizarLinhaMarkdownPreview.localizarTrechoPreviewMarkdownPorTextoLinha(
                        containerPreview,
                        envoltorioPreview,
                        textoBuscaNaLinha,
                        {
                            numeroLinhaReferencia: contexto.numeroLinhaCursor,
                            totalLinhasDocumento: totalLinhas,
                        },
                    );

                if (localizado) {
                    rolarContainerScrollAlinharElementoComFracaoVertical(
                        containerPreview,
                        localizado.elemento,
                        fracaoVerticalCursorNoEditor,
                    );
                    if (destacarBlocoNoPreview) {
                        aplicarIndicadorVisualBlocoAtivoPreview(containerPreview, localizado.elemento);
                    }
                    return;
                }
            }

            const elementoBloco = obterElementoDomPreviewParaNumeroLinha(
                containerPreview,
                contexto.numeroLinhaBlocoAtivo,
            );

            if (elementoBloco) {
                rolarContainerScrollAlinharElementoComFracaoVertical(
                    containerPreview,
                    elementoBloco,
                    fracaoVerticalCursorNoEditor,
                );
                if (destacarBlocoNoPreview) {
                    aplicarIndicadorVisualBlocoAtivoPreview(containerPreview, elementoBloco);
                }
                return;
            }

            const slugSecao = contexto.secaoAtiva?.slugIdAncoraPreview;
            if (slugSecao) {
                const heading = containerPreview.querySelector(`#${CSS.escape(slugSecao)}`);
                if (heading) {
                    rolarContainerScrollAlinharElementoComFracaoVertical(
                        containerPreview,
                        heading,
                        fracaoVerticalCursorNoEditor,
                    );
                    if (destacarBlocoNoPreview) {
                        aplicarIndicadorVisualBlocoAtivoPreview(containerPreview, heading);
                    }
                    return;
                }
            }

            rolarPreviewMarkdownProporcionalPorNumeroLinha(
                containerPreview,
                contexto.numeroLinhaBlocoAtivo,
                totalLinhas,
                fracaoVerticalCursorNoEditor,
            );

            if (destacarBlocoNoPreview) {
                aplicarIndicadorVisualBlocoAtivoPreview(containerPreview, null);
            }
        }

        return {
            marcarUsuarioRolouPreviewManualmente() {
                usuarioRolouPreviewManualmente = true;
            },
            resetarUsuarioRolouPreviewManualmente() {
                usuarioRolouPreviewManualmente = false;
            },
            registrarListenerScrollPreview(containerPreview) {
                const onScroll = () => {
                    if (ignorarProximoScrollPreview) return;
                    usuarioRolouPreviewManualmente = true;
                };
                containerPreview.addEventListener('scroll', onScroll, { passive: true });
                return () => containerPreview.removeEventListener('scroll', onScroll);
            },
            sincronizarPreviewComCursorEditor(opcoes) {
                const {
                    textarea,
                    containerPreview,
                    envoltorioPreview,
                    markdown,
                    contexto,
                    espelhamentoHabilitado = true,
                    forcar = false,
                } = opcoes;

                if (!forcar && !espelhamentoHabilitado) return;
                if (!containerPreview || !contexto) return;

                usuarioRolouPreviewManualmente = false;
                rolarPreviewParaContextoEditor(
                    textarea,
                    containerPreview,
                    envoltorioPreview,
                    markdown,
                    contexto,
                    true,
                );
            },
            alinharPreviewComCursorEditor(opcoes) {
                const {
                    textarea,
                    containerPreview,
                    envoltorioPreview,
                    markdown,
                    obterContexto,
                    espelhamentoHabilitado = true,
                    forcarMesmoSeUsuarioRolouPreview = false,
                } = opcoes;

                if (!forcarMesmoSeUsuarioRolouPreview && usuarioRolouPreviewManualmente) return;

                const contexto = obterContexto();
                if (!contexto) return;

                usuarioRolouPreviewManualmente = false;
                rolarPreviewParaContextoEditor(
                    textarea,
                    containerPreview,
                    envoltorioPreview,
                    markdown,
                    contexto,
                    true,
                );
            },
            limparDestaqueBlocoAtivoPreview(containerPreview) {
                aplicarIndicadorVisualBlocoAtivoPreview(containerPreview, null);
            },
        };
    }

    global.PdfGeneratorEspelhamentoEditorParaPreviewMarkdown = {
        criarControladorEspelhamentoEditorParaPreview,
    };
})(typeof window !== 'undefined' ? window : globalThis);
