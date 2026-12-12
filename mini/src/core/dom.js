/** 一点点 DOM 便利函数，避免为了 3 行代码引一个框架 */

export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue
    if (key === 'class') node.className = value
    else if (key === 'style' && typeof value === 'object') {
      for (const [prop, val] of Object.entries(value)) {
        // CSS 自定义属性只能走 setProperty，直接赋值给 style 不会生效
        if (prop.startsWith('--')) node.style.setProperty(prop, String(val))
        else node.style[prop] = val
      }
    }
    else if (key === 'dataset') Object.assign(node.dataset, value)
    else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value)
    } else if (key === 'text') node.textContent = value
    else if (key === 'html') node.innerHTML = value
    else node.setAttribute(key, value === true ? '' : String(value))
  }
  for (const child of [].concat(children)) {
    if (child == null) continue
    node.append(typeof child === 'string' ? document.createTextNode(child) : child)
  }
  return node
}

export function on(node, type, handler, options) {
  node.addEventListener(type, handler, options)
  return () => node.removeEventListener(type, handler, options)
}

export function toggleClass(node, name, force) {
  if (!node) return
  if (force === undefined) node.classList.toggle(name)
  else node.classList.toggle(name, Boolean(force))
}

export function raf() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()))
}

export function nextMicrotask() {
  return Promise.resolve()
}
