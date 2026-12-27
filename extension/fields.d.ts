type Binding = {
  refresh(): void
  destroy(): void
}
export function bindSelect(trigger: HTMLButtonElement, field: HTMLSelectElement): Binding
export function mountSelect(field: HTMLSelectElement): Binding
export function textareaHeight(field: HTMLTextAreaElement, text: string): number
export function bindTextarea(
  field: HTMLTextAreaElement,
  onOverflow?: (overLimit: boolean) => void,
): Binding | undefined
