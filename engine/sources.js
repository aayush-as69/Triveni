// Scoped tools. Permission is checked here on every call, not only at discovery.
import { classifyIntent } from './intent.js';

const RECORD_TOOLS = {
  'order.read': 'order',
  'invoice.read': 'invoice',
  'receipt.read': 'receipt',
  'inspection.read': 'inspection',
};

export function callTool(job, agent, tool) {
  if (!agent.tools.includes(tool)) return { ok: false, reason: `${agent.name} is not permitted to use ${tool}` };
  if (!job.isParticipant(agent.id)) return { ok: false, reason: `${agent.name} has no open assignment in ${job.id}` };
  if (tool === 'intent.classify') return { ok: true, slot: 'intent', value: classifyIntent(job.request) };
  const kind = RECORD_TOOLS[tool];
  if (!kind) return { ok: false, reason: `Unknown tool ${tool}` };
  return { ok: true, slot: 'record', kind, value: job.records[kind] };
}
