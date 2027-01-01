import type {Network} from './worldCivilization'
import type {Society} from './worldSociety'
import type {World} from './companionWorld'
import {account,bank,contract,firm,office,person,petPay,record,title,transfer,type Civic,type Contract,type ContractKind} from './worldLedger'
import {file} from './worldLaw'
import {service} from './worldTown'
import {staffed} from './worldTrades'

function sign(b:Civic,terms:Omit<Contract,'state'|'signed'|'id'>,memo:string){
  const {a,b:recipient,sum}=terms
  if(a===recipient||!Number.isSafeInteger(sum)||sum<=0||!(b.cash[a]>=sum)||!Number.isSafeInteger(b.cash[recipient]+sum))return
  const c=contract(b,terms)
  if(c)transfer(b,a,recipient,sum,memo)
  return c
}
export function defenseBonds(b:Civic,i:number,issue:boolean){
  const lender=bank(i),debtor=office(i)
  const active=b.contracts.filter(c=>c.kind==='债券'&&c.a===lender&&c.b===debtor&&c.state==='有效').length
  if(!issue||active>=6||b.cash[debtor]>=120||b.regions[i].companies[4].closed)return active
  if(!sign(b,{a:lender,b:debtor,sum:80,due:b.day+180,town:i,kind:'债券',rate:4},'战争债券'))return active
  record(b,i,'发行战争债券筹措防务经费')
  return active+1
}
function reconcileDefenseBond(b:Civic,c:Contract){
  if(c.kind!=='债券'||(c.state!=='有效'&&c.state!=='违约')||c.a!==office(c.town)||c.b!==bank(c.town))return
  const paid=b.entries.find(([day,from,to,,memo])=>day===c.signed&&from===c.b&&to===c.a&&memo==='战争债券')
  if(!paid||c.state==='违约'){
    c.state='清算'
    record(b,c.town,'旧战债放款或追索记录有误，封存待核，未扣款')
    return
  }
  c.sum=paid[3]
  c.a=bank(c.town);c.b=office(c.town)
  record(b,c.town,'按放款记录核正旧战债金额与还款方向')
}
function mature(b:Civic,c:Contract){
  if(c.state!=='有效'||c.due>b.day||c.kind==='运输')return
  if(c.kind==='保险'||c.kind==='合作'||c.kind==='租赁'){
    c.state='履行'
    if(c.kind==='租赁'&&c.asset)b.titles[c.asset]=title(c.b)
    return
  }
  const co=account(b,c.b)
  const principal=c.kind==='股权'?co?.value??0:c.sum
  // Positive-rate small bonds/loans must carry at least 1 coin interest instead of rounding down to 0% free credit.
  const interest=c.rate>0&&c.sum>0?Math.max(1,Math.floor(c.sum*c.rate/100)):0
  if(c.kind==='股权'&&b.cash[c.b]<principal){c.due+=30;return}
  if(b.cash[c.b]>=principal+interest){
    transfer(b,c.b,c.a,principal,'偿还本金')
    if(interest)transfer(b,c.b,c.a,interest,'利息')
    if(c.asset)delete b.titles[c.asset].pledge
    c.state='履行'
    return
  }
  c.state='违约'
  file(b,{town:c.town,law:c.kind==='存款'?3:2,actor:c.b,claimant:c.a,amount:principal+interest,contract:c.id,proof:['到期未付']})
}
function liquidation(b:Civic,c:Contract){
  const co=account(b,c.b)
  if(!co||c.state!=='违约'||b.day-c.due<60||c.kind!=='借贷')return
  const repaid=Math.min(c.sum,b.cash[c.b])
  if(repaid)transfer(b,c.b,c.a,repaid,'清算')
  if(c.asset&&b.titles[c.asset]?.pledge===c.id){
    b.titles[c.asset]=title(c.a)
    record(b,c.town,'依抵押合同移交 '+c.asset)
  }
  co.closed=true;c.state='清算';b.losses+=c.sum-repaid
  const owner=b.workers[co.owner]
  if(owner)owner[4]=Math.max(0,owner[4]-12)
  record(b,c.town,'经营主体退出，未清偿 '+(c.sum-repaid)+' 贝币')
}
export function financeDay(s:Society){
  const b=s.civic!
  for(const c of b.contracts){
    reconcileDefenseBond(b,c)
    mature(b,c)
    liquidation(b,c)
    if(c.state==='违约'&&c.kind!=='借贷'&&b.day-c.due>=90){
      const paid=Math.min(b.cash[c.b],c.sum)
      if(paid)transfer(b,c.b,c.a,paid,'清算')
      const loss=c.sum-paid
      if(c.a==='pet'&&loss>0){
        if(!transfer(b,office(c.town),'pet',loss,'存款保障')){
          c.sum=loss
          const docket=b.cases.find(d=>d.contract===c.id&&d.stage!==8)
          if(docket)docket.amount=loss
          continue
        }
      }else b.losses+=loss
      c.state='清算'
    }
    if(c.kind!=='保险'||c.state!=='有效'||s.counts[c.town].event!=='洪水')continue
    if(transfer(b,c.b,c.a,Math.min(40,c.sum*4),'赔付'))c.state='履行'
  }
}
function offer(s:Society,i:number,j:number){
  const b=s.civic!
  const r=b.regions[i],company=r.companies[j],borrower=firm(i,j),owner=person(company.owner)
  const open=(kind:ContractKind)=>b.contracts.some(c=>c.kind===kind&&c.b===borrower&&c.state==='有效')
  const lender=bank(i),reserve=b.cash[lender]
  if(b.cash[borrower]<90&&!open('借贷')&&reserve>240&&b.workers[company.owner]?.[4]>=45){
    const asset='equipment'+i+'_'+j
    const property=b.titles[asset]??=title(borrower)
    if(property.owner!==borrower||property.pledge)return
    const rate=r.upkeep?.signal&&b.workers[company.owner][4]>=60&&staffed(s,i,'信贷分析师')?3:5
    const loan=sign(b,{town:i,kind:'借贷',a:lender,b:borrower,sum:80,rate,due:b.day+90,asset},'贷款')
    if(loan){property.pledge=loan.id;b.issued+=80}
  }
  if(b.cash[owner]>company.value+40&&!open('股权')&&company.profit>0)
    sign(b,{town:i,kind:'股权',a:owner,b:borrower,sum:company.value,rate:0,due:b.day+180},'认股')
  if(!b.contracts.some(c=>c.kind==='保险'&&c.a===borrower&&c.state==='有效')&&b.cash[borrower]>100)
    sign(b,{town:i,kind:'保险',a:borrower,b:lender,sum:6,rate:0,due:b.day+180},'保险费')
}
function equityMarket(s:Society,i:number){
  const b=s.civic!
  for(const stake of b.contracts){
    if(stake.kind!=='股权'||stake.town!==i||stake.state!=='有效')continue
    const co=account(b,stake.b)
    if(!co||co.closed)continue
    if(co.profit>0){
      const debt=b.contracts.filter(t=>t.b===stake.b&&t.state==='有效'&&t.kind==='借贷').reduce((n,t)=>n+t.sum,0)
      const div=Math.min(5,Math.ceil(co.profit/50))
      // Corporate solvency covenant: never pay dividends from borrowed bank loans or below payroll floor (40).
      if((b.cash[stake.b]??0)-debt>=40+div)transfer(b,stake.b,stake.a,div,'分红')
    }
    if(co.value<=stake.sum)continue
    const buyer=s.registry!.rows.find(([key,born,,home,,ill])=>home===i&&ill>=0&&s.day-born>=6575&&
      person(key)!==stake.a&&b.workers[key][2]>=2&&b.cash[person(key)]>co.value*3)
    if(!buyer||!transfer(b,person(buyer[0]),stake.a,co.value,'股权交易'))continue
    record(b,i,'股权转让 · '+stake.a+' → '+person(buyer[0])+' · '+co.value+' 贝币')
    stake.a=person(buyer[0]);stake.sum=co.value
  }
}
function reopen(s:Society,i:number,j:number){
  const b=s.civic!,key=firm(i,j),co=b.regions[i].companies[j]
  const asset='equipment'+i+'_'+j,owner=b.titles[asset]?.owner
  if(owner&&owner!==key&&owner!==bank(i)&&owner!==office(i))return
  if(s.counts[i].event==='洪水'||b.contracts.some(c=>c.b===key&&c.state==='违约'))return
  const eligible=(k:number,born:number,town:number,ill:number,minCredit:number)=>
    town===i&&ill>=0&&ill<=s.day&&s.day-born>=6575&&b.workers[k]?.[4]>=minCredit&&!b.visitors?.[k]&&!b.lines.some(l=>l.riders.includes(k))
  const backer=s.registry!.rows.find(([k,born,,town,,ill])=>eligible(k,born,town,ill,45)&&b.cash[person(k)]>=75)
  let manager=-1
  if(backer&&sign(b,{town:i,kind:'股权',a:person(backer[0]),b:key,sum:b.cash[person(backer[0])]>=110?60:45,rate:0,due:b.day+365},'出资')){
    manager=backer[0]
  }else if(b.cash[key]>=100||b.cash[office(i)]>=180){
    const candidate=s.registry!.rows.find(([k,born,,town,,ill])=>eligible(k,born,town,ill,40))
    if(!candidate)return
    if(b.cash[key]<100&&!transfer(b,office(i),key,60,'工程'))return
    manager=candidate[0]
  }else{
    // E07: Market-driven sister-enterprise takeover or bank restructuring loan when office(i) is low (unblocks logistics j===5!).
    const candidate=s.registry!.rows.find(([k,born,,town,,ill])=>eligible(k,born,town,ill,40))
    if(!candidate)return
    const sister=[2,1,0].find(sec=>sec!==j&&!b.regions[i].companies[sec].closed&&(b.cash[firm(i,sec)]??0)>=160)
    if(sister!==undefined&&sign(b,{town:i,kind:'股权',a:firm(i,sister),b:key,sum:60,rate:0,due:b.day+365},'企业重组出资')){
      manager=candidate[0]
    }else if(!b.regions[i].companies[4].closed&&(b.cash[bank(i)]??0)>=200&&
      sign(b,{town:i,kind:'借贷',a:bank(i),b:key,sum:60,rate:4,due:b.day+180},'重整贷款')){
      b.issued+=60
      manager=candidate[0]
    }else return
  }
  if(owner===bank(i)||owner===office(i)){
    if(!transfer(b,key,owner,20,'回购设备'))return
    b.titles[asset]=title(key)
  }
  co.closed=false;co.owner=manager
  record(b,i,'居民 '+co.owner+' 恢复 '+key+' 运营，等待重新招聘')
}
export function financeMonth(map:Network,s:Society,i:number,taxRate?:number){
  const b=s.civic!,r=b.regions[i],c=s.counts[i],plan=map.layout.districts[i]
  const licensed=service(plan,c,'银行')&&r.companies[4].staff
  const rate=Math.max(0.05,Math.min(0.35,(taxRate??10)/100))
  for(const [j,co] of r.companies.entries()){
    const key=firm(i,j),old=co.profit
    co.profit=co.revenue-co.expense
    co.revenue=0;co.expense=0
    const debt=b.contracts.filter(t=>t.b===key&&t.state==='有效'&&t.kind==='借贷').reduce((n,t)=>n+t.sum,0)
    const net=b.cash[key]-debt+co.profit*2+Math.trunc((co.profit-old)/2)+r.tech*5
    co.value=Math.max(1,Math.round(net/Math.max(10,co.staff*5)))
    if(j===3||j===4)continue
    if(co.closed){reopen(s,i,j);continue}
    const tax=Math.floor(co.profit*rate)
    if(tax>0&&!transfer(b,key,office(i),tax,'纳税')&&c.event!=='洪水')
      file(b,{town:i,law:9,actor:key,claimant:office(i),amount:tax,proof:['月度纳税申报']})
    if(licensed&&co.owner>=0)offer(s,i,j)
  }
  if(!licensed)return
  equityMarket(s,i)
  const holder=s.registry!.rows.find(a=>a[3]===i&&a[5]>=0&&b.cash[person(a[0])]>55)
  if(holder){
    const a=person(holder[0])
    const defaulted=b.contracts.some(c=>c.b===office(i)&&c.kind==='债券'&&c.state==='违约')
    const bond=!defaulted&&b.cash[office(i)]<160
    sign(b,{town:i,kind:bond?'债券':'存款',a,b:bond?office(i):bank(i),sum:30,rate:4,due:b.day+90},bond?'认购公债':'存入')
  }
}
export function savings(w:World,town:number){
  const b=w.society.civic!
  if(!b.regions[town].companies[4].staff)return '银行暂未开门。'
  const deposit=b.contracts.find(c=>c.kind==='存款'&&c.a==='pet'&&c.state==='有效')
  if(deposit){
    if(deposit.b===bank(town)&&w.bag.coin<10&&petPay(w,deposit.b,-deposit.sum,'取款')){
      deposit.state='履行';return '从自己的银行账户取回了存款。'
    }
    return '查过存款和到期日。'
  }
  if(w.bag.coin<36)return '了解了本地的储蓄服务。'
  const c=sign(b,{town,kind:'存款',a:'pet',b:bank(town),sum:20,rate:5,due:b.day+30},'存入')
  w.bag.coin=b.cash.pet
  return c?'存了 20 枚贝币，留着以后旅行。':'暂时保管好自己的零钱。'
}
