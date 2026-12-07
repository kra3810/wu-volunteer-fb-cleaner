"""No external requests; production edge guard rejects unauthorized API calls."""
import os
import unittest
from unittest.mock import patch,AsyncMock
from fastapi.testclient import TestClient
from .main import app

class EdgeAuthTests(unittest.TestCase):
    def test_edge_secret_required(self):
        with patch.dict(os.environ,{"WU_AI_DEPLOYMENT":"production","WU_AI_REQUIRE_EDGE_SECRET":"1","WU_AI_EDGE_SECRET":"x"*40}):
            with patch("ai_backend.main.configured",return_value=True),patch("ai_backend.main.run_agent",new_callable=AsyncMock,return_value={"mode":"agent","answer":"synthetic"}) as run:
                c=TestClient(app)
                self.assertEqual(c.post("/api/chat",json={"message":"สวัสดี"}).status_code,403)
                self.assertEqual(c.post("/api/chat",json={"message":"สวัสดี"},headers={"X-WU-Edge-Secret":"wrong"}).status_code,403)
                self.assertEqual(run.await_count,0)
                self.assertEqual(c.post("/api/chat",json={"message":"สวัสดี"},headers={"X-WU-Edge-Secret":"x"*40}).status_code,200)
                self.assertEqual(run.await_count,1)
    def test_missing_secret_fails_closed(self):
        with patch.dict(os.environ,{"WU_AI_DEPLOYMENT":"production","WU_AI_REQUIRE_EDGE_SECRET":"1","WU_AI_EDGE_SECRET":""}):
            self.assertEqual(TestClient(app).post("/api/chat",json={"message":"test"}).status_code,503)
