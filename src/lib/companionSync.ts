import type {Brain} from './companionMind'
import type {CompanionScene, HabitAction} from './companionCore'
export interface SyncServer {host:string;port:number;username:string;namespace:string;fingerprint:string}
export interface SyncDocument {
  schema:number;petId:string;revision:number;updatedAt:number
  pet:{energy:number;hunger:number;affection:number;personality:'gentle'|'playful'|'quiet'|'warm';mood:number;moodReason:string;moodAt:number}
  memories:{id:string;text:string;at:number;deleted:boolean}[]
  conversations:{id:string;session:string;role:'user'|'assistant';text:string;at:number}[]
  moodHistory:{id:string;value:number;reason:string;at:number}[]
  brain?:Brain
  social?:{enabled:boolean;proactive:boolean;analyzed:string[];lastOutreachAt:number;lastResponseAt:number;unanswered:number;lastTopic:string;reservation:string;reservedUntil:number;day:number;sentToday:number}
}
export interface ChatView {status:SyncView;session:string;reply:string|null;manual?:boolean;preview?:any}
export interface ChatRuntime {active:'reply'|'manual'|'interactive'|'automatic'|'learning'|'manualVideo'|'autoVideo'|null;activeLabel?:string;videoWaiting?:boolean;queuedManual:boolean;queued:number;cancelling:boolean}
export interface HistoryStatus {archived:number;pending:number;processed:number;files:number;pendingFiles:number;pendingDirectories:number;fileErrors:number;lastScan?:string;lastLearn?:string;scanError?:string;learningError?:string;inboxWarning?:string;outreachError?:string;outreachStatus?:string;recallReport?:string;invalidLines?:string;oversizedLines?:string}
export interface Reflection {
  scene:CompanionScene
  action:HabitAction
  count:number
  stance:'avoid'|'supported'|'tentative'
  evidence:string
  previous:string|null
}
export interface SyncView {
  serial?:number;world?:{revision:number;token:string;data:unknown}|null;worldPending?:boolean;worldConflict?:boolean
  reflections?:Reflection[];mode:'local'|'server';server:SyncServer|null;capture:boolean;captureWarning?:boolean;document:SyncDocument;tendency?:{label:string;name:string;warmth:number;stress:number;proactive:number;brief:number}|null;habits?:Partial<Record<CompanionScene,HabitAction>>;pending:number;message:string;lastSync:number;active:boolean;running:boolean;history?:HistoryStatus
}
