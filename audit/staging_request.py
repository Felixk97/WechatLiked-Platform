"""Validate synthetic staging request framing; no credentials or network I/O."""
import re
from urllib.parse import urlsplit, unquote
from pathlib import PurePosixPath

def request_path(target):
    # Only origin-form HTTP targets are accepted, not absolute URLs or fragments.
    if not target.startswith('/') or target.startswith('//') or any(ord(c)<32 or ord(c)==127 for c in target):
        raise ValueError('Invalid request target')
    parsed=urlsplit(target)
    path=unquote(parsed.path)
    if parsed.scheme or parsed.netloc or parsed.fragment or '\\' in path or any(ord(c)<32 or ord(c)==127 for c in path) or path.startswith('//') or '..' in PurePosixPath(path).parts:
        raise ValueError('Invalid request path')
    return path

def request_size(headers, method, limit=2_000_000):
    if headers.get('Transfer-Encoding') is not None:
        raise ValueError('Unsupported transfer encoding')
    lengths=headers.get_all('Content-Length',[])
    if len(lengths)>1 or (method=='POST' and not lengths):
        raise ValueError('Missing or ambiguous Content-Length')
    if not lengths:return 0
    raw=lengths[0]
    if not re.fullmatch(r'[0-9]{1,10}',raw):raise ValueError('Invalid Content-Length')
    length=int(raw)
    if length>limit:raise OverflowError('Request exceeds synthetic staging limit')
    if method!='POST' and length:raise ValueError('Unexpected request body')
    return length
