import unittest
from unittest.mock import patch
from urllib.error import URLError

from ipsgm.services.local_mapping_assistant import LocalMappingAssistant, LocalModelError


class LocalMappingAssistantTests(unittest.TestCase):
    @patch("ipsgm.services.local_mapping_assistant.urlopen")
    def test_parses_and_filters_model_suggestions(self, mock_urlopen):
        class Response:
            def __enter__(self):
                return self
            def __exit__(self, *_args):
                return False
            def read(self):
                return b'{"choices":[{"message":{"content":"{\\"mappings\\":[{\\"index\\":0,\\"target_field\\":\\"participant_name\\",\\"confidence\\":0.92},{\\"index\\":8,\\"target_field\\":\\"not_a_field\\",\\"confidence\\":1}]}"}}]}'

        mock_urlopen.return_value = Response()
        result = LocalMappingAssistant().suggest(
            [{"index": 0, "header": "Candidate"}],
            [["Student One"]],
            "local-model",
        )
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["target_field"], "participant_name")

    @patch("ipsgm.services.local_mapping_assistant.urlopen", side_effect=URLError("offline"))
    def test_reports_server_unavailable(self, _mock_urlopen):
        with self.assertRaises(LocalModelError):
            LocalMappingAssistant().suggest([{"index": 0, "header": "Name"}], [], "local-model")


if __name__ == "__main__":
    unittest.main()
