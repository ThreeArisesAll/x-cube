import { join } from 'node:path'
import { workspaceDir, validId } from './storage.ts'
import { statSync, existsSync } from 'node:fs'
import { DAY, type VideoInfo, type Draft } from '../shared/types.ts'
import { dataDir, requireThat, type UserData } from './store.ts'

export const clipDir = (owner: string, id: string) =>
  join(workspaceDir(dataDir, owner), 'media', 'videos', validId(id))
export function attached(drafts: Draft[], id: string) {
  return drafts.some((d) => d.parts?.some((part) => part.video === id))
}
export const retained = (v: VideoInfo, u: UserData) => Date.now() - v.at < DAY || attached(u.drafts, v.id)
export function videoAsset(u: UserData, id: string) {
  const video = u.videos.find((v) => v.id === id)
  requireThat(
    video && video.state === 'done' && retained(video, u),
    '视频尚未生成、已到期或不属于当前工作区',
  )
  const path = join(clipDir(u.me.id, video.id), 'video.mp4')
  requireThat(existsSync(path), '视频文件不存在')
  const size = statSync(path).size
  requireThat(size > 0, '视频为空')
  return { video, path, size }
}
