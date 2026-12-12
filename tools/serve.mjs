#!/usr/bin/env node
/**
 * 本地静态服务器（零依赖）。手机连同一个 Wi-Fi 时，用局域网 IP 就能在真机上试。
 *
 *   node tools/serve.mjs            # 默认 5173
 *   node tools/serve.mjs 8080
 */

import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'
import { networkInterfaces } from 'node:os'

// 用法: node tools/serve.mjs [端口] [要服务的目录]
const port = Number(process.argv[2] || process.env.PORT || 5173)
const root = resolve(process.cwd(), process.argv[3] || '.')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.md': 'text/markdown; charset=utf-8',
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`)
    let pathname = decodeURIComponent(url.pathname)
    if (pathname === '/') pathname = '/index.html'
    const target = normalize(join(root, pathname))
    if (!target.startsWith(root)) {
      res.writeHead(403).end('forbidden')
      return
    }
    const info = await stat(target).catch(() => null)
    const file = info?.isDirectory() ? join(target, 'index.html') : target
    const body = await readFile(file)
    res.writeHead(200, {
      'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream',
      'cache-control': 'no-cache',
      // 本地联调时允许同一台机器的其它端口访问（例如 builda dev 的测试壳）
      'access-control-allow-origin': '*',
    })
    res.end(body)
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('404')
  }
})

server.listen(port, '0.0.0.0', () => {
  const nets = networkInterfaces()
  const lan = Object.values(nets)
    .flat()
    .filter((n) => n && n.family === 'IPv4' && !n.internal)
    .map((n) => n.address)
  console.log(`\n  galgame-h5 dev server\n`)
  console.log(`  本机    http://localhost:${port}`)
  for (const ip of lan) console.log(`  局域网  http://${ip}:${port}`)
  console.log('')
})
