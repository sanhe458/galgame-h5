import test from 'node:test'
import assert from 'node:assert/strict'

import {
  evaluate,
  compileExpression,
  truthy,
  numOf,
  validateExpression,
} from '../mini/src/core/expression.js'

test('四则运算与优先级', () => {
  assert.equal(evaluate('1 + 2 * 3'), 7)
  assert.equal(evaluate('(1 + 2) * 3'), 9)
  assert.equal(evaluate('10 / 4'), 2.5)
  assert.equal(evaluate('7 % 3'), 1)
  assert.equal(evaluate('-3 + 1'), -2)
})

test('比较与逻辑', () => {
  assert.equal(evaluate('3 >= 3'), true)
  assert.equal(evaluate('3 > 4'), false)
  assert.equal(evaluate('1 == 1 && 2 != 3'), true)
  assert.equal(evaluate('false || true'), true)
  assert.equal(evaluate('!false'), true)
  assert.equal(evaluate('"a" == "a"'), true)
})

test('未定义变量按 0 处理', () => {
  assert.equal(evaluate('score >= 3', {}), false)
  assert.equal(evaluate('score + 1', {}), 1)
  assert.equal(evaluate('score == 0', {}), true)
})

test('字符串拼接与变量', () => {
  assert.equal(evaluate('"第" + n + "章"', { n: 2 }), '第2章')
  assert.equal(evaluate('name', { name: '雪乃' }), '雪乃')
})

test('内置函数', () => {
  assert.equal(evaluate('min(3, 5)'), 3)
  assert.equal(evaluate('max(3, 5)'), 5)
  assert.equal(evaluate('clamp(10, 0, 8)'), 8)
  assert.equal(evaluate('len("abcd")'), 4)
  assert.equal(evaluate('len("雪乃")'), 2)
  assert.equal(evaluate('int(3.9)'), 3)
  assert.equal(evaluate('str(12)'), '12')
  assert.equal(evaluate('has(flag)', { flag: true }), true)
  assert.equal(evaluate('has(flag)', { flag: 0 }), false)
})

test('真值语义', () => {
  assert.equal(truthy('false'), true) // 非空字符串算真
  assert.equal(truthy(''), false)
  assert.equal(truthy(0), false)
  assert.equal(truthy([]), false)
  assert.equal(truthy([1]), true)
  assert.equal(truthy(null), false)
  assert.equal(numOf('12'), 12)
  assert.equal(numOf('abc'), 0)
})

test('编译缓存返回同一函数', () => {
  const a = compileExpression('1 + 1')
  const b = compileExpression('1 + 1')
  assert.equal(a, b)
})

test('语法错误给出可读信息', () => {
  assert.match(validateExpression('1 +'), /表达式不完整|无法识别/)
  assert.match(validateExpression('(1 + 2'), /期望/)
  assert.match(validateExpression('"未闭合'), /字符串没有闭合/)
  assert.equal(validateExpression('1 + 2'), null)
})

test('空表达式视为恒真（用于没有条件的选项）', () => {
  assert.equal(evaluate(''), true)
})
