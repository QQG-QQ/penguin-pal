import {noise} from './worldMap'

export type RoomState={
  stock:number;visits:number;day:number;used:Record<string,number>;seen:number
  moved?:Record<string,number>;mail?:number;nest?:number;growth?:number;staff?:number;last?:number
}
export type Spaces={day:number;places:Record<string,RoomState>;wear?:number;pass?:number}
export type Stay={id:string;object:number;entry:number;host?:number}
export type Place={id:string;p:number;doors:number[];kind:string;name:string;town:number;level:number;region:number}
export type Nature={temperature:number;humidity:number;light:number;sound:string;animal:string;resource:string;needs:string}
function habitat(temperature:number,humidity:number,light:number,details:string):Nature{
  const [sound,animal,resource,needs='']=details.split('/')
  return {temperature,humidity,light,sound,animal,resource,needs}
}
export const habitats:Record<string,Nature>={
  矿洞:habitat(14,65,25,'岩壁回声/蝙蝠/铁矿'),
  天然洞穴:habitat(15,74,30,'滴水/蝙蝠/石英'),
  地下河:habitat(12,96,15,'水流/洞螈/地下水/照明'),
  树洞:habitat(21,72,56,'树叶沙沙/松鼠/苔藓'),
  冰洞:habitat(-6,81,64,'冰裂/雪鹀/冰晶/攀爬'),
  溶洞:habitat(17,93,23,'滴水/菊头蝠/钟乳石/照明'),
  山体裂隙:habitat(8,36,48,'风声/壁虎/化石/攀爬'),
  水下礁洞:habitat(24,100,42,'气泡/小丑鱼/珊瑚/潜水'),
  瀑布洞穴:habitat(18,99,37,'瀑布/溪蟹/水苔/游泳'),
  潮汐洞:habitat(20,96,62,'海浪/寄居蟹/贝壳/游泳')
}
type Good='coin'|'fruit'|'wood'|'iron'|'ore'|'stone'|'fish'|'egg'|'milk'
type Effect={cost?:Good;give?:Good;energy?:number;stock?:number;requires?:string;animation?:string}
function use(verb:string,capacity:number,seconds:number,effect:Effect={}){
  return {verb,capacity,seconds,animation:'working',...effect}
}
export const objects={
  熔炉:use('熔炼',2,18,{cost:'ore',give:'iron'}),碎石斗:use('破碎矿石',1,12,{cost:'ore',give:'stone'}),
  熏炉:use('熏制',2,18,{cost:'fish',stock:1,energy:15}),陶轮:use('制陶',1,16,{cost:'stone',stock:1}),
  鱼箱:use('买鱼',3,10,{cost:'coin',give:'fish',stock:-1}),
  床:use('睡眠',1,25,{energy:100,animation:'sleep'}),椅子:use('坐下',1,12,{energy:28,animation:'rest'}),
  沙发:use('交谈',4,16,{energy:10,animation:'wave-0'}),镜子:use('整理仪容',1,8,{animation:'look-left'}),
  炉灶:use('烹饪',2,18,{requires:'食材',animation:'eat-bite'}),衣柜:use('布置',1,15,{requires:'木材'}),
  储物柜:use('存放',2,10,{cost:'fruit',stock:1}),货架:use('购买',3,10,{cost:'coin',give:'fruit',stock:-1}),
  收银台:use('出售',2,16,{requires:'商品',stock:1}),餐桌:use('用餐',6,20,{cost:'coin',energy:42,stock:-1,animation:'eat-bite'}),
  菜单:use('点餐',3,10,{cost:'coin',energy:25,stock:-1}),书架:use('阅读',8,22,{animation:'look-right'}),
  资料柜:use('查阅资料',3,18),诊台:use('检查',2,15,{energy:14}),药柜:use('治疗',2,20,{stock:-1,energy:36}),
  工作台:use('制作',3,20,{requires:'材料'}),工具箱:use('维修',1,18,{cost:'iron'}),讲台:use('授课',1,25),
  课桌:use('学习',1,24,{animation:'look-right'}),办公桌:use('办公',1,20),柜台:use('办理业务',3,12),
  前台:use('登记住宿',3,16,{cost:'coin',energy:60}),邮筒:use('寄信',3,10,{cost:'coin'}),
  包裹架:use('取件',2,10,{requires:'邮件'}),售票机:use('购票',2,10,{cost:'coin'}),
  站台:use('候车',12,15,{energy:8}),望远镜:use('观测',2,17,{animation:'look-left'}),
  显微镜:use('研究',3,24),食槽:use('投喂',3,15,{requires:'饲料'}),育苗床:use('种植',4,16,{stock:1}),
  磨盘:use('加工',2,18,{cost:'fruit',stock:1}),粮箱:use('取粮',2,11,{stock:-1,give:'fruit'}),
  岩层:use('采矿',2,20,{stock:-1}),观察点:use('观察',4,16,{animation:'look-left'}),
  水潭:use('寻找水源',2,12,{energy:12}),栖木:use('观察巢穴',2,15,{animation:'look-right'}),
  仪表:use('巡检',2,12),舞台:use('观看演出',16,18),浴池:use('沐浴',4,20,{energy:30}),
  水井:use('取水',3,12,{energy:8}),长椅:use('休息',5,12,{energy:25,animation:'rest'})
}
export type ObjectKind=keyof typeof objects
type Area=[name:string,...furniture:ObjectKind[]]
type Design={hours:[number,number];rooms:Area[];gate:'公开'|'私宅'|'职员'|'科研'|'校园'|'巢穴'}
function design(hours:[number,number],...rooms:Area[]):Design{return {hours,rooms,gate:'公开'}}
const designs:Record<string,Design>={}
function register(kinds:string,data:Design,gate:Design['gate']='公开'){
  for(const k of kinds.split('、'))designs[k]={...data,gate}
}
const always:[number,number]=[0,24],day:[number,number]=[7,20]
register('民居、木屋、树顶小屋、海岛别院、茅草屋、砖木民居、砖瓦联排楼、红砖公寓、现代高层、生态塔楼、穹顶社区',design(always,['客厅','沙发','衣柜','镜子'],['厨房','炉灶','储物柜'],['卧室','床','椅子']),'私宅')
register('帐篷、雪山营地',design(always,['营帐','床','储物柜','椅子']),'私宅')
register('冰屋',design(always,['避风室','床','炉灶'],['冰窖','储物柜','粮箱']),'私宅')
register('学校、私塾、书院',design([7,18],['教室','讲台','课桌','书架'],['教师办公室','办公桌','资料柜'],['自习室','课桌','椅子']),'校园')
register('商贸公司、商行',design([8,19],['接待室','柜台','沙发'],['业务部','办公桌','资料柜'],['样品库','货架','储物柜']))
register('航运公司',design([8,19],['接待大厅','柜台','沙发'],['业务部','办公桌','资料柜'],['调度室','办公桌','仪表']))
register('面包店、街角面包坊',design([6,20],['面包柜','货架','收银台'],['烘焙间','炉灶','磨盘']))
register('餐厅',design([6,22],['餐厅','菜单','餐桌','椅子'],['后厨','炉灶','储物柜']))
register('鱼市',design([5,17],['鲜鱼摊','鱼箱','收银台'],['冷库','储物柜','仪表']))
register('牧场摊位',design([6,21],['果蔬摊','收银台','柜台']))
register('杂货铺、菜市场、集市',design([6,21],['营业厅','货架','收银台','柜台'],['仓库','储物柜','粮箱']))
register('化石馆',design(day,['标本厅','观察点','显微镜'],['研究室','资料柜','办公桌']))
register('遗迹档案馆、遗迹',design(day,['遗址展厅','观察点','资料柜'],['石刻室','书架','仪表']))
register('图书馆、河畔书屋',design(day,['阅览室','书架','椅子'],['档案室','资料柜','办公桌']))
register('诊所',design([7,21],['门诊','诊台','药柜'],['留观室','长椅','椅子']))
register('药草屋、巫医草棚',design(day,['草药铺','药柜','柜台'],['育苗室','育苗床','水井']))
register('医院、医疗舱中心、行星医疗中枢',design(always,['门诊','诊台','药柜'],['病房','床','椅子'],['值班室','办公桌','资料柜']))
register('冶炼厂、冶炼坊、石器棚、铁匠铺、砖窑、重工冶炼厂、炼油厂、精密合金厂',design(day,['冶炼间','熔炉','工具箱'],['材料仓','储物柜','仪表']))
register('船坞、轨道船坞',design(day,['修船台','工具箱','工作台'],['船材库','仪表','资料柜']))
register('碎石机',design(day,['破碎间','碎石斗','仪表'],['机修间','工具箱','工作台']))
register('陶窑',design(day,['窑房','陶轮','仪表'],['成品架','货架','工作台']))
register('木工坊、工坊、林间木工坊、芦苇工坊、渔网坊、篝火作坊、河畔水车、火药工坊',design(day,['作业间','工作台','工具箱'],['料库','储物柜','仪表']))
register('客栈、商队驿站、驿路客栈',design(always,['大堂','前台','沙发'],['餐厅','餐桌','炉灶'],['客房','床','镜子']))
register('邮局',design([8,18],['邮务厅','邮筒','柜台'],['分拣间','包裹架','办公桌']))
register('码头、帆船码头',design([5,22],['售船票处','售票机','长椅'],['候船区','站台','望远镜']))
register('车站、矿车站',design([5,23],['候车厅','售票机','长椅'],['出发区','站台','仪表']))
register('科研站、珊瑚保育站、科研中心、量子实验室',design(day,['实验室','显微镜','资料柜'],['观察室','望远镜','办公桌']),'科研')
register('观星仪、极光台',design(always,['观星台','望远镜','长椅'],['星图室','资料柜','仪表']))
register('鸡舍、牛棚、蜂房',design(always,['饲养间','食槽','水井'],['饲料间','储物柜','粮箱']))
register('粮仓、木棚、土窖、食品加工厂、生态补给库',design(day,['谷仓','粮箱','储物柜'],['干燥间','仪表','磨盘']))
register('货栈',design(day,['收货区','储物柜','柜台'],['分拨区','办公桌','包裹架']))
register('熏鱼屋',design(day,['烟熏架','熏炉','储物柜']))
register('磨坊、谷物风车',design(day,['加工间','磨盘','工作台'],['储藏间','粮箱','储物柜']))
register('蘑菇棚、莲池、四季温室、椰林果园、梯田水渠、智能温室群、垂直农塔',design(day,['种植区','育苗床','水井'],['工具间','工具箱','储物柜']))
register('公园、观鸟栈台、萤火亭、河畔凉亭',design(always,['观景台','长椅','望远镜','观察点']))
register('城镇陵园',design(always,['纪念园','长椅','观察点']))
register('银行',design([9,17],['营业厅','柜台','长椅'],['保管室','储物柜','资料柜']))
register('公所',design([8,18],['服务大厅','柜台','长椅'],['办公室','办公桌','资料柜']))
register('巡防所',design(always,['值班室','仪表','办公桌'],['岗哨','望远镜','资料柜']),'职员')
register('消防站',design(always,['消防车库','工具箱','仪表'],['调度室','办公桌','资料柜']),'职员')
register('法院',design([8,17],['法院','柜台','资料柜','长椅'],['旁听席','长椅','椅子'],['审判室','办公桌','资料柜']))
register('律师事务所',design([8,19],['法律援助','柜台','书架','沙发'],['会谈室','办公桌','椅子']))
register('警察局、木栅哨岗、兵营、兵工厂、无人机港、行星防卫中枢、木笼拘留营、石砌监牢、砖石监牢、红砖监狱、现代矫正中心、隔离矫正塔、力场拘留塔',design(always,['警务接待','柜台','仪表','长椅'],['值班室','办公桌','仪表'],['证物室','储物柜','资料柜']))
register('环境监管局',design([8,18],['环境监管','柜台','资料柜','显微镜'],['水质实验室','水井','仪表','显微镜']))
register('金融监管局',design([9,17],['金融监管','柜台','资料柜','办公桌'],['稽核室','仪表','资料柜']))
register('应急中心',design(always,['应急服务','柜台','仪表','长椅'],['急救站','诊台','床'],['调度室','办公桌','仪表']))
register('证券交易所',design([9,16],['行情大厅','柜台','仪表','长椅'],['业务部','办公桌','资料柜']))
register('物流中心、冷链物流、轨道发射港',design([5,23],['发货大厅','柜台','包裹架','邮筒'],['配载室','办公桌','仪表']))
register('通信站',design([6,22],['广播室','柜台','资料柜','办公桌'],['机房','仪表','工具箱']))
register('回收站',design(day,['回收点','柜台','储物柜'],['分拣线','工作台','仪表']))
register('装配厂、机械厂、化肥厂、自动化工厂、电子晶圆厂、机甲工坊、纳米制造厂、自主机械工厂',design(day,['接单处','柜台','资料柜'],['装配线','工作台','工具箱','仪表']))
register('农场',design([5,20],['农舍','柜台','粮箱','储物柜'],['育苗室','育苗床','水井','工具箱']))
register('电力站、发电站、光伏电站阵、聚变电站、晶核反应堆、反物质能源核',design(always,['配电间','仪表','工具箱'],['控制室','办公桌','仪表']),'职员')
register('排水站、水塔',design(always,['泵房','仪表','水井'],['检修间','工具箱','工作台']),'职员')
register('钟楼、榆灯钟塔、山顶灯塔',design(day,['塔底','仪表','工具箱'],['瞭望台','望远镜','长椅']))
register('剧院',design([10,23],['观众席','舞台','椅子'],['后台','镜子','衣柜']))
register('浴场',design([6,23],['更衣间','镜子','衣柜'],['温泉','浴池','长椅']))
register('水井、绿洲水井',design(always,['井台','水井','长椅']))
register('露天厨房',design(always,['营地','炉灶','长椅']))
for(const [kind,env] of Object.entries(habitats)){
  const rock=kind==='矿洞'||kind==='山体裂隙'||kind==='天然洞穴'
  register(kind,design(always,['入口','观察点',env.humidity>80?'水潭':'栖木'],
    ['深处',rock?'岩层':'观察点','栖木'],['隐蔽支洞','观察点',env.humidity>70?'水潭':'栖木']),kind==='树洞'?'巢穴':'公开')
}
const offices:Record<string,Area[]>={
  公所:[['法院','柜台','资料柜','长椅'],['法律援助','柜台','书架'],['调解室','沙发','柜台']],
  银行:[['金融监管','柜台','资料柜']],
  巡防所:[['警务接待','柜台','长椅'],['环境监管','柜台','资料柜']],
  消防站:[['应急服务','柜台','长椅']]
}
export const reception=(kind:string)=>!!offices[kind]
export const designFor=(kind:string)=>designs[kind]
export type Furniture={kind:ObjectKind;room:number;cell:number;at:number}
export type Interior={areas:{name:string;floor:string;parent:number;z:number;staff:boolean}[];items:Furniture[];cells:Set<number>;links:Map<number,number[]>}
export const stride=300,side=20,entrance=12*side+10,backDoor=4*side+10
export const roomAt=(cell:number)=>Math.floor(cell/stride)
export const cellX=(cell:number)=>cell%side,cellY=(cell:number)=>Math.floor((cell%stride)/side)
const cache=new Map<string,Interior>()
// Keep the item order stable. Visits, moves and jobs save the item index.
const layouts:Record<string,[number,number][]>={
  客厅:[[6,10],[15,6],[6,6]],卧室:[[5,7],[13,10]],厨房:[[5,6],[12,6]],营帐:[[5,7],[14,6],[11,10]],
  病房:[[6,8],[14,8]],门诊:[[6,10],[14,6]],留观室:[[6,7],[14,10]],急救站:[[14,7],[5,10]],
  阅览室:[[5,6],[11,10]],自习室:[[7,7],[13,10]],教师办公室:[[7,10],[14,6]],
  接待室:[[7,6],[14,10]],接待大厅:[[13,6],[6,10]],会谈室:[[10,7],[5,10]],
  餐厅:[[5,6],[10,10],[15,7]],面包柜:[[10,7],[15,10]],鲜鱼摊:[[6,8],[14,6]],果蔬摊:[[15,6],[6,8]],
  大堂:[[10,6],[5,10]],客房:[[13,7],[5,8]],营业厅:[[6,7],[14,10],[14,6]],
  邮务厅:[[5,10],[12,6]],分拣间:[[14,6],[6,10]],发货大厅:[[10,7],[4,6],[16,10]],
  候车厅:[[4,6],[12,10]],售船票处:[[15,7],[7,10]],候船区:[[7,10],[14,6]],出发区:[[11,10],[5,6]],
  作业间:[[10,7],[4,10]],冶炼间:[[6,7],[14,10]],修船台:[[4,10],[12,7]],加工间:[[13,8],[6,6]],
  实验室:[[7,10],[15,6]],标本厅:[[10,7],[5,10]],遗址展厅:[[7,8],[15,6]],观星台:[[10,7],[5,10]],
  种植区:[[7,7],[13,6]],饲养间:[[10,10],[5,6]],谷仓:[[13,8],[5,6]],育苗室:[[11,7],[5,6],[15,10]],
  观众席:[[10,7],[10,11]],温泉:[[9,8],[16,10]],观景台:[[12,10],[5,7],[15,6]],
  法律援助:[[10,6],[4,7],[15,10]],服务大厅:[[10,6],[13,10]],调解室:[[5,10],[12,6]],
  环境监管:[[6,7],[14,6],[12,10]],金融监管:[[10,7],[4,6],[15,10]],广播室:[[6,7],[15,6],[10,10]],
  配电间:[[10,7],[16,10]],泵房:[[5,6],[12,8]],农舍:[[5,7],[12,10],[15,6]]
}
type Fittings=Record<string,[ObjectKind,number,number][]>
const fittings:Fittings={
  客厅:[['椅子',14,10]],厨房:[['椅子',8,10],['椅子',11,10]],卧室:[['衣柜',15,6]],
  门诊:[['长椅',13,10],['仪表',5,6]],病房:[['床',11,8]],留观室:[['床',13,6]],
  阅览室:[['书架',10,6],['书架',15,6],['课桌',6,10],['课桌',14,10]],
  自习室:[['课桌',4,7],['课桌',12,7],['课桌',15,7],['书架',5,10]],
  候车厅:[['长椅',6,10],['售票机',7,6],['仪表',14,6]],售船票处:[['长椅',13,10],['望远镜',5,6]],
  邮务厅:[['包裹架',5,6],['长椅',14,10]],作业间:[['储物柜',15,6],['工作台',12,11]],
  种植区:[['育苗床',7,11],['育苗床',13,11]],谷仓:[['粮箱',6,10]],
  饲养间:[['食槽',13,6]],大堂:[['长椅',14,10]],餐厅:[['餐桌',5,10],['餐桌',15,10]],
  观众席:[['椅子',5,11],['椅子',7,11],['椅子',13,11],['椅子',15,11]],
  实验室:[['显微镜',13,10],['仪表',5,6]],面包柜:[['货架',5,7]]
}
const specialties:Fittings={
  木屋:[['书架',10,6]],树顶小屋:[['望远镜',10,6]],海岛别院:[['长椅',10,6]],
  雪山营地:[['炉灶',5,11]],街角面包坊:[['菜单',5,10]],杂货铺:[['货架',6,11]],
  菜市场:[['鱼箱',6,11]],集市:[['粮箱',6,11]],遗迹档案馆:[['书架',14,10]],
  河畔书屋:[['椅子',4,10]],冶炼厂:[['熔炉',13,7]],木工坊:[['工具箱',5,6]],
  林间木工坊:[['工作台',5,6]],芦苇工坊:[['储物柜',5,6]],渔网坊:[['货架',5,6]],
  商队驿站:[['粮箱',5,6]],驿路客栈:[['包裹架',15,6]],帆船码头:[['仪表',10,6]],
  矿车站:[['工具箱',10,6]],珊瑚保育站:[['水潭',10,6]],极光台:[['望远镜',15,7]],
  鸡舍:[['栖木',5,10]],牛棚:[['食槽',15,10]],蜂房:[['观察点',6,10]],
  谷物风车:[['粮箱',6,10]],梯田水渠:[['水井',10,8]],观鸟栈台:[['栖木',5,10]],
  萤火亭:[['观察点',6,10]],河畔凉亭:[['长椅',6,10]],水塔:[['仪表',15,10]],
  榆灯钟塔:[['长椅',6,10]],山顶灯塔:[['望远镜',6,10]],绿洲水井:[['水潭',6,10]]
}
const orient=(p:Place,x:number)=>noise(p.p,137)>.5?19-x:x
function placement(p:Place,name:string,items:ObjectKind[]){
  const slots=layouts[name]??(habitats[p.kind]?[[4,7],[15,7]]:[[5,6],[14,8],[9,10]])
  const plan=items.map((kind,i)=>{
    const [x,y]=slots[i]
    return {kind,x:orient(p,x),y}
  })
  if(p.kind==='法院'&&name==='法院'){
    return [{kind:'柜台' as const,x:10,y:6},{kind:'资料柜' as const,x:4,y:6},
      ...[5,8,12,15].map(x=>({kind:'长椅' as const,x,y:10}))]
  }
  if(plan.length===3&&['警务接待','应急服务','行情大厅'].includes(name)){
    plan[0].x=6;plan[0].y=6;plan[1].x=14;plan[1].y=6;plan[2].y=10
  }
  if(name==='教室'){
    plan.splice(0,plan.length,{kind:'讲台',x:4,y:5},{kind:'书架',x:15,y:5})
    for(const y of [7,9,11])for(const x of [4,6,8,11,13,15])plan.push({kind:'课桌',x,y})
  }
  if(name==='业务部'||name==='调度室'){
    plan[1].x=15;plan[1].y=5
    plan.shift()
    for(const y of [7,10])for(const x of [4,8,12,16])plan.push({kind:'办公桌',x,y})
  }
  return plan
}
function floorPlan(p:Place,state?:RoomState){
  const env=habitats[p.kind],design=designFor(p.kind)
  const rooms=design.rooms.slice()
  if(!env&&p.level>=2)rooms.push(['储藏间','储物柜','粮箱'])
  if(!env&&p.level>=3)rooms.push(['屋顶','望远镜','长椅'])
  const firstPublic=rooms.length
  if(offices[p.kind])rooms.push(...offices[p.kind])
  if(env&&p.kind==='树洞')rooms.push(['冠层巢台','观察点','栖木'])
  if(env&&env.humidity>=80&&p.kind!=='树洞')rooms.push(['含水层','水潭','观察点'])
  const layout:Interior={areas:[],items:[],cells:new Set(),links:new Map()}
  for(const [i,[name,...furniture]] of rooms.entries()){
    const z=env?(p.kind==='树洞'?i:-i):name==='屋顶'?2:name==='储藏间'?-1:i>=firstPublic?1:i>1?1:0
    const floor=env?z<0?'地下'+(-z)+'层':z?'树冠 '+z+' 层':'入口':z<0?'地下室':z===2?'屋顶':z?'二楼':'一楼'
    const parent=i===0?-1:i===2?1:0
    layout.areas.push({name,floor,parent,z,staff:design.gate==='职员'&&i<firstPublic||['证物室','审判室','稽核室','机房'].includes(name)})
    const offset=i*stride
    for(let y=4;y<=12;y++)for(let x=2;x<=17;x++){
      const middle=x>=9&&x<=11||y===9
      if(env&&!middle&&noise(p.p+i,y*side+x)<.13+(100-env.light)/600)continue
      layout.cells.add(offset+y*side+x)
    }
    for(const {kind,x,y} of placement(p,name,furniture)){
      const local=state?.moved?.[layout.items.length]??(x+y*side)
      const cell=offset+local,at=cell+side
      layout.cells.delete(cell);layout.cells.add(at)
      if(env)for(let q=at+side;q<=offset+9*side+cellX(at);q+=side)layout.cells.add(q)
      layout.items.push({kind,room:i,cell,at})
    }
    if(!i)continue
    const source=parent*stride+9*side+(i===1||i===2?2:i===3?17:10)
    const target=offset+entrance
    const add=(a:number,b:number)=>layout.links.set(a,[...(layout.links.get(a)??[]),b])
    add(source,target);add(target,source)
  }
  function furnish(room:number,items?:Fittings[string]){
    for(const [kind,x,y] of items??[]){
      const cell=room*stride+y*side+orient(p,x)
      layout.cells.delete(cell)
      layout.items.push({kind,room,cell,at:cell+side})
    }
  }
  layout.areas.forEach((area,i)=>furnish(i,fittings[area.name]))
  furnish(0,specialties[p.kind])
  return layout
}
export function interior(p:Place,state?:RoomState){
  const key=[p.kind,p.p,p.level,JSON.stringify(state?.moved)].join('|')
  let map=cache.get(key)
  if(!map){
    map=floorPlan(p,state)
    if(cache.size>=64)cache.delete(cache.keys().next().value!)
    cache.set(key,map)
  }
  return map
}
export function indoorRoute(map:Interior,start:number,end:number){
  const queue=[start],previous=new Map([[start,start]])
  for(let i=0;i<queue.length;i++){
    const p=queue[i]
    if(p===end){
      const route=[p]
      while(route[route.length-1]!==start)route.push(previous.get(route[route.length-1])!)
      return route.reverse()
    }
    for(const q of [p+1,p-1,p+side,p-side,...(map.links.get(p)??[])]){
      if(!map.cells.has(q)||previous.has(q))continue
      previous.set(q,p);queue.push(q)
    }
  }
  return []
}
