/**
 * Pilha undo/redo para textarea controlado (portado de Transcribrothers).
 */
(function (global) {
    const LIMITE_PILHA = 100;

    function criarHistoricoUndoRedoMarkdown(getValor, setValor) {
        const pilhaUndo = [];
        const pilhaRedo = [];
        let aplicandoUndoOuRedo = false;

        function empilharSnapshot(snapshot) {
            if (aplicandoUndoOuRedo) return;
            const topo = pilhaUndo[pilhaUndo.length - 1];
            if (topo === snapshot) return;
            pilhaUndo.push(snapshot);
            if (pilhaUndo.length > LIMITE_PILHA) pilhaUndo.shift();
            pilhaRedo.length = 0;
        }

        function alterarValorComHistorico(novoValor, opcoes) {
            const registrarUndo = !opcoes || opcoes.registrarUndo !== false;
            const valorAtual =
                opcoes && Object.prototype.hasOwnProperty.call(opcoes, 'valorAnterior')
                    ? opcoes.valorAnterior
                    : getValor();
            if (registrarUndo && !aplicandoUndoOuRedo && novoValor !== valorAtual) {
                empilharSnapshot(valorAtual);
            }
            setValor(novoValor);
        }

        function desfazer() {
            if (pilhaUndo.length === 0) return false;
            const valorAnterior = pilhaUndo.pop();
            if (valorAnterior == null) return false;
            aplicandoUndoOuRedo = true;
            pilhaRedo.push(getValor());
            setValor(valorAnterior);
            aplicandoUndoOuRedo = false;
            return true;
        }

        function refazer() {
            if (pilhaRedo.length === 0) return false;
            const valorProximo = pilhaRedo.pop();
            if (valorProximo == null) return false;
            aplicandoUndoOuRedo = true;
            pilhaUndo.push(getValor());
            setValor(valorProximo);
            aplicandoUndoOuRedo = false;
            return true;
        }

        function tratarAtalhoTeclado(evento) {
            const teclaComando = evento.ctrlKey || evento.metaKey;
            if (!teclaComando) return false;
            const tecla = evento.key.toLowerCase();
            if (tecla === 'z' && !evento.shiftKey) {
                if (!desfazer()) return false;
                evento.preventDefault();
                return true;
            }
            if (tecla === 'y' || (tecla === 'z' && evento.shiftKey)) {
                if (!refazer()) return false;
                evento.preventDefault();
                return true;
            }
            return false;
        }

        return { alterarValorComHistorico, tratarAtalhoTeclado };
    }

    global.PdfGeneratorHistoricoMarkdown = { criarHistoricoUndoRedoMarkdown };
})(typeof window !== 'undefined' ? window : globalThis);
