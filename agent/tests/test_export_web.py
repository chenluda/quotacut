import json, subprocess, sys, tempfile, unittest
from pathlib import Path

CLI = Path(__file__).resolve().parent.parent / "quotacut_agent.py"

def run(*args):
    r = subprocess.run([sys.executable, str(CLI), *args], capture_output=True, text=True)
    assert r.returncode == 0, r.stderr + r.stdout
    return r.stdout

class ExportWebTest(unittest.TestCase):
    def test_export_and_reimport_roundtrip(self):
        with tempfile.TemporaryDirectory() as td:
            proj = Path(td) / "p"
            run("init", str(proj), "--name", "测试片", "--target", "180")
            run("quota", str(proj), "set", "--platform", "flow", "--name", "Google Flow",
                "--credits", "50", "--cost", "10", "--seconds", "8")
            run("shot", str(proj), "add", "--number", "1", "--type", "风景空镜",
                "--scene", "洱海", "--action-text", "日出", "--seconds", "8", "--platform", "flow")
            out = Path(td) / "web.json"
            run("export-web", str(proj), "--output", str(out), "--final-duration", "178.8")
            data = json.loads(out.read_text(encoding="utf-8"))
            self.assertEqual(data["project"]["name"], "测试片")
            self.assertEqual(len(data["shots"]), 1)
            self.assertEqual(data["platforms"][0]["spentCredits"], 0)
            self.assertEqual(data["finalDuration"], 178.8)
            # 网页版 importJson 硬校验等价条件
            self.assertIsInstance(data["project"], dict)
            self.assertIsInstance(data["shots"], list)
            self.assertIsInstance(data["platforms"], list)
            # 回导 agent 不丢分镜
            proj2 = Path(td) / "p2"
            run("import-web", str(proj2), str(out))
            state = json.loads((proj2 / "project.json").read_text(encoding="utf-8"))
            self.assertEqual(len(state["shots"]), 1)

if __name__ == "__main__":
    unittest.main()
