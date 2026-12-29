import type {Habitat} from './worldNature'

export const groups=['哺乳动物','鸟类','爬行动物','两栖动物','鱼类','昆虫','甲壳类','软体动物'] as const
type Sprite='deer'|'goat'|'fox'|'hare'|'boar'|'seal'|'panda'|'bat'|'duck'|'crane'|'bird'|'turtle'|
  'lizard'|'frog'|'fish'|'bee'|'butterfly'|'crab'|'shrimp'|'snail'|'octopus'
type Profile=[
  name:string,english:string,latin:string,group:typeof groups[number],home:Habitat[],
  hours:'昼'|'夜'|'晨昏'|'全天',diet:'植食'|'肉食'|'杂食'|'滤食',food:string,
  range:number,speed:number,size:number,years:number,temper:'警觉'|'温和'|'勇敢',
  social:number,rarity:number,seasons:string,sprite:Sprite,sound:'草叶'|'拍翅'|'水花'|'振翅'|'蛙鸣'|'沙砾'
]
// Range in tiles, speed in tiles per second, sprite scale and population lifespan are game values.
const profiles:Profile[]=[
  ['麻雀','Eurasian tree sparrow','Passer montanus','鸟类',['草原','丘陵','温带森林','竹林','海岸','针叶林'],'昼','杂食','草籽、昆虫',4,1.2,.47,4,'警觉',5,1,'春夏秋冬','bird','拍翅'],
  ['原鸽','Rock dove','Columba livia','鸟类',['草原','丘陵','温带森林','海岸','峡谷','戈壁'],'昼','植食','谷粒、草籽',5,.78,.7,7,'温和',5,1,'春夏秋冬','bird','拍翅'],
  ['流浪猫','Domestic cat','Felis catus','哺乳动物',['温带森林','丘陵','草原','海岸','竹林','针叶林'],'晨昏','肉食','鼠类、小型鸟类',4,.71,.67,9,'警觉',1,2,'春夏秋冬','fox','草叶'],
  ['骡鹿','Mule deer','Odocoileus hemionus','哺乳动物',['丘陵','温带森林','草原'],'晨昏','植食','草叶、嫩枝',6,.62,1.1,12,'警觉',4,1,'春夏秋冬','deer','草叶'],
  ['郊狼','Coyote','Canis latrans','哺乳动物',['草原','丘陵','温带森林','戈壁'],'晨昏','杂食','小型动物、浆果',7,.92,1,10,'勇敢',2,3,'春夏秋冬','fox','沙砾'],
  ['港海豹','Harbor seal','Phoca vitulina','哺乳动物',['海岸','海洋'],'全天','肉食','鱼、虾',5,.6,1.1,25,'温和',3,2,'春夏秋冬','seal','水花'],
  ['加州地松鼠','California ground squirrel','Otospermophilus beecheyi','哺乳动物',['丘陵','温带森林','草原'],'昼','杂食','种子、昆虫',4,.85,.55,5,'警觉',3,2,'春夏秋','hare','草叶'],
  ['赤狐','Red fox','Vulpes vulpes','哺乳动物',['温带森林','针叶林','丘陵','草原'],'夜','杂食','鼠兔、浆果',7,1,.9,6,'警觉',1,2,'春夏秋冬','fox','草叶'],
  ['北极狐','Arctic fox','Vulpes lagopus','哺乳动物',['极地','苔原'],'全天','肉食','旅鼠、鸟卵',6,.88,.8,5,'勇敢',2,2,'春夏秋冬','fox','沙砾'],
  ['耳廓狐','Fennec fox','Vulpes zerda','哺乳动物',['沙漠','绿洲'],'夜','杂食','昆虫、小型动物',4,.81,.65,10,'警觉',2,2,'春夏秋冬','fox','沙砾'],
  ['北极兔','Arctic hare','Lepus arcticus','哺乳动物',['极地','苔原','雪山'],'晨昏','植食','苔藓、嫩枝',5,.95,.79,5,'警觉',4,1,'春夏秋冬','hare','草叶'],
  ['西伯利亚北山羊','Siberian ibex','Capra sibirica','哺乳动物',['高山','峡谷','雪山','戈壁'],'昼','植食','高山草本',6,.57,1,14,'警觉',4,1,'春夏秋冬','goat','沙砾'],
  ['野猪','Wild boar','Sus scrofa','哺乳动物',['竹林','温带森林','针叶林','热带雨林'],'夜','杂食','块茎、坚果',5,.48,1,10,'勇敢',3,2,'春夏秋冬','boar','草叶'],
  ['大熊猫','Giant panda','Ailuropoda melanoleuca','哺乳动物',['竹林'],'全天','植食','竹叶、竹笋',3,.29,1.2,20,'温和',1,5,'春夏秋冬','panda','草叶'],
  ['大菊头蝠','Greater horseshoe bat','Rhinolophus ferrumequinum','哺乳动物',['洞穴'],'夜','肉食','飞虫',6,1.3,.6,18,'警觉',5,1,'春夏秋','bat','拍翅'],
  ['雪鹭','Snowy egret','Egretta thula','鸟类',['湿地','海岸','湖泊','河流'],'昼','肉食','小鱼、虾',5,.62,.83,12,'警觉',3,2,'春夏秋冬','crane','拍翅'],
  ['大蓝鹭','Great blue heron','Ardea herodias','鸟类',['湿地','湖泊','河流','海岸'],'晨昏','肉食','鱼、蛙',5,.41,1.1,16,'警觉',1,2,'春夏秋冬','crane','水花'],
  ['绿头鸭','Mallard','Anas platyrhynchos','鸟类',['湿地','河流','湖泊','绿洲'],'昼','杂食','水草、水生昆虫',5,.51,.86,8,'温和',4,1,'春夏秋冬','duck','水花'],
  ['西美鸥','Western gull','Larus occidentalis','鸟类',['海岸','岛屿','海洋'],'昼','杂食','鱼、贝类',7,1.12,.9,18,'勇敢',4,1,'春夏秋冬','bird','拍翅'],
  ['加拿大雁','Canada goose','Branta canadensis','鸟类',['湿地','湖泊','河流','苔原'],'昼','植食','嫩草、水草',7,.7,1,16,'勇敢',5,2,'春夏秋冬','duck','拍翅'],
  ['安氏蜂鸟','Anna’s hummingbird','Calypte anna','鸟类',['温带森林','丘陵','草原'],'昼','杂食','花蜜、昆虫',4,1.6,.44,5,'勇敢',1,2,'春夏秋冬','bird','振翅'],
  ['雪鸮','Snowy owl','Bubo scandiacus','鸟类',['苔原','极地'],'全天','肉食','小型哺乳动物',7,1.1,.88,10,'勇敢',1,4,'春夏秋冬','bird','拍翅'],
  ['巨嘴鸟','Toco toucan','Ramphastos toco','鸟类',['热带雨林'],'昼','杂食','果实、昆虫',4,.79,.92,15,'温和',3,2,'春夏秋冬','bird','拍翅'],
  ['西部栅栏蜥','Western fence lizard','Sceloporus occidentalis','爬行动物',['丘陵','温带森林','草原','峡谷'],'昼','肉食','昆虫、蜘蛛',3,.81,.56,6,'警觉',1,1,'春夏秋','lizard','沙砾'],
  ['绿海龟','Green sea turtle','Chelonia mydas','爬行动物',['珊瑚礁','海洋','海岸'],'昼','植食','海草、海藻',5,.36,.96,70,'温和',1,2,'春夏秋冬','turtle','水花'],
  ['沙漠陆龟','Desert tortoise','Gopherus agassizii','爬行动物',['沙漠','戈壁','绿洲'],'昼','植食','野草、花朵',2,.15,.75,60,'温和',1,2,'春夏秋','turtle','沙砾'],
  ['绿鬣蜥','Green iguana','Iguana iguana','爬行动物',['热带雨林','岛屿'],'昼','植食','树叶、花朵',4,.5,1,12,'警觉',2,2,'春夏秋冬','lizard','草叶'],
  ['加州细螈','California slender salamander','Batrachoseps attenuatus','两栖动物',['温带森林','丘陵','湿地'],'夜','肉食','蠕虫、小型昆虫',2,.24,.45,8,'警觉',1,1,'春秋冬','lizard','草叶'],
  ['中国雨蛙','Chinese tree frog','Hyla chinensis','两栖动物',['竹林','湿地','温带森林'],'夜','肉食','飞虫',3,.49,.51,5,'警觉',2,1,'春夏秋','frog','蛙鸣'],
  ['红眼树蛙','Red-eyed tree frog','Agalychnis callidryas','两栖动物',['热带雨林'],'夜','肉食','飞虫',3,.48,.55,5,'警觉',1,2,'春夏秋冬','frog','蛙鸣'],
  ['虹鳟','Rainbow trout','Oncorhynchus mykiss','鱼类',['河流','湖泊','瀑布'],'昼','肉食','水生昆虫',5,.78,.71,6,'温和',3,1,'春夏秋冬','fish','水花'],
  ['鲤鱼','Common carp','Cyprinus carpio','鱼类',['河流','湖泊','湿地'],'全天','杂食','底栖生物、水草',4,.48,.76,20,'温和',3,1,'春夏秋冬','fish','水花'],
  ['眼斑双锯鱼','Ocellaris clownfish','Amphiprion ocellaris','鱼类',['珊瑚礁'],'昼','杂食','浮游生物、藻类',2,.48,.55,8,'温和',2,1,'春夏秋冬','fish','水花'],
  ['太平洋鲱','Pacific herring','Clupea pallasii','鱼类',['海洋'],'全天','滤食','浮游生物',7,1.16,.54,9,'温和',6,1,'春夏秋冬','fish','水花'],
  ['西方蜜蜂','Western honey bee','Apis mellifera','昆虫',['草原','丘陵','温带森林','绿洲'],'昼','植食','花粉、花蜜',5,1.15,.43,.1,'温和',4,1,'春夏秋','bee','振翅'],
  ['帝王蝶','Monarch butterfly','Danaus plexippus','昆虫',['草原','温带森林','丘陵','海岸'],'昼','植食','花蜜、乳草',6,.77,.58,.5,'温和',3,2,'春夏秋冬','butterfly','振翅'],
  ['蓝闪蝶','Blue morpho','Morpho menelaus','昆虫',['热带雨林'],'昼','植食','熟果汁液',4,.53,.74,.3,'温和',2,2,'春夏秋冬','butterfly','振翅'],
  ['东亚飞蝗','Migratory locust','Locusta migratoria','昆虫',['草原','绿洲','戈壁'],'昼','植食','禾本科植物',4,.84,.4,.3,'温和',4,1,'春夏秋','bee','振翅'],
  ['红岩蟹','Red rock crab','Cancer productus','甲壳类',['海岸','海洋'],'夜','肉食','贝类、螺',3,.39,.72,6,'勇敢',1,1,'春夏秋冬','crab','沙砾'],
  ['日本沼虾','Oriental river prawn','Macrobrachium nipponense','甲壳类',['河流','湖泊','湿地'],'夜','杂食','藻类、碎屑',3,.51,.42,2,'温和',4,1,'春夏秋','shrimp','水花'],
  ['普通章鱼','Common octopus','Octopus vulgaris','软体动物',['珊瑚礁','海洋'],'夜','肉食','蟹、双壳类',3,.41,.82,2,'警觉',1,2,'春夏秋冬','octopus','水花'],
  ['散大蜗牛','Garden snail','Cornu aspersum','软体动物',['温带森林','湿地','竹林','草原'],'夜','植食','叶片、腐植质',2,.085,.46,4,'温和',1,1,'春夏秋','snail','草叶'],
  ['大王砗磲','Giant clam','Tridacna gigas','软体动物',['珊瑚礁'],'昼','滤食','浮游生物、共生藻',0,0,.87,80,'温和',1,3,'春夏秋冬','snail','水花']
]
export const species=profiles.map(([name,english,latin,group,home,hours,diet,food,range,speed,size,years,temper,social,rarity,seasons,sprite,sound])=>
  ({name,english,latin,group,home,hours,diet,food,range,speed,size,years,temper,social,rarity,seasons,sprite,sound}))
export type Species=typeof species[number]
export const inhabitants=new Map<Habitat,Species[]>()
for(const animal of species)for(const place of animal.home){
  if(!inhabitants.has(place))inhabitants.set(place,[])
  inhabitants.get(place)!.push(animal)
}
