"""Módulo contendo funções para validar extensões de arquivos permitidos para upload."""

ALLOWED_EXTENSIONS = {'md'}
ALLOWED_IMAGE_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif', 'svg'} # Adicionar extensões de imagem permitidas

def allowed_file(filename: str) -> bool:
    """Verifica se a extensão do arquivo de markdown é permitida."""
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

def allowed_image_file(filename: str) -> bool:
    """Verifica se a extensão do arquivo de imagem é permitida."""
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in ALLOWED_IMAGE_EXTENSIONS 