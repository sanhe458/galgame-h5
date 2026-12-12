/**
 * 全局弹窗（对应 WebGAL 的 globalDialog）
 *
 * 手机上 window.confirm 的样式不受控、有些 WebView 还会被拦截，
 * 所以覆盖存档、读取进度、退出确认这些一律走自绘弹窗。
 */

import { el } from '../core/dom.js'

export function createDialogLayer(mount) {
  const layer = el('div', { class: 'gal-dialog-layer', role: 'dialog', 'aria-modal': 'true' })
  mount.append(layer)
  return layer
}

/**
 * @param {HTMLElement} layer
 * @param {{title?: string, message?: string, okText?: string, cancelText?: string, danger?: boolean}} options
 * @returns {Promise<boolean>}
 */
export function confirm(layer, options = {}) {
  return new Promise((resolve) => {
    const wrap = el('div', { class: 'gal-dialog' })
    const box = el('div', { class: 'gal-dialog-box' })
    if (options.title) box.append(el('div', { class: 'gal-dialog-title', text: options.title }))
    if (options.message) box.append(el('div', { class: 'gal-dialog-message', text: options.message }))
    const row = el('div', { class: 'gal-dialog-actions' })

    const close = (value) => {
      wrap.classList.remove('is-visible')
      setTimeout(() => wrap.remove(), 160)
      resolve(value)
    }

    if (options.cancelText !== null) {
      const cancel = el('button', {
        class: 'gal-btn',
        type: 'button',
        text: options.cancelText || '取消',
      })
      cancel.addEventListener('click', () => close(false))
      row.append(cancel)
    }
    const ok = el('button', {
      class: `gal-btn gal-btn-primary${options.danger ? ' is-danger' : ''}`,
      type: 'button',
      text: options.okText || '确定',
    })
    ok.addEventListener('click', () => close(true))
    row.append(ok)

    box.append(row)
    wrap.append(box)
    layer.append(wrap)
    requestAnimationFrame(() => wrap.classList.add('is-visible'))
    ok.focus?.()
  })
}

/** 单按钮提示，等价于 alert */
export function alertDialog(layer, message, options = {}) {
  return confirm(layer, { ...options, message, cancelText: null, okText: options.okText || '知道了' })
}
