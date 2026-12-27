import { useId, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import type {
  ButtonHTMLAttributes,
  ComponentPropsWithRef,
  CSSProperties,
  SelectHTMLAttributes,
} from 'react'
import { bindSelect, bindTextarea, textareaHeight } from '../../extension/fields.js'

export function Input({ className = '', ...props }: ComponentPropsWithRef<'input'>) {
  return <input {...props} className={('field-control ' + className).trim()} />
}

const textareaVariants = {
  default: 'field-control',
  editor: 'field-control field-editor',
  manuscript: 'field-manuscript',
}

type TextareaProps = ComponentPropsWithRef<'textarea'> & {
  variant?: keyof typeof textareaVariants
  autoGrow?: boolean
  resize?: 'none' | 'vertical'
  minHeight?: CSSProperties['minHeight']
  maxHeight?: CSSProperties['maxHeight']
}

export function Textarea({
  ref,
  className = '',
  variant = 'default',
  rows = 1,
  autoGrow = true,
  resize,
  minHeight,
  maxHeight,
  style,
  ...props
}: TextareaProps) {
  const field = useRef<HTMLTextAreaElement>(null)
  const binding = useRef<ReturnType<typeof bindTextarea>>(undefined)
  const [uncontrolledOverflow, setOverflow] = useState(false)
  const limit = props.maxLength ?? -1
  const watchLimit = props.value == null && limit >= 0
  useImperativeHandle(ref, () => field.current!, [])
  useLayoutEffect(() => {
    const control = bindTextarea(field.current!, watchLimit ? setOverflow : undefined)
    binding.current = control
    return control?.destroy
  }, [autoGrow, rows, props.form, watchLimit])
  useLayoutEffect(() => binding.current?.refresh())
  const overLimit = watchLimit ? uncontrolledOverflow : limit >= 0 && String(props.value).length > limit
  return (
    <textarea
      {...props}
      ref={field}
      rows={rows}
      aria-invalid={overLimit || props['aria-invalid']}
      data-autogrow={autoGrow || undefined}
      className={`field-textarea ${textareaVariants[variant]} ${className}`.trim()}
      style={{ minHeight, maxHeight, resize, ...style }}
    />
  )
}

export function selectTextareaRange(field: HTMLTextAreaElement, start: number, end: number) {
  field.focus({ preventScroll: true })
  field.setSelectionRange(start, end)
  const style = getComputedStyle(field)
  const lineCenter =
    textareaHeight(field, field.value.slice(0, start) + '\u200b') -
    parseFloat(style.paddingBottom) -
    parseFloat(style.lineHeight) / 2
  field.scrollTop = lineCenter - field.clientHeight / 2
  const target = lineCenter - field.scrollTop
  const margin = field.style.scrollMarginBlock
  field.style.scrollMarginBlock = `${-target}px ${target - field.offsetHeight}px`
  field.scrollIntoView({ block: 'center' })
  field.style.scrollMarginBlock = margin
}

type SelectValue = Pick<
  SelectHTMLAttributes<HTMLSelectElement>,
  'name' | 'value' | 'defaultValue' | 'required' | 'autoComplete' | 'onChange' | 'onInput' | 'onInvalid'
>
type SelectProps = SelectValue &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof SelectValue | 'type'> & { readOnly?: boolean }

export function Select({
  children,
  className = '',
  readOnly,
  name,
  value,
  defaultValue,
  required,
  autoComplete,
  onChange,
  onInput,
  onInvalid,
  ...props
}: SelectProps) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLSelectElement>(null)
  const binding = useRef<ReturnType<typeof bindSelect>>(null)
  useLayoutEffect(() => {
    const control = bindSelect(trigger.current!, field.current!)
    binding.current = control
    return control.destroy
  }, [])
  useLayoutEffect(() => binding.current?.refresh())
  return (
    <>
      <button
        {...props}
        type="button"
        id={props.id ?? id}
        ref={trigger}
        className={('field-control field-select ' + className).trim()}
        aria-required={required}
        aria-readonly={readOnly}
      />
      <select
        hidden
        ref={field}
        form={props.form}
        disabled={props.disabled}
        {...{ name, value, defaultValue, required, autoComplete, onChange, onInput, onInvalid }}
      >
        {children}
      </select>
    </>
  )
}
