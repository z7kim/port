#!/usr/bin/env python3
"""Prepare the archived Unity WebGL capture for Vercel's static output."""
from __future__ import annotations

import html
import json
import os
import shutil
import sys
import urllib.parse
import urllib.request
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
PRODUCTION_HOST = "offlinekzn.vercel.app"
PATCH_PATHS = (
    "/js/hiHldlSY.js",
    "/js/L8QZ2x1y.js",
    "/v4/player/Build/ssrandomkzn.loader.js",
    "/v4/player/Build/WebGL-site.framework.js.br.js",
    "/v4/player/Build/ssrandomkzn.framework.js.br",
    "/v4/player/load-config.json",
    "/v4/player/StreamingAssets/aa/settings.json",
    "/v4/WebGL/catalog_content.json",
)


def origin_for_build() -> str:
    host = os.environ.get("VERCEL_PROJECT_PRODUCTION_URL") or os.environ.get("VERCEL_URL") or PRODUCTION_HOST
    if host.startswith(("https://", "http://")):
        return host.rstrip("/")
    return "https://" + host.rstrip("/")


def cache_version() -> str:
    """Use the Git commit as a browser-cache key for versioned Unity binaries."""
    return (os.environ.get("VERCEL_GIT_COMMIT_SHA") or "local")[:12]


def ensure_lfs_objects_are_present() -> None:
    candidates = list((ROOT / "original").rglob("*.br")) + list((ROOT / "original").rglob("*.randomkzn"))
    pointer_marker = b"version https://git-lfs.github.com/spec/v1"
    pointers = []
    for path in candidates:
        with path.open("rb") as source:
            if source.read(160).startswith(pointer_marker):
                pointers.append(path.relative_to(ROOT).as_posix())
    if pointers:
        raise RuntimeError(
            "Vercel received Git LFS pointer files instead of build assets. "
            "Enable Git LFS in the Vercel project's Git settings and redeploy.\n - "
            + "\n - ".join(pointers)
        )


def hydrate_lfs_objects() -> None:
    """Download public Git LFS objects when a build service checks out pointers."""
    candidates = list((ROOT / "original").rglob("*.br")) + list((ROOT / "original").rglob("*.randomkzn"))
    base = "https://media.githubusercontent.com/media/MRLana69/QQpenguin/main/"
    for path in candidates:
        with path.open("rb") as source:
            if not source.read(160).startswith(b"version https://git-lfs.github.com/spec/v1"):
                continue
        relative = path.relative_to(ROOT).as_posix()
        url = base + urllib.parse.quote(relative, safe="/")
        print(f"Downloading Git LFS object {relative} from GitHub")
        request = urllib.request.Request(url, headers={"User-Agent": "offlinekzn-build/1.0"})
        with urllib.request.urlopen(request, timeout=300) as response, path.open("wb") as target:
            shutil.copyfileobj(response, target)


def patch_mobile_runtime() -> None:
    """Reduce mobile render resolution without changing desktop settings."""
    wrapper_path = DIST / "original/ss.randomkzn.com/js/hiHldlSY.js"
    wrapper = wrapper_path.read_text(encoding="utf-8")
    mobile_marker = (
        "window.matchMedia&&window.matchMedia('(pointer: coarse)').matches&&!n.devicePixelRatio&&"
        "(n.devicePixelRatio=Math.min(window.devicePixelRatio||1,1.5))"
    )
    mobile_patch = (
        "((window.matchMedia&&window.matchMedia('(pointer: coarse)').matches)||"
        "/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent))&&"
        "(n.devicePixelRatio=Math.min(window.devicePixelRatio||1,1.0))"
    )
    if wrapper.count(mobile_marker) != 1:
        raise RuntimeError("Unity mobile pixel-ratio marker was not found exactly once")
    wrapper_path.write_text(wrapper.replace(mobile_marker, mobile_patch, 1), encoding="utf-8")


def add_unity_preloads() -> None:
    """Start fetching critical Unity binaries while the HTML/JS bootstrap runs."""
    # Vercel serves /v4/player through the rewrite in vercel.json, so the
    # transformed file lives under the archived CDN tree in the static output.
    # Reading the public URL here made every build fail after the copy step.
    config_path = DIST / "original/cdn.ss.randomkzn.com/v4/player/load-config.json"
    config = json.loads(config_path.read_text(encoding="utf-8"))
    index_path = DIST / "index.html"
    document = index_path.read_text(encoding="utf-8")
    if 'id="unity-critical-preloads"' in document:
        return

    assets = ("dataUrl", "codeUrl", "frameworkUrl")
    links = []
    for key in assets:
        url = config.get(key)
        if not isinstance(url, str) or not url:
            raise RuntimeError(f"Unity load config is missing {key}")
        links.append(
            f'<link rel="preload" as="fetch" href="{html.escape(url, quote=True)}" '
            'crossorigin="anonymous" fetchpriority="high">'
        )

    marker = "</head>"
    if document.count(marker) != 1:
        raise RuntimeError("Expected exactly one closing head tag in index.html")
    preload_block = (
        '  <link id="unity-critical-preloads" rel="preload" as="fetch" '
        f'href="{html.escape(config["dataUrl"], quote=True)}" '
        'crossorigin="anonymous" fetchpriority="high">\n'
        + "\n".join(links[1:])
        + "\n"
    )
    document = document.replace(marker, preload_block + marker, 1)
    index_path.write_text(document, encoding="utf-8")


def main() -> None:
    sys.path.insert(0, str(ROOT))
    import server

    server.validate_build()
    hydrate_lfs_objects()
    ensure_lfs_objects_are_present()

    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir(parents=True)
    for item in ("index.html", "offline", "original", "api-cache"):
        source = ROOT / item
        target = DIST / item
        if source.is_dir():
            shutil.copytree(source, target)
        elif source.is_file():
            shutil.copy2(source, target)
        else:
            raise FileNotFoundError(source)

    origin = origin_for_build()
    handler = object.__new__(server.Handler)
    handler.headers = {"X-Forwarded-Proto": "https", "Host": origin.removeprefix("https://").removeprefix("http://")}
    handler.server = SimpleNamespace(server_port=443)

    for request_path in PATCH_PATHS:
        body, _content_type = server.Handler.response_override(handler, request_path)
        if body is None:
            raise RuntimeError(f"No static transformation was produced for {request_path}")
        if request_path == "/v4/player/load-config.json":
            config = json.loads(body)
            version = cache_version()
            for key in ("loaderUrl", "dataUrl", "frameworkUrl", "codeUrl"):
                url = config.get(key)
                if url:
                    separator = "&" if "?" in url else "?"
                    config[key] = f"{url}{separator}v={version}"
            body = json.dumps(config, separators=(",", ":")).encode()
        source_path = Path(server.Handler.translate_path(handler, request_path))
        relative_path = source_path.relative_to(ROOT)
        target_path = DIST / relative_path
        target_path.parent.mkdir(parents=True, exist_ok=True)
        target_path.write_bytes(body)

    add_unity_preloads()
    patch_mobile_runtime()
    print(f"Vercel static output created at {DIST} for {origin}")
    print(f"Applied {len(PATCH_PATHS)} response transformations and mobile loading patches; LFS assets are present.")


if __name__ == "__main__":
    main()
