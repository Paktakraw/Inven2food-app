// @vitest-environment jsdom
import { act, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThaiDateInput } from './thai-date-input'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
const onChange = vi.fn<(iso: string | null) => void>()

const input = () => container.querySelector('input') as HTMLInputElement

function type(text: string) {
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    setter.call(input(), text)
    input().dispatchEvent(new Event('input', { bubbles: true }))
  })
}
function blur() {
  act(() => {
    input().focus()
    input().blur()
  })
}
function typeDigits(digits: string) {
  for (const d of digits) type(input().value + d)
}

function render(value: string | null) {
  act(() => root.render(<ThaiDateInput value={value} onChange={onChange} />))
}

/** A parent that follows onChange, like the real forms do. */
function renderControlled(initial: string | null = null) {
  function Parent() {
    const [v, setV] = useState<string | null>(initial)
    return (
      <ThaiDateInput
        value={v}
        onChange={(iso) => {
          onChange(iso)
          setV(iso)
        }}
      />
    )
  }
  act(() => root.render(<Parent />))
}

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  onChange.mockClear()
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

describe('ThaiDateInput', () => {
  it('shows the initial value as dd/mm/yy in Buddhist years', () => {
    render('2026-11-27')
    expect(input().value).toBe('27/11/69')
  })

  it('masks digits while typing and strips other characters', () => {
    renderControlled()
    typeDigits('2711')
    expect(input().value).toBe('27/11/')
    typeDigits('69')
    expect(input().value).toBe('27/11/69')
    type('27/11/69abc')
    expect(input().value).toBe('27/11/69')
  })

  it('backspace removes the slash instead of re-adding it', () => {
    renderControlled()
    typeDigits('27')
    expect(input().value).toBe('27/')
    type('27')
    expect(input().value).toBe('27')
    typeDigits('1')
    expect(input().value).toBe('27/1')
  })

  it('limits the text to dd/mm/yyyy', () => {
    renderControlled()
    type('271125691234')
    expect(input().value).toBe('27/11/2569')
  })

  it('emits no interim date while the year is typed, then the date for a 4-digit year', () => {
    renderControlled()
    typeDigits('271125')
    expect(input().value).toBe('27/11/25')
    expect(onChange.mock.calls.every(([v]) => v === null)).toBe(true)
    typeDigits('69')
    expect(input().value).toBe('27/11/2569')
    expect(onChange).toHaveBeenLastCalledWith('2026-11-27')
  })

  it('reports a two-digit-year date on blur', () => {
    renderControlled()
    typeDigits('010170')
    expect(onChange).toHaveBeenLastCalledWith(null)
    blur()
    expect(onChange).toHaveBeenLastCalledWith('2027-01-01')
  })

  it('reports null on blur for an impossible date and flags it invalid', () => {
    renderControlled()
    typeDigits('310270')
    blur()
    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(input().getAttribute('aria-invalid')).toBe('true')
  })

  it('reports the typed text through onTextChange', () => {
    const onText = vi.fn()
    act(() => root.render(<ThaiDateInput value={null} onChange={onChange} onTextChange={onText} />))
    typeDigits('27')
    expect(onText).toHaveBeenLastCalledWith('27/')
  })

  it('follows a changed value prop (form reset) but not its own emissions', () => {
    function Harness() {
      const [v, setV] = useState<string | null>('2026-11-27')
      return (
        <>
          <ThaiDateInput value={v} onChange={setV} />
          <button onClick={() => setV(null)} />
        </>
      )
    }
    act(() => root.render(<Harness />))
    expect(input().value).toBe('27/11/69')
    act(() => (container.querySelector('button') as HTMLButtonElement).click())
    expect(input().value).toBe('')
    typeDigits('01012570')
    expect(input().value).toBe('01/01/2570')
  })

  it('resets the text when the value prop changes between renders', () => {
    render('2026-11-27')
    type('01/01/70')
    render('2027-05-01')
    expect(input().value).toBe('01/05/70')
    render(null)
    expect(input().value).toBe('')
  })
})
