"""Render uchun proxy: mini ilova so'rovlarini SillyDev'dagi botga uzatadi.

Render'da kerakli o'zgaruvchi:  BOT_URL = http://IP:PORT   (oxirida / yo'q)
Ishga tushirish buyrug'i:       python proxy_server.py
"""
import os

import aiohttp
from aiohttp import web

BOT_URL = os.environ["BOT_URL"].rstrip("/")
PORT = int(os.getenv("PORT", "10000"))

PASS_REQ = {"range", "accept", "user-agent", "if-range"}
PASS_RESP = {
    "content-type", "content-length", "content-range", "accept-ranges",
    "cache-control", "access-control-allow-origin", "content-disposition",
}


async def proxy(request: web.Request) -> web.StreamResponse:
    url = BOT_URL + request.rel_url.raw_path_qs
    headers = {k: v for k, v in request.headers.items() if k.lower() in PASS_REQ}
    timeout = aiohttp.ClientTimeout(total=None, sock_connect=15, sock_read=90)
    try:
        async with aiohttp.ClientSession(timeout=timeout) as session:
            async with session.request(request.method, url, headers=headers) as r:
                resp = web.StreamResponse(
                    status=r.status,
                    headers={k: v for k, v in r.headers.items() if k.lower() in PASS_RESP},
                )
                await resp.prepare(request)
                async for chunk in r.content.iter_chunked(64 * 1024):
                    await resp.write(chunk)
                await resp.write_eof()
                return resp
    except (aiohttp.ClientError, ConnectionError, TimeoutError) as exc:
        print("PROXY XATO:", url.split("?")[0], repr(exc))
        return web.json_response(
            {"error": "bot_unreachable"},
            status=502,
            headers={"Access-Control-Allow-Origin": "*"},
        )


app = web.Application()
app.router.add_route("*", "/{tail:.*}", proxy)

if __name__ == "__main__":
    web.run_app(app, host="0.0.0.0", port=PORT)
