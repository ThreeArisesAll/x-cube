export const minimumPassword = 15
export const maximumPassword = 128
export function passwordIssue(value: string) {
  const text = value.normalize('NFC')
  const size = Array.from(text).length
  if (size < minimumPassword || size > maximumPassword || !text.trim())
    return '密码需为 15 至 128 个字符，可以使用一句容易记住的话。'
  return ''
}
