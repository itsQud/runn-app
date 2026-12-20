import { all, db, get, run, tx } from '../db.ts';
import { DECISION_HISTORY_LIMIT, significantDecision, snapshotDecision, type DecisionEntry, type DecisionSnapshot, type DecisionTrigger } from './decisionJournal.ts';
import type { Plan } from './engine.ts';

export function ensureDecisionJournal(){
  db.exec(`
CREATE TABLE IF NOT EXISTS adaptive_coach_journal_consent (
  runner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  enabled_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS adaptive_coach_journal (
  seq INTEGER PRIMARY KEY,
  runner_id TEXT NOT NULL REFERENCES adaptive_coach_journal_consent(runner_id) ON DELETE CASCADE,
  decided_at TEXT NOT NULL,
  trigger TEXT NOT NULL,
  change_type TEXT NOT NULL,
  snapshot TEXT NOT NULL,
  UNIQUE(runner_id,decided_at)
);
CREATE INDEX IF NOT EXISTS adaptive_coach_journal_owner ON adaptive_coach_journal(runner_id,seq DESC);
`);
}
export function journalEnabledAt(owner:string) {
  return get<{enabled_at:string}>('SELECT enabled_at FROM adaptive_coach_journal_consent WHERE runner_id=?',owner)?.enabled_at??null;
}
export function enableJournal(owner:string,at:string) {
  run('INSERT OR IGNORE INTO adaptive_coach_journal_consent (runner_id,enabled_at) VALUES (?,?)',owner,at);
}
export function eraseJournal(owner:string) {
  // Called before the pilot gate so a paused rollout does not block privacy controls.
  if(get("SELECT name FROM sqlite_master WHERE type='table' AND name='adaptive_coach_journal_consent'"))
    run('DELETE FROM adaptive_coach_journal_consent WHERE runner_id=?',owner);
}
export function recordDecision(owner:string,plan:Plan,trigger:DecisionTrigger){
  tx(()=>{
    const enabledAt=journalEnabledAt(owner);
    if(!enabledAt||plan.asOf<enabledAt)return;
    const prev=get<{snapshot:string}>('SELECT snapshot FROM adaptive_coach_journal WHERE runner_id=? ORDER BY seq DESC LIMIT 1',owner);
    const next=snapshotDecision(plan);
    const change=significantDecision(prev?JSON.parse(prev.snapshot) as DecisionSnapshot:undefined,next);
    if(!change)return;
    run(`INSERT OR IGNORE INTO adaptive_coach_journal
      (runner_id,decided_at,trigger,change_type,snapshot) VALUES (?,?,?,?,?)`,
      owner,plan.asOf,trigger,change,JSON.stringify(next));
    run(`DELETE FROM adaptive_coach_journal WHERE runner_id=? AND seq NOT IN
      (SELECT seq FROM adaptive_coach_journal WHERE runner_id=? ORDER BY seq DESC LIMIT ?)`,owner,owner,DECISION_HISTORY_LIMIT);
  });
}
export function readJournal(owner:string){
  const enabledAt=journalEnabledAt(owner);
  const entries:DecisionEntry[]=enabledAt?all<{decided_at:string; trigger:DecisionTrigger;change_type:DecisionEntry['change'];snapshot:string}>
    ('SELECT decided_at,trigger,change_type,snapshot FROM adaptive_coach_journal WHERE runner_id=? ORDER BY seq DESC LIMIT ?',owner,DECISION_HISTORY_LIMIT)
    .map(r=>({at:r.decided_at,trigger:r.trigger,change:r.change_type,plan:JSON.parse(r.snapshot) as DecisionSnapshot})):[];
  return {enabledAt,entries};
}
