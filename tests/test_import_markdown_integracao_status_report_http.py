"""Testes HTTP do endpoint POST /api/import-markdown (integração Status Report)."""

import os
import unittest
from unittest.mock import patch

# Garante pasta de trabalho na raiz do projeto quando se corre unittest a partir de outro cwd
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app import app


MD_MINIMO = """## Entregáveis da Sprint

Item A.

## Projetos da Sprint

Item B.

### Tarefas Concluídas

Item C.

### Tarefas em Andamento

Item D.
"""


class TestApiImportMarkdownIntegracaoStatusReportHttp(unittest.TestCase):
    def setUp(self):
        app.config["TESTING"] = True
        self.client = app.test_client()

    def test_post_json_com_response_json_devolve_preview_url(self):
        rv = self.client.post(
            "/api/import-markdown",
            json={
                "markdown": MD_MINIMO,
                "selected_template": "report_template.html",
                "response": "json",
            },
        )
        self.assertEqual(rv.status_code, 200, rv.data)
        data = rv.get_json()
        self.assertTrue(data.get("success"), data)
        self.assertIn("preview_url", data)
        self.assertTrue(data["preview_url"].startswith("/preview/"))
        self.assertTrue(data["preview_url"].endswith(".html"))

    def test_response_json_so_no_corpo_sem_accept(self):
        """Campo response=json no JSON não pode ser perdido por leitura dupla do body."""
        rv = self.client.post(
            "/api/import-markdown",
            json={
                "markdown": MD_MINIMO,
                "selected_template": "report_template.html",
                "response": "json",
            },
            headers={"Accept": "text/html,*/*;q=0.8"},
        )
        self.assertEqual(rv.status_code, 200, rv.data)
        self.assertTrue(rv.get_json().get("success"))

    def test_post_json_redirect_302_sem_response_json(self):
        rv = self.client.post(
            "/api/import-markdown",
            json={
                "markdown": MD_MINIMO,
                "selected_template": "report_template.html",
            },
        )
        self.assertEqual(rv.status_code, 302, rv.data)
        self.assertIn("/preview/", rv.headers.get("Location", ""))

    def test_ip_remoto_exige_token(self):
        token = "token-de-teste-importacao-status-report"
        with patch.dict(os.environ, {"STATUSREPORT_IMPORT_TOKEN": token}):
            rv = self.client.post(
                "/api/import-markdown",
                json={
                    "markdown": MD_MINIMO,
                    "selected_template": "report_template.html",
                    "response": "json",
                },
                environ_overrides={"REMOTE_ADDR": "198.51.100.10"},
            )
        self.assertEqual(rv.status_code, 403)
        self.assertFalse(rv.get_json().get("success"))

        with patch.dict(os.environ, {"STATUSREPORT_IMPORT_TOKEN": token}):
            rv_ok = self.client.post(
                "/api/import-markdown",
                json={
                    "markdown": MD_MINIMO,
                    "selected_template": "report_template.html",
                    "response": "json",
                },
                environ_overrides={"REMOTE_ADDR": "198.51.100.10"},
                headers={"X-Integration-Token": token},
            )
        self.assertEqual(rv_ok.status_code, 200, rv_ok.get_json())
        self.assertTrue(rv_ok.get_json().get("success"))


if __name__ == "__main__":
    unittest.main()
