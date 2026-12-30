// Coefficients describe the simulation, not measured climate normals.
export const rules={
  climate:{windX:1,windY:.26,rainShadow:.54,lapse:1.14,stream:89,lake:145},
  settlement:{minimumScore:.56,separation:42,limit:8,well:.62,urban:.68,town:.32,rural:.065},
  economy:{moveRate:.028,history:180,catchup:730,conservation:.32},
  food:{reserveDays:7,evacuate:60,maxPressure:180,breedingStock:5},
  planning:{radius:25,maxRadius:39,peoplePerBlock:8,limit:48,reserve:6,dailyCost:1,dailyWork:12,minimumStores:34,upgradeStores:96},
  population:{yearDays:365.2425,adult:18,retire:65,annualBirths:.025,illness:.002,limit:1800,memorials:80},
  travel:{stepSeconds:36,streetMetres:40,ruralMetres:400,seaMetres:1200,adultKph:4,
    remoteChance:.16,tradeChance:.55,campMinutes:14,balloonKph:45,encounterRadius:3}
}
export function noise(seed:number,p:number){
  let v=Math.imul(seed^p,0x9e3779b1)
  v=Math.imul(v^(v>>>16),0x45d9f3b)
  return ((v^(v>>>16))>>>0)/4294967296
}
export const unitInterval=(n:number)=>Math.min(1,Math.max(0,n))
export const coordinate=(x:number,y:number)=>Math.imul(x+873,73856093)^Math.imul(y-129,19349663)
export const smooth=(t:number)=>t*t*(3-2*t)
export const mix=(a:number,b:number,t:number)=>a+(b-a)*t
export function field(seed:number,x:number,y:number,scale:number){
  const i=Math.floor(x/scale),j=Math.floor(y/scale)
  const u=smooth(x/scale-i),v=smooth(y/scale-j)
  const row=(k:number)=>mix(noise(seed,coordinate(i,k)),noise(seed,coordinate(i+1,k)),u)
  return mix(row(j),row(j+1),v)
}
// The same latitude and rain-shadow fields cover both the settled valley and the frontier.
export function climate(seed:number,x:number,y:number,h:number,upwind=0){
  const warmth=field(seed+51,x,y,97)
  const latitude=Math.min(1,Math.abs(Math.sin((y-365)*.0036)))
  const shadow=unitInterval((x-265)/140)*unitInterval((284-y)/115)*unitInterval((730-x)/210)
  const {windX,windY,lapse,rainShadow}=rules.climate
  const wind=field(seed+33,x-14*windX,y-14*windY,85)
  const rain=.12+.66*wind+.18*field(seed+11,x,y,33)
  const precipitation=unitInterval(rain+.16*(1-latitude)-rainShadow*shadow+.018*(h-upwind))
  const temperature=30-28*latitude**1.75-h*lapse+8*(warmth-.5)+13*shadow
  const groundwater=unitInterval(precipitation*1.05+.18-h*.033-Math.max(0,temperature-16)*.009)
  const moisture=unitInterval(precipitation*.72+groundwater*.28)
  return {temperature,moisture,precipitation,groundwater}
}
