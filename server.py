# larping | larping | larping
#!/usr/bin/env python3
"""Local HTTP server for the archived RandomKZN Paris CN WebGL capture."""
from __future__ import annotations

import argparse
import json
import mimetypes
import os
from typing import Any
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
ORIGINAL = ROOT / "original"
CDN = ORIGINAL / "cdn.ss.randomkzn.com"
SITE = ORIGINAL / "ss.randomkzn.com"
AVAILABLE_BUNDLES = {
    "7fdd863f72781b146bb688116c462438_monoscripts_7e5f75852a01a5d3682edbdc2db873e2.bundle":
        "7fdd863f72781b146bb688116c462438_monoscripts_7e5f75852a01a5d3682edbdc2db873e2.randomkzn",
    "7fdd863f72781b146bb688116c462438_unitybuiltinshaders_645a2a53c0611182dad7e5ba806538cf.bundle":
        "7fdd863f72781b146bb688116c462438_unitybuiltinshaders_645a2a53c0611182dad7e5ba806538cf.randomkzn",
    "themes.pariscn__a11dc648a105d54f4371b752d14c79c0.bundle":
        "themes.pariscn__a11dc648a105d54f4371b752d14c79c0.randomkzn",
    "themes.spacestationcn__3fba5ec4ecfcb55c774820adc7d81c43.bundle":
        "themes.spacestationcn__3fba5ec4ecfcb55c774820adc7d81c43.randomkzn",
    "themes.shared__49f867a9165ee4e2189228a14c76b199.bundle":
        "themes.shared__49f867a9165ee4e2189228a14c76b199.randomkzn",
}

# Os arquivos arquivados permanecem intactos, mas a cópia offline não deve
# servir scripts de salas, direct connection ou a injeção móvel online.
BLOCKED_MULTIPLAYER_PATHS = {
    "/js/RGCClZxW.js", "/js/room.js", "/js/direct.js",
    "/room.js", "/direct.js", "/player/room.js", "/player/direct.js",
    "/ssmultiplayer/player/room.js", "/ssmultiplayer/player/direct.js",
}

mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/octet-stream", ".data")
mimetypes.add_type("application/octet-stream", ".randomkzn")
mimetypes.add_type("application/octet-stream", ".bundle")
mimetypes.add_type("application/json", ".json")
mimetypes.add_type("font/woff2", ".woff2")

CACHE_VERSION = "v4-20261205"
LONG_CACHE = "public, max-age=31536000, immutable"
SHORT_CACHE = "public, max-age=300, must-revalidate"


def localize_string(value: str, origin: str) -> str:
    prefix = "https://cdn.ss.randomkzn.com"
    if not value.startswith(prefix + "/"):
        return value
    path = urlsplit(value).path
    leaf = path.rsplit("/", 1)[-1]
    if leaf in AVAILABLE_BUNDLES:
        path = path[: -len(leaf)] + AVAILABLE_BUNDLES[leaf]
    return origin + path


def rewrite_tree(value: Any, origin: str) -> Any:
    if isinstance(value, dict):
        result = {key: rewrite_tree(item, origin) for key, item in value.items()}
        if result.get("contentUrl") == "https://cdn.ss.randomkzn.com/v4/WebGL":
            result["contentUrl"] = origin + "/v4/WebGL"
        return result
    if isinstance(value, list):
        return [rewrite_tree(item, origin) for item in value]
    if isinstance(value, str):
        return localize_string(value, origin)
    return value


def request_origin(handler) -> str:
    """Return the browser-facing origin, including HTTPS reverse-proxy forwarding."""
    scheme = handler.headers.get("X-Forwarded-Proto", "http").split(",", 1)[0].strip().lower()
    if scheme not in ("http", "https"):
        scheme = "http"
    host = handler.headers.get("Host", f"localhost:{handler.server.server_port}")
    return f"{scheme}://{host}"


class Handler(SimpleHTTPRequestHandler):
    server_version = "RandomKZNLocal/1.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def translate_path(self, path: str) -> str:
        url_path = urlsplit(path).path
        if url_path in ("/", "/index.html", "/spacestationcn", "/spacestationcn/"):
            return str(ROOT / "index.html")
        if url_path == "/icon/favicon.svg":
            return str(SITE / "icon" / "subway" / "favicon.svg")
        if url_path in ("/service-worker.js", "/manus-routes.json"):
            return str(ROOT / url_path.lstrip("/"))
        parts = Path(url_path.lstrip("/")).parts
        if not parts or any(part in (".", "..") for part in parts):
            return str(ROOT / "__not_found__")
        first = parts[0]
        if first in ("v4", "WebGL", "player"):
            if first == "WebGL":
                rel = Path("v4") / "WebGL" / Path(*parts[1:])
            elif first == "player":
                rel = Path("v4") / "player" / Path(*parts[1:])
            else:
                rel = Path(*parts)
            return str(CDN / rel)
        if first == "offline":
            return str(ROOT / "offline" / Path(*parts[1:]))
        if first in ("js", "css", "fonts", "locales", "icon", "images"):
            return str(SITE.joinpath(*parts))
        if first in ("ss.randomkzn.com", "cdn.ss.randomkzn.com"):
            base = ORIGINAL / first
            return str(base.joinpath(*parts[1:]))
        return str(ROOT / "__not_found__")

    def response_override(self, request_path: str):
        path = urlsplit(request_path).path
        file_path = Path(self.translate_path(request_path))
        if path == "/js/hiHldlSY.js":
            bootstrap = file_path.read_bytes()
            ending = b"})}}();"
            if not bootstrap.endswith(ending):
                raise RuntimeError("Expected Unity bootstrap ending was not found")
            # The captured script defines n() but never calls it, so no canvas or loader is created.
            # Invoke that initializer inside its closure without modifying the archived original.
            bootstrap = bootstrap[:-len(ending)] + b"})}n();}();"
            return bootstrap, "application/javascript"
        loader_markers = {
            "/js/L8QZ2x1y.js": (
                "n(.9*(a?(a-c-(i?d*(i-o)/i:0))/a:0))",
                "var progressValue=.9*(a?(a-c-(i?d*(i-o)/i:0))/a:0);"
                "n(progressValue);"
                'try{window.dispatchEvent(new CustomEvent("unity-download-progress",'
                "{detail:{progress:progressValue,files:s.downloadProgress}}))}catch(progressEventError){}",
            ),
            "/v4/player/Build/ssrandomkzn.loader.js": (
                "c(.9*(a?(a-s-(o?i*(o-r)/o:0))/a:0))",
                "var progressValue=.9*(a?(a-s-(o?i*(o-r)/o:0))/a:0);"
                "c(progressValue);"
                'try{window.dispatchEvent(new CustomEvent("unity-download-progress",'
                "{detail:{progress:progressValue,files:l.downloadProgress}}))}catch(progressEventError){}",
            ),
        }
        if path in loader_markers:
            marker, replacement = loader_markers[path]
            loader = file_path.read_text(encoding="utf-8")
            if loader.count(marker) != 1:
                raise RuntimeError(f"Unity progress callback marker was not found exactly once in {path}")
            patched = loader.replace(marker, replacement, 1)
            return patched.encode("utf-8"), "application/javascript; charset=utf-8"
        api_targets = {
            "/api/verify": "https://api.randomkzn.com/verify?domain=ss.randomkzn.com",
            "/api/wordhunt": "https://api.randomkzn.com/wordhunt",
        }
        if path in api_targets:
            fallback = ROOT / "api-cache" / ("verify.txt" if path.endswith("verify") else "wordhunt.json")
            # A cópia local nunca consulta os endpoints públicos. As APIs
            # opcionais usam somente snapshots distribuídos com esta build.
            if fallback.is_file():
                content_type = "text/plain; charset=utf-8" if path.endswith("verify") else "application/json"
                return fallback.read_bytes(), content_type
            return b"offline", "text/plain; charset=utf-8"
        if path == "/v4/player/Build/WebGL-site.framework.js.br.js":
            # This is the ABI-compatible framework for the shipped Wasm.  The
            # original export still exposes the multiplayer bridge; its
            # MpGoTo implementation navigates to the live site when the
            # offline build starts.  Keep the bridge symbols available but
            # make them inert so local play cannot leave this page.
            framework = file_path.read_bytes()
            original_goto = b'function _MpGoTo(urlPtr){var url=UTF8ToString(urlPtr);try{window.top.location.replace(url)}catch(e){window.location.replace(url)}}'
            local_goto = b'function _MpGoTo(urlPtr){var url=UTF8ToString(urlPtr);console.info("[RandomKZN local] suppressed multiplayer navigation: "+url)}'
            if original_goto not in framework:
                raise RuntimeError("Compatible Unity framework multiplayer bridge was not found")
            framework = framework.replace(original_goto, local_goto, 1)
            # BrowserGuard usa Application.absoluteURL, que no WebGL chega por
            # este bridge. Retornar uma URL canônica impede que um host público
            # encaminhado seja confundido com uma página inválida.
            document_url = b'function _JS_SystemInfo_GetDocumentURL(buffer,bufferSize){if(buffer)stringToUTF8(document.URL,buffer,bufferSize);return lengthBytesUTF8(document.URL)}'
            local_document_url = b'function _JS_SystemInfo_GetDocumentURL(buffer,bufferSize){var url="https://ss.randomkzn.com/spacestationcn";if(buffer)stringToUTF8(url,buffer,bufferSize);return lengthBytesUTF8(url)}'
            if document_url not in framework:
                raise RuntimeError("Document URL bridge was not found in compatible framework")
            framework = framework.replace(document_url, local_document_url, 1)
            return framework, "application/javascript"
        if path == "/v4/player/Build/ssrandomkzn.framework.js.br":
            framework = file_path.read_bytes()
            web_request_create = (
                b'function _JS_WebRequest_Create(url,method){var _url=UTF8ToString(url);'
                b'var _method=UTF8ToString(method);var abortController=new AbortController;'
            )
            local_web_request_create = (
                b'function _JS_WebRequest_Create(url,method){var _url=UTF8ToString(url);'
                b'if(_url.indexOf("https://api.randomkzn.com/verify")===0){_url="/api/verify"}'
                b'else if(_url==="https://api.randomkzn.com/wordhunt"){_url="/api/wordhunt"}'
                b'var _method=UTF8ToString(method);var abortController=new AbortController;'
            )
            domain_getter = (
                b'function _GetPageDomain(){var domain=window.location.hostname;'
                b'var bufferSize=lengthBytesUTF8(domain)+1;var buffer=_malloc(bufferSize);'
                b'stringToUTF8(domain,buffer,bufferSize);return buffer}'
            )
            local_domain_getter = (
                b'function _GetPageDomain(){var domain=window.location.hostname;'
                b'if(domain==="localhost"||domain==="127.0.0.1"||domain.endsWith(".manus.computer")){domain="ss.randomkzn.com"}'
                b'var bufferSize=lengthBytesUTF8(domain)+1;var buffer=_malloc(bufferSize);'
                b'stringToUTF8(domain,buffer,bufferSize);return buffer}'
            )
            port_getter = (
                b'function _GetPagePort(){var port=window.location.port||"";'
                b'var bufferSize=lengthBytesUTF8(port)+1;var buffer=_malloc(bufferSize);'
                b'stringToUTF8(port,buffer,bufferSize);return buffer}'
            )
            local_port_getter = (
                b'function _GetPagePort(){var host=window.location.hostname;'
                b'var port=(host==="localhost"||host==="127.0.0.1"||host.endsWith(".manus.computer"))?"":(window.location.port||"");'
                b'var bufferSize=lengthBytesUTF8(port)+1;var buffer=_malloc(bufferSize);'
                b'stringToUTF8(port,buffer,bufferSize);return buffer}'
            )
            redirect_call = (
                b'function _RedirectToURL(urlPtr){var url=UTF8ToString(urlPtr);'
                b'window.location.href=url}'
            )
            local_call = (
                b'function _RedirectToURL(urlPtr){var url=UTF8ToString(urlPtr);'
                b'if(url==="https://ss.randomkzn.com/"){console.info("[RandomKZN local] '
                b'suppressed authorized homepage redirect");return}window.location.href=url}'
            )
            expected = (web_request_create, domain_getter, port_getter, redirect_call)
            if any(item not in framework for item in expected):
                raise RuntimeError("Expected Unity local-origin bridges were not found")
            framework = framework.replace(web_request_create, local_web_request_create, 1)
            framework = framework.replace(domain_getter, local_domain_getter, 1)
            framework = framework.replace(port_getter, local_port_getter, 1)
            framework = framework.replace(redirect_call, local_call, 1)
            return framework, "application/javascript"
        if path == "/v4/player/load-config.json":
            config = json.loads(file_path.read_text(encoding="utf-8"))
            origin = request_origin(self)
            # Do not set companyName here. Unity switches to its IndexedDB-backed
            # UnityCache when both companyName and productName are present. That
            # cache can retain a partial/stale binary on desktop and the runtime
            # then falls back to "both async and sync fetching of the wasm failed".
            # Without companyName the loader uses a direct fetch for each build
            # artifact, while the browser HTTP cache still handles re-use safely.
            config["loaderUrl"] = f"{origin}/v4/player/Build/ssrandomkzn.loader.js?v={CACHE_VERSION}"
            config["dataUrl"] = f"{origin}/v4/player/Build/ssrandomkzn.data.br?v={CACHE_VERSION}"
            config["codeUrl"] = f"{origin}/v4/player/Build/ssrandomkzn.wasm.br?v={CACHE_VERSION}"
            config["streamingAssetsUrl"] = f"{origin}/v4/player/StreamingAssets"
            config["contentUrl"] = origin + "/v4/WebGL"
            # The captured ssrandomkzn framework uses module "a", but the
            # shipped Wasm imports "env" and "wasi_snapshot_preview1".
            # The adjacent WebGL-site framework matches that ABI.
            config["frameworkUrl"] = f"{origin}/v4/player/Build/WebGL-site.framework.js.br.js?v={CACHE_VERSION}"
            return json.dumps(config, separators=(",", ":")).encode(), "application/json; charset=utf-8"
        if path in ("/v4/player/StreamingAssets/aa/settings.json", "/v4/WebGL/catalog_content.json"):
            data = json.loads(file_path.read_text(encoding="utf-8"))
            origin = request_origin(self)
            data = rewrite_tree(data, origin)
            if path.endswith("/settings.json"):
                for location in data.get("m_CatalogLocations", []):
                    if "AddressablesMainContentCatalog" in location.get("m_Keys", []):
                        location["m_InternalId"] = origin + "/v4/WebGL/catalog_content.json"
                data["m_IsLocalCatalogInBundle"] = False
            return json.dumps(data, separators=(",", ":")).encode(), "application/json; charset=utf-8"
        return None, None

    def _serve(self, head_only=False):
        request_path = urlsplit(self.path).path
        if request_path in BLOCKED_MULTIPLAYER_PATHS:
            self.send_response(410)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", "0")
            self.end_headers()
            self.log_request(410)
            return
        file_path = Path(self.translate_path(self.path))
        synthetic_path = request_path in ("/api/verify", "/api/wordhunt")
        if not file_path.is_file() and not synthetic_path:
            self.send_error(404, "File not found")
            return
        body, content_type = self.response_override(self.path)
        if body is None:
            size = file_path.stat().st_size
            content_type = self.guess_type(str(file_path)) or "application/octet-stream"
            name = file_path.name
            if name.endswith(".framework.js.br"):
                content_type = "application/javascript"
            elif name.endswith(".wasm.br"):
                content_type = "application/wasm"
            elif name.endswith(".data.br"):
                content_type = "application/octet-stream"
            elif name.endswith(".br"):
                content_type = "application/octet-stream"
        else:
            size = len(body)
        content_type = content_type or "application/octet-stream"
        start, end, status = 0, max(0, size - 1), 200
        range_header = self.headers.get("Range")
        if range_header:
            try:
                unit, spec = range_header.split("=", 1)
                if unit.strip().lower() != "bytes" or "," in spec:
                    raise ValueError
                left, right = spec.split("-", 1)
                if left:
                    start, end = int(left), int(right) if right else size - 1
                else:
                    start = max(0, size - int(right))
                if start < 0 or start >= size or end < start:
                    raise ValueError
                end, status = min(end, size - 1), 206
            except ValueError:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.end_headers()
                self.log_request(416)
                return
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Accept-Ranges", "bytes")
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        if body is None and file_path.name.endswith(".br"):
            self.send_header("Content-Encoding", "br")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Range, Content-Type")
        self.send_header("Cross-Origin-Resource-Policy", "cross-origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        if request_path in ("/", "/index.html", "/spacestationcn", "/spacestationcn/"):
            self.send_header("Cross-Origin-Opener-Policy", "same-origin")
            self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
            self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        elif request_path in ("/service-worker.js", "/v4/player/load-config.json", "/v4/player/StreamingAssets/aa/settings.json", "/v4/WebGL/catalog_content.json"):
            self.send_header("Cache-Control", SHORT_CACHE)
        elif request_path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        else:
            self.send_header("Cache-Control", LONG_CACHE)
        self.end_headers()
        if not head_only:
            if body is not None:
                self.wfile.write(body[start : end + 1])
            else:
                with file_path.open("rb") as stream:
                    stream.seek(start)
                    remaining = end - start + 1
                    while remaining:
                        chunk = stream.read(min(1024 * 1024, remaining))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        remaining -= len(chunk)
        self.log_request(status)

    def do_GET(self):
        if urlsplit(self.path).path == "/healthz":
            body = b"ok\n"
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            self.log_request(200)
            return
        self._serve()

    def do_HEAD(self):
        if urlsplit(self.path).path == "/healthz":
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", "3")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.log_request(200)
            return
        self._serve(head_only=True)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Range, Content-Type")
        self.send_header("Access-Control-Max-Age", "86400")
        self.end_headers()


def validate_build() -> None:
    """Fail early with actionable paths if the extracted archive is incomplete."""
    required = (
        ROOT / "index.html",
        SITE / "js" / "hiHldlSY.js",
        SITE / "js" / "L8QZ2x1y.js",
        CDN / "v4" / "player" / "load-config.json",
        CDN / "v4" / "player" / "Build" / "ssrandomkzn.loader.js",
        CDN / "v4" / "player" / "Build" / "ssrandomkzn.framework.js.br",
        CDN / "v4" / "player" / "Build" / "ssrandomkzn.wasm.br",
        CDN / "v4" / "player" / "Build" / "ssrandomkzn.data.br",
        CDN / "v4" / "player" / "StreamingAssets" / "aa" / "settings.json",
        CDN / "v4" / "WebGL" / "catalog_content.json",
        CDN / "v4" / "WebGL" / "themes.spacestationcn__3fba5ec4ecfcb55c774820adc7d81c43.randomkzn",
        CDN / "v4" / "WebGL" / "themes.shared__49f867a9165ee4e2189228a14c76b199.randomkzn",
    )
    missing = [str(path.relative_to(ROOT)) for path in required if not path.is_file()]
    if missing:
        raise FileNotFoundError(
            "Build incompleta; extraia todas as pastas do ZIP. Arquivos ausentes:\n - "
            + "\n - ".join(missing)
        )


def make_server(host="127.0.0.1", port=8000):
    validate_build()
    return ThreadingHTTPServer((host, port), Handler)


def main():
    parser = argparse.ArgumentParser(description="Serve the local RandomKZN Space Station CN capture")
    parser.add_argument("--host", default=os.environ.get("HOST", "0.0.0.0"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "3000")))
    args = parser.parse_args()
    httpd = make_server(args.host, args.port)
    print(f"Serving at http://localhost:{httpd.server_port}/spacestationcn", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.", flush=True)
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
