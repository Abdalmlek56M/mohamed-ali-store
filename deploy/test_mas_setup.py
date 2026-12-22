import contextlib
import importlib.util
import io
import os
from pathlib import Path
import tempfile
import unittest


spec = importlib.util.spec_from_file_location("setup", Path(__file__).with_name("mas-heartbeat-setup.py"))
setup = importlib.util.module_from_spec(spec)
spec.loader.exec_module(setup)
BASE = "https://incidents.betterstack.com/api/v1/heartbeat/"
URLS = [BASE + "synthetic-only-" + name for name in setup.CHANNELS]


class SetupTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.target = Path(tmp.name) / "private"
        self.output = io.StringIO()
        self.enterContext(contextlib.redirect_stdout(self.output))

    def supply(self, values):
        canned = iter(values)
        setup.stage(self.target, lambda _: next(canned))

    def test_private_tokens_only_and_no_replacement(self):
        self.supply(URLS)
        self.assertNotIn("synthetic", self.output.getvalue())
        with self.assertRaises(FileExistsError):
            self.supply(URLS[::-1])
        for key, url in zip(setup.CHANNELS, URLS):
            item = self.target / key
            self.assertEqual(item.read_text(), url.removeprefix(BASE))
            if os.name == "posix":
                self.assertEqual(item.stat().st_mode & 0o777, 0o600)
                self.assertEqual(self.target.stat().st_mode & 0o777, 0o700)

    def test_invalid_url_and_duplicate_do_not_write_or_print_input(self):
        for bad in [URLS[0], URLS[2]+"/fail", URLS[2]+"?name=abc", URLS[2].replace("https:", "http:"),
                    URLS[2].replace("incidents.", "unrelated."), BASE+"short", ""]:
            with self.assertRaises(ValueError) as error:
                self.supply(URLS[:2] + [bad])
            self.assertNotIn("synthetic", str(error.exception) + self.output.getvalue())
            self.assertFalse(self.target.exists())

    def test_interrupted_prompt_leaves_no_partial_configuration(self):
        def interrupt(_):
            raise EOFError()

        with self.assertRaises(EOFError):
            setup.stage(self.target, interrupt)
        self.assertEqual(list(self.target.parent.iterdir()), [])
