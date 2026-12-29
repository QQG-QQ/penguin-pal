import type {Brush} from './worldScenery'

const ink='#423444',sun='#f9bf39',ivory='#fff1c5'
// Each row is eleven pixels wide. d/g/l/s are foliage, k/f/o shade the harvest.
const leaves:Record<string,string>={d:'#1c5434',g:'#50953c',l:'#a3d348',s:'#447031','*':'#fff7d7'}
type Pixel=[x:number,y:number,width:number,color:string]
function plant(dark:string,base:string,light:string,pattern:string){
  const palette:Record<string,string>={...leaves,k:'#'+dark,f:'#'+base,o:'#'+light}
  const rows=pattern.split('/')
  const pixels:Pixel[]=[]
  for(const [j,row] of rows.entries()){
    for(let i=0;i<row.length;){
      const symbol=row[i],start=i++
      while(row[i]===symbol)i++
      if(symbol!=='.')pixels.push([start,j-rows.length,i-start,symbol])
    }
  }
  return {pixels,palette}
}
const models:Record<string,ReturnType<typeof plant>>={
  草莓:plant('9a2c45','e54a47','ff9264','....lg..lg./.ll.gl.glgd/.ggdgdggdd./..dggsg.llg/.lggdsglggd/.dggglgddd./.o*fkdgffk./.ffokdf*ffk/..fk.gfokd./.....d.k...'),
  番茄:plant('8e2830','d94426','ff9940','.....lg..../.lg.dgsglgd/.ggdgsdgd../..dgds.lgg./.offfgdgdd./.o*ffksdggd/.ffffksffo./..kkkso*ffk/.lggdsffffk/..ddds.kkk.'),
  南瓜:plant('9b4220','ec7820','ffbb3d','......lgg../.lgg.gdggd./.gggdggd.../..dd.s..ggd/..ffksffdg./.ofkofkofk./oofkoofkofk/oofkoofkofk/ffkkoffkffk/.ffkffkffk./..kkkkkkk..'),
  萝卜:plant('b08682','f9daca','fffbea','.....lg..../.glg.gl.gl./.lgg.gg.lgd/..dggdgggd./...ddgdd.../...foook.../..foo*ook../..kfoooof../...kfoof.../....kff..../.....f.....'),
  春笋:plant('624126','b67a37','eac462','.....l...../....lgg..../....ggd..../....fok..../...fookk.g./...kfofk.lg/.g.kkooofgd/.ld.fkkokd./.fgfoofkkk./.kkkfffffk./..kkkkkkk..'),
  西瓜:plant('205333','378347','9fc74a','..gl....lg./.lggdg.ggd./..dd.dgg.../...lfgflf../.flfgffglf./.glffggfglk/klgffglfglk/klgffglfglk/kgfffgffgfk/.fgffgfggk./..kkkkkkk..'),
  甘薯:plant('843756','c2676c','f5b187','.lg.gl..lg./.gglgdglggd/..ggd.gggd./...dgggd.../.gllgdgllg./.dgggsgggd./..dddsdd.../.kfffg.ffo./.foofkfoofk/..kkk.kffk.'),
  白菜:plant('65914d','b6dd70','fff1bd','...llglg.../..lfogflg../.gfofoofgl./.lfogofofg./.gloffffgl./dgfloofglgd/.ggfooflggd/.dglfolggd./..dffoffd../...koook.../....kkk....'),
  豌豆:plant('3f782b','82c839','c8ee60','.....gl.g../...lgsggd../..gldsg..../..d.dsgllg./.lg.gs.gg../.gdofslgdo./..ofksd.ofk/..foks.ofk./...fks.fok./.....d..k..'),
  香瓜:plant('9e7736','e3bf4e','ffe995','.lg..g.llg./.ggdgsglgd./..dd.s.dd../...ofkfo.../..of*fffo../.ooffofffk./.ofoffoffk./.foffofffk./.kffoffffk./..kffoffk../...kkkkk...'),
  燕麦:plant('a47839','e3ba56','fceba5','.....o...../..o..sfo.../..s.os.ko../.osf.s..f../.fs..s.off./..so.s.s.o./..sfgs.s.../.gs..sgs.l./.lgs.gs.gd./..dsgsgsd../....ddd....'),
  雪里红:plant('345c37','67933a','b5bf4e','..lg..lgl../.lglg.gglg./..dglglgd../.lgdggd.gl./gglgdg.gglg/.dgggsglgd./.lgdgsdgll./.dglgsglgd./..dofsfod../...kffkd...'),
  油菜:plant('b18b26','f8bf28','fff46b','....ofo..../....fof.fo./.of..f.of*./.ffogs..f../..fs.sgs.../.l.gsds.ll./.lgdgsdlgd./..dggsggd../...ldsglg../...dgsgd.../.....d.....'),
  青椒:plant('246044','53962c','abda42','....lg...../.lgggsgllg./..ggdsggd../..d.gg.dgl./..g..s..gd./.ofoksgffk./.offksfoofk/.offksfoffk/.ffk.sfoffk/..k..d.fkf.'),
  红薯:plant('87344d','d45a42','f69c57','..lggg...../.lggdg.lgl./..gddsgggd./...glsdgd../.lgdgslgllg/.gdggsgggd./..dd.s.dd../...ofkff.../..ofkkfofk./.ofkk..kfof/.kk.....kk.'),
  冬葵:plant('27533e','449056','93c858','....llg..../...lgoglg../...gggggd../....dgd..../.llg.s.llg./lgoglsglogg/.ggddsdggd./..dgsogdd../...lgogl.../....ggd....'),
  小葱:plant('60905a','c2d894','fff8ce','....l...g../..g.l..gl../..lg.g.gd../g.dg.g.dg.g/lg.g.g.g.lg/.g.gdlg.gg./.dg.dgg.gd./..g..gg.g../..fo.oo.of./..ko.fo.fk./...k.kk.k..'),
  茄子:plant('462851','713c92','bb84e2','.....lg..../.lg.gslgl../.ggdgsdggd./..dggs..ggd/..g..sg.g../..of.s.fo../.oofks.fofk/.offks.ofkk/kfffks.fkk./.kkk.d.....'),
  紫甘蓝:plant('512d68','8746a0','d88bdf','...ffoff.../..fokfkof../.fokoookof./.kofkfkkofk/fkffokfofof/foffkfokkfk/kfoofkfkofk/.kfokfkofk./..kffoffk../...kkkkk...'),
  菠菜:plant('164d38','298442','7cc549','.....lg..../.ll.gog.lg./.gogggdgogd/.dggdsgggd./..dg.s.gd../.lgggsggll./.goggsdgogd/..dggsggd../....dgd....'),
  莴苣:plant('589437','99c73f','d8e963','...l.lo..../.llfgoogll./lgolfogofog/.gflgolfggd/..gffofogd./.glggffglg./.dglfofggd./..dgffggd../...dkkkd...'),
  黄瓜:plant('214d32','437d32','8fba46','..s.lgg.s../..sssgsss../.lg..sglgg./.gdgls.dg../..ggds..f../.of..s.ofk./.ofk.s.ofk./.ofk.s.ffk./.fk..s.ffk./..s..s.kk../..s..d..s..'),
  芋头:plant('65424a','a46b4c','e4b084','....ggll.../.llggdglgg./.gldggdogd./.ggldggdd../.dggld.slg./..ddgssggd./....dssgd../.....ss..../...kffok.../..koffffk../...kkkfkk..'),
  抱子甘蓝:plant('336734','62a344','b6d95c','...lgllg.../.lggglgglg./..ddgsgdd../....oso..../...ofsofk../....kskk.../...ofsofk../...fksffk../....osok.../...ofsofk../....ddd....'),
  青豆:plant('306334','5b9f3d','9cca48','..glg..lg../.lggdglggd./..dggsgdd../.llkdslglg./.ggofsdggd./..kofdgof../...kfs.ofk./.lggds.fk../..dggsglg../.....ddgd..'),
  甜玉米:plant('ac661e','efab1b','ffe87a','.....o...../....oso..../.l...s..lg./..lg.s.lgd./..dggsofg../.ofgdsoof../.oofgsoofg./.gofdsffgd./.dgfgslgd../..dggsgd.../....dgd....'),
  胡萝卜:plant('ab421f','f17a1e','ffc05a','..gl.lg..g./..dg.gl.gl./.g.glgg.gd./.lgdgsggd../..dddsdd.../..foooofk../...ffkff.../...koffk.../....ffk..../....kfk..../.....k.....'),
  冬莴笋:plant('46744b','82b761','d0e797','...lglgl.../..lgldglg../.glggogglg./..gggfggg../.lggdofggd./..dggofgd../...dgffg.../....koog.../....ffk..../....kof..../....kkk....'),
  蓝莓:plant('353a86','505dc6','9db9ff','...g.ll..g./.llgdsdglg./.ggdogs.gd./.ofgffk.of./.ffk.kgffk./..kggsgkk../.glgdsdglg./.ggofs.offk/..ffks.ffk./...kgdgd...'),
  苦瓜:plant('437624','87ae32','c7da56','.ssslslgss./.gllgsdgsg./.dggds..gg./..d..s..g../..fo.s.of../.ofoks.fof./.fof.sofok./.kof.sfofk./..kf.s.ofk./..s..s.fk../..s.....s..'),
  棉花:plant('99704b','f2e3c4','fffff0','....oo...../...offo..../.lg.ff.glg./.dggdsggd../.oo.gs.oo../offoksoffo./.ffkgskffk./..dg.sgd.../.lgggsglgd./...ddsdd...'),
  羽衣甘蓝:plant('224d42','397855','71b56c','....gog..../..gofffog../.gfokfkofg./.fkggofgkf./.glfogoflg./..dgfsfgd../.lgggsfggl./.dgfosoogd./..ddfsfdd../....dgd....'),
  蚕豆:plant('385e29','73973c','aac755','..lg.g.g.../.ggdgsdglg./..dg.s.ggd./..*..sl*d../.glggsglg../.gd.dsggld./..offsgdgd./.offks.ffo./.kff.s.kffk/...dgsdgkk./....ddd....'),
  秋葵:plant('275735','458335','9fbe4c','.....*...../....*f*..../.o..gsg..o./.of..s..fo./..of.s.fok./.lgogsgkgd./.dggds.lgg./..dgsdggd../...lgsgl.../....dsd....'),
  高粱:plant('6a3026','b34a26','ef8c41','.....o...../....ofo..../..o.offf.o./.fofkffkoff/.ffk.kskkfk/..s..s..s../..sg.s.gs../.gsggsggs.g/..dgdsdggd./...sgsgs.../....dsd....'),
  大蒜:plant('997184','e3c6c0','fff6cf','...lg..g.../..gdg.gl.../..d.g.gg.l./.lg.dgsggd./..dg.gs.d../....gsg..../...fook..../..fofoof.../.fofofoofk./.kffoffffk./..kkfkkfk..'),
  芦笋:plant('275434','56983c','abd051','.....f...../....fof..../..f.kfk..../.fof.o..of./.kfk.f.kfo./..o.gfg.f../..f.gog.f../..fg.fo.f../.dgf.ogfgd./..df.fgf.../...gdfgd...'),
  向日葵:plant('b16921','ffab14','ffe33d','....fof..../..offoffo../..ffkkkff../.ofkkokkfo./..ffkkkff../..offoffo../.lg.fof.lg./.dgg.s.ggd./..dggsggd../.....sgl.../.....dd....'),
  荞麦:plant('b76861','eda692','fff4e2','....o*o..../.oo.of*.oo./.*f*.s.*fo./..s..s..s../..sgsg.gs../.ggdgsdglg./...sgs.gs../.lgdgsgdg../...dgsd..../.....d.....'),
  香菜:plant('296335','4c9b35','9bd849','..g..og..g./.gog.og.gog/..g.gog..g./..s..g..s../.ogsgsgsg../goggsdsgog./..gs.s.g.g./...dgsdg.../....dsd....'),
  小麦:plant('a77135','e2a43f','fbe38a','.....o...../..o.oo..o../.oo..fo.oo./..fooo.of../.oo..fo.oo./..fo.k.of../..sg.s.gs../..s.gsg.s../.ggsgsgsgg./...dgsgd.../....ddd....'),
  玉米:plant('9c5422','c9831b','fcd15b','.....s...../...sssss.../.gl..s..lg./..dg.sggd../....gsdfg../..llgsoof../..dggsoof../..fgdskfgd./.gggsdgdd../...dgsd..../.....d.....'),
  亚麻:plant('464689','697de5','afceff','..o..o..o../.ofoof.ofo./..o.sso.o../..s.gs..s../..sg.s.gs../..s..s..sg./..gs.s.gs../...sgsgs.../...dgsdg.../....dsd....'),
  薄荷:plant('704581','ae83d8','ebccff','.....o...../....fof..../....kfk..../..ll.s.lg../.lgogsgolg./..ggdsdgg../.lg..s.glg./.gglgsdlgd./..ddgsggd../....dsd....'),
  香菇:plant('5f3530','9b5338','e9ac6b','....foo..../...o*ffo.../..offfoff../..kkkkkkk../....**f..../.oof**f.oo./o*of**fooff/kkkk**fkkkk/.*f.**f.*f./.kk.kkk.kk.'),
  苜蓿:plant('633b83','a85bbb','e698dd','.....o...../....ofo..../.of.fff.fo./ofok.k.offo/.fk..s..fk./..s.lgl.s../.lglggdlgl./.gggsdsggg./..dggsggd../....ddd....')
}
const green:Record<string,string>={...leaves,k:'#306133',f:'#79ac42',o:'#bcda67'}
export function cropArt(r:Brush,x:number,y:number,name:string,growth:number){
  const model=models[name]
  if(!model)return
  const size=growth<.2?.7:growth<.5?1.15:growth<.78?1.6:2
  const colors=growth>=.78||name==='香菇'?model.palette:green
  const left=x-Math.round(5.5*size)
  r(x-4*size,y+3,8*size,3,'#341c3250')
  for(const [u,v,n,c] of model.pixels){
    const a=Math.round(u*size),b=Math.round(v*size)
    r(left+a,y+5+b,Math.round((u+n)*size)-a,Math.round((v+1)*size)-b,colors[c])
  }
}
export function produceStand(r:Brush,x:number,y:number,units:number){
  r(x-21,y-20,42,21,ink);r(x-19,y-17,38,14,'#935035')
  r(x-21,y-10,42,8,'#d18b47');r(x-22,y-11,44,2,ivory)
  for(const d of [-20,18])r(x+d,y-29,3,31,ink)
  for(let i=0;i<8;i++)r(x-24+i*6,y-32,6,12,i%2?'#278582':'#ffebad')
  r(x-8,y-39,16,19,ink);r(x-6,y-35,12,13,ivory)
  for(const d of [-4,2])r(x+d,y-33,2,3,ink)
  r(x-3,y-29,6,3,sun)
  for(let j=0;j<units;j++)r(x-16+j%6*6,y-16-5*Math.floor(j/6),5,5,j%2?'#f87a42':'#aacc4b')
  if(!units)r(x-15,y-18,30,5,'#6e5442')
}
