import unittest
from unittest.mock import patch, Mock
from urllib.error import HTTPError, URLError
from audit.extended_model_verification import public_request, failure_reason

class PublicRequestTests(unittest.TestCase):
    def test_rate_limit_honors_retry_after(self):
        response=Mock()
        with patch('audit.extended_model_verification.urllib.request.urlopen',side_effect=[HTTPError('https://example.invalid',429,'limit',{'Retry-After':'75'},None),response]) as request, patch('audit.extended_model_verification.time.sleep') as sleep:
            self.assertIs(public_request('synthetic'),response)
            self.assertEqual(request.call_count,2);sleep.assert_called_once_with(75)
    def test_access_denied_fails_closed(self):
        for code in (401,403,404):
            with self.subTest(code=code),patch('audit.extended_model_verification.urllib.request.urlopen',side_effect=HTTPError('https://example.invalid',code,'denied',{},None)) as request, patch('audit.extended_model_verification.time.sleep') as sleep:
                with self.assertRaises(HTTPError) as err:public_request('synthetic')
                self.assertEqual(failure_reason(err.exception),f'HTTP {code}');self.assertEqual(request.call_count,1);sleep.assert_not_called()
    def test_transient_failures_bounded(self):
        with patch('audit.extended_model_verification.urllib.request.urlopen',side_effect=URLError('temporary')) as request,patch('audit.extended_model_verification.time.sleep') as sleep:
            with self.assertRaises(URLError):public_request('synthetic')
            self.assertEqual(request.call_count,5);self.assertEqual(sleep.call_count,4)
    def test_excessive_retry_after_does_not_bypass_limit(self):
        with patch('audit.extended_model_verification.urllib.request.urlopen',side_effect=HTTPError('https://example.invalid',429,'limit',{'Retry-After':'600'},None)) as request,patch('audit.extended_model_verification.time.sleep') as sleep:
            with self.assertRaises(HTTPError):public_request('synthetic')
            self.assertEqual(request.call_count,1);sleep.assert_not_called()
