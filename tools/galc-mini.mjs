#!/usr/bin/env node
/**
 * galc —— 剧本编译器 CLI
 *
 *   node tools/galc-mini.mjs demos/demo/script/main.gal -o demos/demo/script/main.json
 *   node tools/galc-mini.mjs demos/demo/script/main.gal --check     # 只检查语法，不写文件
 *   node tools/galc-mini.mjs "script/**\/*.gal"                     # 批量
 *
 * 运行时的引擎也能直接吃 .gal 源码（parse 就在 mini/src/core/parser.js 里），
 * 编译成 JSON 只是为了：省掉手机上解析的时间、让语法错误在提交前就暴露。
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, resolve, basename } from 'node:path'
import { parseSafe } from '../mini/src/core/parser.js'

const args = process.argv.slice(2)
const outIndex = args.findIndex((a) => a === '-o' || a === '--out')
const outPath = outIndex >= 0 ? args[outIndex + 1] : null
// 收集输入文件时要跳过 -o 后面那个值，否则会把输出文件也当成剧本读一遍
const files = args.filter((a, i) => {
  if (a.startsWith('-')) return false
  // 有 -o 时要跳过它后面那个输出路径
  if (outIndex >= 0 && i === outIndex + 1) return false
  return true
})
const checkOnly = args.includes('--check') || args.includes('-c')
const quiet = args.includes('--quiet') || args.includes('-q')

if (!files.length) {
  console.error('用法: galc <剧本.gal> [-o 输出.json] [--check]')
  process.exit(1)
}

let failed = 0

for (const file of files) {
  const abs = resolve(process.cwd(), file)
  if (!existsSync(abs)) {
    console.error(`✗ 找不到剧本：${file}`)
    failed += 1
    continue
  }
  const source = await readFile(abs, 'utf8')
  const result = parseSafe(source, { file: basename(abs) })

  if (!result.ok) {
    failed += 1
    console.error(`✗ ${file}`)
    const lines = source.split(/\r?\n/)
    for (const err of result.errors.slice(0, 20)) {
      console.error(`  第 ${err.line} 行  ${err.message}`)
      if (err.line > 0 && err.line <= lines.length) {
        console.error(`    ${lines[err.line - 1].trim().slice(0, 100)}`)
      }
    }
    if (result.errors.length > 20) console.error(`  ……还有 ${result.errors.length - 20} 处`)
    continue
  }

  const { commands, labels, meta } = result.data
  const target = outPath
    ? resolve(process.cwd(), outPath)
    : abs.replace(/\.gal$/i, '.json')

  if (!checkOnly) {
    await mkdir(dirname(target), { recursive: true })
    const json = JSON.stringify({ meta, labels, commands })
    await writeFile(target, `${json}\n`, 'utf8')
  }

  if (!quiet) {
    const stat = meta.stats
    console.log(
      `✓ ${file}  ${stat.commands} 条指令 · ${stat.say} 句台词 · ${stat.labels} 个标签 · ${stat.choices} 个选择支`,
    )
    if (!checkOnly) console.log(`  → ${target}  (${(JSON.stringify(result.data).length / 1024).toFixed(1)} KB)`)
  }
}

process.exit(failed ? 1 : 0)
