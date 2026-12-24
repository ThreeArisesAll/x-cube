export type Delivery = {
  id: string
  state: 'queued' | 'running' | 'rejected' | 'uncertain' | 'partial' | 'sent'
  handle: string
  due: number
  changed: number
  attempts: number
  ids: string[]
  estimate?: number
  unpriced?: boolean
  message: string
}
export const locked = (job?: Delivery) =>
  !!job && ['queued', 'running', 'partial', 'uncertain'].includes(job.state)
export const deliveryLabel: Record<Delivery['state'], string> = {
  queued: '已排队',
  running: '正在发布',
  rejected: '未发布',
  uncertain: '结果待核实',
  partial: '部分已发布',
  sent: '已发送',
}
