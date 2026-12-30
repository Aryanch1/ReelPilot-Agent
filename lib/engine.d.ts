export interface ReelApproval {
  id: number; action: string; label: string; risk: string;
  consequence: string; status: string; note: string | null;
  createdAt: string; expiresAt: string;
}
export interface ReelIdea {
  id: number; title: string; pillar: string | null;
  status: string; addedOn: string;
}
export interface ReelScheduleEntry {
  id: number; title: string; ideaId: number | null;
  date: string; platform: string;
}
export interface ReelAnalytics {
  id: number; title: string; views: number; likes: number;
  comments: number; date: string;
}
export interface ReelDeal {
  id: number; brand: string; amount: number; due: string;
  status: string;
}
export interface ReelReminder {
  id: number; title: string; due: string; done: boolean;
}
export interface ReelFollowUp {
  id: number; title: string; done: boolean; createdAt: string;
}
export interface ReelState {
  preferences: Record<string, string>;
  ideas: ReelIdea[];
  schedule: ReelScheduleEntry[];
  analytics: ReelAnalytics[];
  deals: ReelDeal[];
  approvals: ReelApproval[];
  reminders: ReelReminder[];
  followUps: ReelFollowUp[];
  counters: {
    idea: number; schedule: number; analytics: number; deal: number;
    approval: number; reminder: number; followUp: number;
  };
}
export interface ReelResult {
  state: ReelState; tool: string; plan: string; reply: string;
}
export function blankState(): ReelState;
export function handle(
  state: ReelState,
  command: string,
  options?: { now?: Date | string; geminiAnswer?: string; mode?: string }
): ReelResult;
export function briefing(state: ReelState, now: Date): string;
