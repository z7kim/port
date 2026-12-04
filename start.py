# larping | larping | larping
#!/usr/bin/env python3
"""Start the local server and open Space Station CN in the default browser."""
import argparse
import webbrowser

from server import make_server


def main():
    parser = argparse.ArgumentParser(description="Start RandomKZN Space Station CN locally")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    httpd = make_server(args.host, args.port)
    url = f"http://localhost:{httpd.server_port}/spacestationcn"
    print(f"Serving at {url}. Press Ctrl+C to stop.", flush=True)
    webbrowser.open(url, new=2)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.", flush=True)
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
