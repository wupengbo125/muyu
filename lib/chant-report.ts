// 念诵批次上报数据结构与 HTTP 传输适配器（次数模式与时长模式共用）。
export type PendingChantReport = {
  eventId: string;
  counterId: string;
  date: string;
  path: 'minutes' | 'taps';
  amount: number; // minutes 或 taps 声数
  /** 次数模式这一批的真实念诵秒数（按时长进总账，与声数无关）。 */
  seconds?: number;
  /** 时长模式这几分钟里的声数。 */
  taps?: number;
};

export type ReportTransportResult = 'ok' | 'rejected' | 'retry' | 'auth';

/** 待报批次折算成本模式的单位：时长批次是分钟（×60 变秒），次数批次就是声数。 */
export function reportDisplayAmount(report: PendingChantReport): number {
  return report.path === 'minutes' ? report.amount * 60 : report.amount;
}

export function reportBody(report: PendingChantReport): object {
  return report.path === 'minutes'
    ? { event_id: report.eventId, minutes: report.amount, taps: report.taps, date: report.date }
    : { event_id: report.eventId, delta: report.amount, seconds: report.seconds, date: report.date };
}

export async function sendChantReportHttp(report: PendingChantReport): Promise<ReportTransportResult> {
  try {
    const response = await fetch(`/api/counters/${encodeURIComponent(report.counterId)}/${report.path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(reportBody(report)),
    });
    if (response.ok) return 'ok';
    if (response.status === 401) return 'auth';
    if (response.status === 408 || response.status === 429) return 'retry';
    if (response.status >= 400 && response.status < 500) return 'rejected';
    return 'retry';
  } catch {
    return 'retry';
  }
}
