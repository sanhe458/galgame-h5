import test from 'node:test'
import assert from 'node:assert/strict'

import { parse, parseSafe, parseChoiceOption, splitArgs } from '../mini/src/core/parser.js'

const basic = `
# 注释行应被忽略
@label start
@bg room fade 0.5
@char yuki smile center fade 0.3
旁白第一句。
yuki: 角色台词。
@set score = 1
@wait 0.2
@jump next

@label next
@hide yuki fade 0.2
@bgm bgm/main 0.6
@sfx sfx/step
@end
`

test('基础指令与标签', () => {
  const { commands, labels } = parse(basic, { file: 'basic.gal' })
  assert.equal(labels.start, 0)
  assert.ok(labels.next > 0)
  assert.deepEqual(
    commands.map((c) => c.op),
    ['bg', 'char', 'say', 'say', 'set', 'wait', 'jump', 'hide', 'bgm', 'sfx', 'end'],
  )
  assert.equal(commands[0].asset, 'room')
  assert.equal(commands[0].duration, 0.5)
  assert.equal(commands[1].id, 'yuki')
  assert.equal(commands[1].expr, 'smile')
  assert.equal(commands[1].pos, 'center')
  assert.equal(commands[2].who, null)
  assert.equal(commands[3].who, 'yuki')
  assert.equal(commands[3].text, '角色台词。')
  assert.equal(commands[4].target, 'score')
  assert.equal(commands[4].operator, '=')
})

test('跳转目标被回填成索引', () => {
  const { commands, labels } = parse(basic)
  const jump = commands.find((c) => c.op === 'jump')
  assert.equal(jump.target, labels.next)
})

test('if / elif / else 展平成条件跳转', () => {
  const src = `
@if score >= 3
好结局。
@elif score >= 1
普通结局。
@else
坏结局。
@endif
结尾。
`
  const { commands } = parse(src)
  const ops = commands.map((c) => c.op)
  assert.deepEqual(ops, ['jumpifnot', 'say', 'jump', 'jumpifnot', 'say', 'jump', 'say', 'say'])
  // 两层条件跳转都指向"下一个分支的起点"
  assert.equal(commands[0].target, 3)
  assert.equal(commands[3].target, 6)
  assert.equal(commands[1].text, '好结局。')
  assert.equal(commands[4].text, '普通结局。')
  assert.equal(commands[6].text, '坏结局。')
  // 两个 end-jump 都跳到"结尾。"那条指令（索引 7）
  assert.equal(commands[2].target, 7)
  assert.equal(commands[5].target, 7)
})

test('嵌套 if', () => {
  const src = `
@if a
@if b
两层都真。
@endif
@endif
`
  const { commands } = parse(src)
  assert.equal(commands.filter((c) => c.op === 'jumpifnot').length, 2)
  // 两个 if 都没有 else 分支，所以不需要额外的 end-jump
  assert.equal(commands.filter((c) => c.op === 'jump').length, 0)
})

test('选择支：文字、条件、赋值、跳转', () => {
  const src = `
@choice 要一起去吗？
- 「好啊」 -> good
- 「算了」 -> bad [if trust >= 2]
- 「先整理东西」 -> bad {set trust = trust + 1}
@label good
好。
@label bad
坏。
`
  const { commands, labels } = parse(src)
  const choice = commands.find((c) => c.op === 'choice')
  assert.equal(choice.prompt, '要一起去吗？')
  assert.equal(choice.options.length, 3)
  assert.equal(choice.options[0].text, '「好啊」')
  assert.equal(choice.options[0].target, labels.good)
  assert.equal(choice.options[1].cond, 'trust >= 2')
  assert.equal(choice.options[2].set, 'trust = trust + 1')
  assert.equal(choice.options[1].target, labels.bad)
})

test('选项解析的三种修饰可以叠加', () => {
  const errors = []
  const opt = parseChoiceOption('- 一起去 -> roof [if trust > 0] {set trust = trust + 2}', 1, errors)
  assert.equal(opt.text, '一起去')
  assert.equal(opt.target, 'roof')
  assert.equal(opt.cond, 'trust > 0')
  assert.equal(opt.set, 'trust = trust + 2')
  assert.equal(errors.length, 0)
})

test('缺跳转目标要报错', () => {
  const errors = []
  parseChoiceOption('- 没有目标', 3, errors)
  assert.equal(errors.length, 1)
  assert.match(errors[0].message, /缺少/)
})

test('错误收集：标签重复 / 目标不存在 / if 未闭合', () => {
  const bad1 = parseSafe('@label a\n@label a\n')
  assert.equal(bad1.ok, false)
  assert.match(bad1.errors[0].message, /重复/)

  const bad2 = parseSafe('@jump nowhere\n')
  assert.equal(bad2.ok, false)
  assert.match(bad2.errors[0].message, /不存在/)

  const bad3 = parseSafe('@if x\n文字。\n')
  assert.equal(bad3.ok, false)
  assert.match(bad3.errors[0].message, /@endif/)

  const bad4 = parseSafe('@choice\n@label a\n')
  assert.equal(bad4.ok, false)
  assert.match(bad4.errors[0].message, /@choice/)
})

test('参数按空白切分且支持引号', () => {
  assert.deepEqual(splitArgs('a b c'), ['a', 'b', 'c'])
  assert.deepEqual(splitArgs('"带 空格" c'), ['带 空格', 'c'])
  assert.deepEqual(splitArgs("name='x y'"), ['name=x y'])
})

test('@char 的参数顺序无关', () => {
  const { commands } = parse('@char ren left x1.2 slide 0.6\n')
  const c = commands[0]
  assert.equal(c.id, 'ren')
  assert.equal(c.pos, 'left')
  assert.equal(c.scale, 1.2)
  assert.equal(c.transition, 'slide')
  assert.equal(c.duration, 0.6)
})

test('台词里的花括号必须配对', () => {
  const r = parseSafe('yuki: 你好 {w=300\n')
  assert.equal(r.ok, false)
  assert.match(r.errors[0].message, /花括号/)
})

test('统计信息', () => {
  const { meta } = parse(basic)
  assert.equal(meta.formatVersion, 1)
  assert.equal(meta.stats.say, 2)
  assert.equal(meta.stats.labels, 2)
  assert.ok(meta.stats.commands > 0)
})
