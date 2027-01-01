import type {Network} from './worldCivilization'
import type {Society} from './worldSociety'
import {noise} from './worldMap'
import {account,firm,office,record,transfer,civilJobs,civilRooms,type Civic,type Docket} from './worldLedger'
import {profile} from './worldPopulation'
import {service} from './worldTown'

export const laws=[
  ['民事','私宅安宁','住户','未经许可进入','停止打扰','紧急救援'],
  ['刑事','财产安全','个人','侵占他人物品','返还','正当保管'],
  ['商业','合同履约','签约方','逾期未付','补偿','不可抗力'],
  ['金融','审慎经营','金融机构','无法兑付','清算','依法延期'],
  ['劳动','按期付薪','雇主','工资拖欠','补发','已支付'],
  ['交通','承运责任','运输社','货运延误','退费','灾害封路'],
  ['土地','合法使用','经营者','越权使用','归还','有效租约'],
  ['环境','排污限额','工厂','超标排放','修复','抢险'],
  ['动物保护','栖息地保护','开发者','干扰育幼','救助','应急救治'],
  ['税收','经营纳税','企业','欠缴税款','补税','灾害减免'],
  ['家庭','共同照护','居民','家庭财产争议','调解','已协商'],
  ['消费者','公平交易','商行','缺货未交付','退款','已退款']
] as const
export const stages=['报案','受理','调查','调解','审理','裁决','复审','执行','结案']
export const regimes=['仅保护产权','友好调解','完整程序']
export function statute(b:Civic,town:number,id:number){
  const amendments=b.policies.filter(r=>r[0]===town&&r[1]===id&&r[2]<=b.day)
  const last=amendments[amendments.length-1]
  return {id,version:last?.[2]??0,limit:last?.[3]??(id===7?35:0),active:last?.[3]!==-1,
    evidence:id===7?2:1,liability:id===1?'刑事':id===7||id===9?'行政':'民事'}
}
type Filing=Pick<Docket,'town'|'law'|'actor'|'claimant'|'amount'|'proof'>&{contract?:number;witness?:number[]}
export function file(b:Civic,f:Filing){
  const rule=statute(b,f.town,f.law)
  if(!b.mode||!rule.active||b.cases.some(c=>c.stage!==8&&c.actor===f.actor&&c.law===f.law&&c.claimant===f.claimant&&c.contract===f.contract))return
  if(b.cases.length>=48){
    const old=b.cases.findIndex(c=>c.stage===8)
    if(old<0)return
    b.cases.splice(old,1)
  }
  b.cases.push({...f,witness:f.witness??[],id:++b.serial,revision:rule.version,stage:0,filed:b.day,
    due:b.day+1,review:false,result:''})
  record(b,f.town,laws[f.law][1]+'收到申请')
}
function agents(s:Society,town:number){
  const b=s.civic!,staff=new Map<number,number>()
  for(const [slot,[key,,,home,,ill]] of s.registry!.rows.entries()){
    if(home!==town||ill<0||ill>s.day||b.workers[key]?.[0]!==3||b.visitors?.[key]||b.lines.some(a=>a.riders.includes(key)))continue
    const role=civilJobs.indexOf(profile(s,slot).role)
    if(role>=0)staff.set(role,key)
  }
  return staff
}
function finish(b:Civic,c:Docket,result:string){
  c.stage=8;c.result=result;b.resolved++
  record(b,c.town,'案 '+c.id+' · '+laws[c.law][1]+' · '+result)
}
function enforce(b:Civic,c:Docket,supported:boolean){
  const agreement=b.contracts.find(t=>t.id===c.contract)
  if(c.actor==='pet'||!supported)return finish(b,c,'建议和解，保留财产')
  if(c.contract!==undefined&&agreement?.state!=='违约')return finish(b,c,'债务已另行处理')
  if(!transfer(b,c.actor,c.claimant,c.amount,'赔付')){
    if(b.day-c.filed<21)return
    return finish(b,c,'暂缓执行，保留追索权')
  }
  const company=account(b,c.actor)
  const director=company&&b.workers[company.owner]
  if(director&&c.result!=='双方协商')director[3]=Math.max(0,director[3]-3)
  if(agreement){
    agreement.state='履行'
    if(agreement.asset)delete b.titles[agreement.asset].pledge
  }
  if(c.law===7)b.regions[c.town].protected=30
  finish(b,c,c.result+' · 已执行 '+c.amount+' 贝币')
}
function proceed(s:Society,c:Docket,staff:Map<number,number>){
  const b=s.civic!,days=b.day-c.filed
  const judge=staff.get(1),mediator=staff.get(3),police=staff.get(4)
  const lawyer=staff.get(2),inspect=staff.get(c.law===7?5:6)
  const agreement=b.contracts.find(t=>t.id===c.contract)
  c.due=b.day+1
  if(c.law===5&&c.proof.includes('封路通知'))return finish(b,c,'核实封路通知，免除延误责任')
  if(c.contract!==undefined&&agreement?.state!=='违约')return finish(b,c,'合同已另行处理')
  if(days>45)return finish(b,c,'未能查清，保留追索权')
  const required=statute(b,c.town,c.law).evidence
  const supported=new Set(c.proof).size>=required
  switch(c.stage){
    case 0:if(staff.size)c.stage=1;break
    case 1:c.officer=inspect??police??mediator;c.stage=2;break
    case 2:{
      if(agreement&&agreement.state==='违约'&&!c.proof.includes('签署合同'))c.proof.push('签署合同')
      if(c.law===7&&inspect!==undefined&&b.regions[c.town].pollution>statute(b,c.town,7).limit)c.proof.push('现场复测')
      if(!c.proof.length&&!c.witness.length)return finish(b,c,'证据不足')
      c.stage=3;break
    }
    case 3:{
      if(mediator!==undefined&&supported&&noise(c.id,b.day)<.6&&c.actor!=='pet'){
        c.officer=mediator;c.result='双方协商';c.stage=7
      }else if(b.mode===1)return finish(b,c,'调解未达成，未执行扣款')
      else c.stage=4
      break
    }
    case 4:
      if(judge===undefined||judge===c.officer)return
      c.officer=judge
      if(!supported)return finish(b,c,'证据不足')
      c.stage=5;break
    case 5:
      c.result=laws[c.law][4]
      c.review=lawyer!==undefined&&noise(c.id,c.filed)<.28
      c.stage=c.review?6:7;break
    case 6:
      if(!supported||c.law===5&&c.proof.includes('封路通知'))return finish(b,c,'复审撤销')
      c.stage=7;break
    case 7:enforce(b,c,supported);break
  }
}
export function governance(map:Network,s:Society,i:number){
  const b=s.civic!,r=b.regions[i],plan=map.layout.districts[i],c=s.counts[i]
  if(r.protected>0)r.protected--
  if(!b.mode)return
  if(!service(plan,c,'公所')){
    for(const d of b.cases){
      if(d.town===i&&d.stage<8&&b.day-d.filed>45)finish(b,d,'当地缺少受理机构，保留追索权')
    }
    return
  }
  const policy=statute(b,i,7)
  if(r.pollution<=policy.limit&&!r.protected&&s.day%90&&!b.cases.some(a=>a.town===i&&a.stage<8))return
  const staff=agents(s,i)
  if(r.pollution>policy.limit&&policy.active&&staff.has(5)&&service(plan,c,'巡防所')){
    file(b,{town:i,law:7,actor:firm(i,1),claimant:office(i),amount:8,proof:['排放监测'],witness:[staff.get(5)!]})
  }
  if(r.protected&&!r.companies[0].closed&&r.companies[0].staff>0&&transfer(b,office(i),firm(i,0),1,'服务'))r.pollution=Math.max(0,r.pollution-2)
  for(const d of b.cases){
    if(d.town!==i||d.stage===8||d.due>b.day)continue
    proceed(s,d,staff)
  }
  if(s.day%90===0&&staff.has(0)){
    const next=r.pollution>30?25:r.demand>4?45:35
    if(policy.active&&next!==policy.limit){
      b.policies.push([i,7,s.day+1,next])
      if(b.policies.length>128)b.policies.shift()
      record(b,i,'修订排放限额，次日起为 '+next)
    }
  }
}
export function desk(s:Society,town:number,role:string){
  const b=s.civic
  if(!b||town<0)return ''
  const agent=agents(s,town).get(Math.max(0,civilRooms.indexOf(role)))
  if(agent===undefined)return '值班人员外出，留下了咨询请求。'
  const c=b.cases.find(a=>a.town===town&&a.claimant==='pet'&&a.stage<8)
  return c?'查阅了案件 '+c.id+' · '+stages[c.stage]:'了解了当地的产权、合同和求助流程。'
}
