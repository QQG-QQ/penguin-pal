import {island,lotAt,regions} from './worldMap'

export const crops=[
  '草莓','番茄','南瓜','萝卜','春笋','西瓜','甘薯','白菜','豌豆','香瓜','燕麦','雪里红',
  '油菜','青椒','红薯','冬葵','小葱','茄子','紫甘蓝','菠菜','莴苣','黄瓜','芋头','抱子甘蓝',
  '青豆','甜玉米','胡萝卜','冬莴笋','蓝莓','苦瓜','棉花','羽衣甘蓝','蚕豆','秋葵','高粱','大蒜',
  '芦笋','向日葵','荞麦','香菜'
]
export const shoals=[
  ['溪鲈','虹鳟','银鲫','金尾鱼'],
  ['铜钱鳊','青石鲴','小芒鱼','红锦鲤'],
  ['松针鳟','石斑溪哥','柳叶鱼','银须鳅'],
  ['夜光鳗','紫纹鲶','幽蓝灯鱼','雾鲮'],
  ['泥鳅','荷花鲫','白条鱼','长吻鳢'],
  ['赤背鳟','矿纹鳅','铜鳞鲤','赭石鱼'],
  ['雪鳟','银鳕','冰晶鲑','白鳍鱼'],
  ['绿洲鳉','盲鱼','金砂鳅','沙纹鳊'],
  ['化石鱼','星斑鲶','月牙鳍','青铜鲴'],
  ['草鱼','麦穗鱼','青鲲','金线鲤'],
  ['蓝鳍金枪鱼','黑鲷','比目鱼','海鲈','鲅鱼','凤尾鱼'],
  ['小丑鱼','蝴蝶鱼','鹦嘴鱼','狮子鱼','月光鲷','孔雀鱼']
]
export const fish=shoals.flat()
export const neighbors=['小栗','阿松','铃铛','青稞','杉叔','苔米','露露','团团','芦叶','阿泽','铜豆','石榴',
  '雪绒','白果','沙枣','阿漠','星尘','九月','穗穗','小牧','贝拉','潮生','珊珊','椰青']
export const trades=['农户','木匠','面包师','钟表匠','护林员','养蜂人','摄影师','草药师','摆渡人','编织师',
  '矿工','铁匠','探险家','教师','商人','陶工','科研员','天文学家','牧场主','磨坊主','船长','渔夫','商人','果农']

// Stable project identifiers are shared with older saves.
export const works=[
  ['bakery','街角面包坊'],['library','河畔书屋'],['clock','榆灯钟塔'],
  ['sawmill','林间木工坊'],['apiary','蜂房'],['lodge','树顶小屋'],
  ['fungus','蘑菇棚'],['herbs','药草屋'],['lantern','萤火亭'],
  ['weaver','芦苇工坊'],['lotus','莲池'],['boardwalk','观鸟栈台'],
  ['tram','矿车站'],['forge','冶炼坊'],['crusher','碎石机'],
  ['camp','雪山营地'],['igloo','冰屋'],['observatory','极光台'],
  ['well','绿洲水井'],['kiln','陶窑'],['caravan','商队驿站'],
  ['archive','遗迹档案馆'],['museum','化石馆'],['orrery','观星仪'],
  ['terrace','梯田水渠'],['mill','谷物风车'],['glasshouse','四季温室'],
  ['dock','帆船码头'],['smoker','熏鱼屋'],['net','渔网坊'],
  ['hut','海岛别院'],['orchard','椰林果园'],['coral','珊瑚保育站']
] as const
export type Work=typeof works[number][0]
export const workIndex=(key:string)=>works.findIndex(row=>row[0]===key)
export const workRegion=(index:number)=>Math.floor(index/3)+1
export const workTile=(index:number)=>lotAt(workRegion(index),index%3)
const costs=[{wood:12,stone:6,coin:6},{wood:18,stone:12,iron:4},{wood:24,stone:18,gem:3,coin:9}]
export const buildings=Object.fromEntries(works.map(([key,title],i)=>[key,[title,costs[i%3]] as const])) as Record<Work,readonly [string,typeof costs[number]]>
export type Land={visits:number;last:number;cut:number}
export function newLands(){return regions.map((_,i)=>({visits:i===0?1:0,last:0,cut:0}))}
export function fieldCount(built:readonly string[]){
  return 12+['terrace','mill','glasshouse'].filter(k=>built.includes(k)).length*64
}
export const unlocked=(i:number,built:readonly string[])=>i!==island||built.includes('pier')
