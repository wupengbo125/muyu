// 跨前后端共享的数据结构

export interface Counter {
  id: string;
  device_id: string;
  name: string;
  caption: string;
  total: number;
  today: number;
  today_date: string;
  sound_enabled: number; // 每项目独立音效开关：1 开 / 0 关，存 D1 跟账号走
  created_at: string;
  updated_at: string;
  title?: string; // 任务标题（发愿名），name 是佛号
  prompts?: string; // JSON 数组：弹幕
  target?: number; // 这条发愿的目标总量
  rounds_done?: number; // 已完成轮次
  target_kind?: 'count' | 'time';
  target_seconds?: number;
  idle_seconds?: number;
  min_seconds?: number;
}

export interface TapResult {
  total: number;
  today: number;
  today_date: string;
  event_id: string;
  applied: boolean;
}

export interface ImageView {
  id: string;
  url: string;
  content_type: string | null;
  created_at: string;
}
