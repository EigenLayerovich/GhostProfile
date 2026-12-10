import os from 'node:os';
import type { SystemTelemetry } from '@shared/types';

let prevCpuTimes: { idle: number; total: number } | null = null;

function sampleCpuTimes(): { idle: number; total: number } {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total +=
      cpu.times.user +
      cpu.times.nice +
      cpu.times.sys +
      cpu.times.idle +
      cpu.times.irq;
  }
  return { idle, total };
}

export function getSystemTelemetry(runningBrowsers: number): SystemTelemetry {
  const curr = sampleCpuTimes();
  let cpuUsagePercent = 0;
  if (prevCpuTimes) {
    const idleDelta = curr.idle - prevCpuTimes.idle;
    const totalDelta = curr.total - prevCpuTimes.total;
    if (totalDelta > 0) {
      cpuUsagePercent = Math.round(Math.max(0, Math.min(100, (1 - idleDelta / totalDelta) * 100)));
    }
  }
  prevCpuTimes = curr;

  const totalBytes = os.totalmem();
  const freeBytes = os.freemem();
  const usedBytes = Math.max(0, totalBytes - freeBytes);
  const memTotalMb = Math.round(totalBytes / (1024 * 1024));
  const memUsedMb = Math.round(usedBytes / (1024 * 1024));
  const memUsedPercent = totalBytes > 0 ? Math.round((usedBytes / totalBytes) * 100) : 0;

  return {
    cpuUsagePercent,
    memUsedMb,
    memTotalMb,
    memUsedPercent,
    runningBrowsers,
  };
}
