"""Build the I-class route database from pinned official PDFs (no mirrors).
Run offline; --download refreshes the exact official URLs before rebuilding.
"""
import argparse,hashlib,json,re,urllib.request
from pathlib import Path
import fitz
ROOT=Path(__file__).resolve().parents[1]
SOURCES=ROOT/'sources'
URL='https://whsd.ru/assets/disclosure/70/'
FILES={
 'base-2026-01-17.pdf':'92-1.pdf', 'base-2026-12-05.pdf':'Pr1_27112026_2.pdf',
 'options-2026-01-17.pdf':'92-2.pdf', 'seasonal-program-2026-12-05.pdf':'Pr1_27112026_3.pdf',
 'shkipersky-2026-01-17.pdf':'95-1.pdf','shkipersky-2026-12-05.pdf':'Pr1_27112026_6.pdf',
 'shuvalov-2026-01-17.pdf':'94-1.pdf','shuvalov-2026-12-05.pdf':'Pr1_27112026_5.pdf',
 'rules-2026-10-01.pdf':'Pravila0926.pdf','rules-amendment-2026-12-05.pdf':'Pr1_27112026_4.pdf',
 'rules-amendment-2026-01-17.pdf':'93-1.pdf'}
POINTS=[('south','кад · юг'),('leninsky','ленинский проспект'),('auto','автомобильная улица'),
 ('krasno','краснопутиловская улица'),('blago','благодатная улица'),('viteb','витебский проспект · шмсд'),
 ('ekat','набережная екатерингофки'),('shkip','шкиперский проток · крузенштерна'),
 ('makar','набережная макарова'),('prim','приморский проспект'),('bogat','богатырский проспект'),
 ('shuval','шуваловский проспект'),('north','кад · север'),('novoe','новое шоссе'),('belo','белоостров · скандинавия')]
def point(text):
 text=text.lower()
 for needle,key in [('юг','south'),('ленин','leninsky'),('автомоб','auto'),('красноп','krasno'),
 ('благод','blago'),('витеб','viteb'),('екатерин','ekat'),('шкипер','shkip'),('макаров','makar'),
 ('примор','prim'),('богат','bogat'),('шувал','shuval'),('север','north'),('новое','novoe'),('белоост','belo')]:
  if needle in text:return key
 raise ValueError(text)
def amount(text):
 match=re.match(r'^\s*([\d\s]+)\s*[₽р]',text)
 assert match,repr(text)
 return int(''.join(match.group(1).split()))
def matrix(filename):
 doc=fitz.open(SOURCES/filename);records={}
 for page_index in [1,2]:
  tables=doc[page_index].find_tables().tables
  assert len(tables)==1
  rows=tables[0].extract();ends=[point(s) for s in rows[0][2:]]
  start=None
  for row in rows[1:]:
   if row[0]:start=point(row[0])
   field='day' if 'ДЕНЬ' in row[1] else 'night'
   assert field=='day' or 'НОЧЬ' in row[1]
   for end,cell in zip(ends,row[2:]):
    if not cell or not cell.strip():continue
    key=start+'>'+end
    records.setdefault(key,{})[field]=amount(cell)
    records[key]['page']=page_index+1
 for key,r in records.items():assert 'day' in r and 'night' in r,key
 return records

def main():
 parser=argparse.ArgumentParser();parser.add_argument('--download',action='store_true');args=parser.parse_args()
 SOURCES.mkdir(exist_ok=True)
 if args.download:
  for name,remote in FILES.items():
   blob=urllib.request.urlopen(URL+remote,timeout=30).read();assert blob.startswith(b'%PDF')
   (SOURCES/name).write_bytes(blob)
 old=matrix('base-2026-01-17.pdf');new=matrix('base-2026-12-05.pdf')
 assert old.keys()==new.keys()
 assert all(old[k]['day']==new[k]['day'] and old[k]['night']==new[k]['night'] for k in old),'I-class base changed; review needed'
 promo={};doc=fitz.open(SOURCES/'seasonal-program-2026-12-05.pdf')
 rows=doc[2].find_tables().tables[0].extract();key=None
 for row in rows[1:]:
  if row[1]:a,b=row[1].split('->');key=point(a)+'>'+point(b)
  field='day' if 'ДЕНЬ' in row[2] else 'night'
  assert amount(row[3])==new[key][field],(key,field)
  promo.setdefault(key,{})[field]=amount(row[4])
 assert len(promo)==24 and all('day' in r and 'night' in r for r in promo.values())
 def charges(a,b):
  if {a,b}=={'shkip','makar'}:return []
  fees=[]
  if 'shkip' in (a,b):fees.append({'label':'шкиперская развязка','day':13,'night':6})
  if 'shuval' in (a,b):
   other=b if a=='shuval' else a;north=other in ['north','novoe','belo']
   fees.append({'label':'шуваловская развязка','day':13 if north else 27,'night':6 if north else 13})
  return fees
 records={}
 for key,previous in old.items():
  a,b=key.split('>');base=new[key];sale=promo.get(key,base);fees=charges(a,b)
  fee_day=sum(f['day'] for f in fees);fee_night=sum(f['night'] for f in fees)
  r={'oldDay':previous['day']+fee_day,'oldNight':previous['night']+fee_night,
     'newDay':sale['day']+fee_day,'newNight':sale['night']+fee_night,
     'baseDay':base['day'],'baseNight':base['night'],'promoDay':sale['day'],'promoNight':sale['night'],
     'fees':fees,'changed':key in promo,'source':'official-pdf','oldPage':previous['page'],'newPage':base['page']}
  if {a,b}=={'prim','bogat'}:
   r['turnaroundCondition']='приморский — богатырский: повторный въезд на богатырском в южном направлении в течение 15 минут.' if a=='prim' else 'предыдущий проезд в северном направлении завершён на богатырском; повторный въезд там же в южном направлении в течение 15 минут, затем выезд на приморский.'
  records[key]=r
 options=[{'id':str(d),'label':'легковой '+str(d),'discount':d,'fee':f} for d,f in [(10,250),(25,1600),(50,3800),(100,9000)]]
 option_text=' '.join(fitz.open(SOURCES/'options-2026-01-17.pdf')[0].get_text().split())
 for opt in options:assert re.search(r'Легковой '+opt['id']+r' '+opt['id']+r' '+r'\s*'.join(str(opt['fee']))+r'\b',option_text),opt
 source_entries=[
 ('base-2026-01-17.pdf','матрица до 5 декабря · приказ № 92','все направления I класса: страницы 2–3.'),
 ('base-2026-12-05.pdf','матрица с 5 декабря · приказ № 59','I класс: страницы 2–3. базовые цены I класса не изменены; сезонная программа применяется отдельно.'),
 ('seasonal-program-2026-12-05.pdf','сезонная программа · приложение № 3','п. 3.1: 05.12.2026–05.03.2027; п. 4.4: совместимость с опциями; стр. 3: 24 направления, точные цены днём и ночью.'),
 ('options-2026-01-17.pdf','стоимость и проценты опций','легковой 10/25/50/100: 250/1600/3800/9000 ₽.'),
 ('shkipersky-2026-12-05.pdf','шкиперская развязка · приказ № 62','13 ₽ днём / 6 ₽ ночью; п. 3: скидка тарифной опции действует и на развязку; п. 4: шкиперский — макарова бесплатно.'),
 ('shuvalov-2026-12-05.pdf','шуваловская развязка · приказ № 61','пвп 13/14: 27/13 ₽; рвп 69/70: 13/6 ₽; п. 3: скидка опции действует на развязку.'),
 ('rules-2026-10-01.pdf','правила проезда · приказ № 40','п. 6.1.1: тариф определяется по моменту въезда; п. 6.11: развязки оплачиваются отдельно.')]
 sources=[{'label':label,'url':URL+FILES[name],'local':'sources/'+name,'status':note} for name,label,note in source_entries]
 sources.insert(0,{'label':'зачем снижают цены · объявление оператора от 27 ноября','url':'https://nch-spb.com/media/news/stoimost-proezda-po-zsd-snizitsya-na-chasti-marshrutov-05-12-2026-na-magistrali-menyayutsya-tarify/','status':'сезонная акция для стимулирования спроса на менее востребованных направлениях.'})
 sources.insert(1,{'label':'тот же анонс в канале ЗСД','url':'https://t.me/zsd_mss/945','status':'дублирует объявление и объяснение оператора; удобно, если сайт мсс не открывается.'})
 data={'checkedAt':'2026-12-02','effectiveAt':'2026-12-05','promoThrough':'2027-03-05','verifiedThrough':'2027-04-04',
 'points':[{'id':key,'label':label} for key,label in POINTS],'matrix':records,'options':options,'sources':sources,
 'coverage':{'routes':len(records),'seasonalRoutes':len(promo),'timeBands':2,'basis':'official-pdf'}}
 (ROOT/'data.js').write_text('/* Generated from official source PDFs. See sources/manifest.json. */\n(function(root){\nconst data = '+json.dumps(data,ensure_ascii=False,indent=2)+';\nif(typeof module!=="undefined"&&module.exports)module.exports=data;else root.ZSD_DATA=data;\n})(typeof globalThis!=="undefined"?globalThis:this);\n')
 manifest={'checkedAt':'2026-12-02','index':'https://whsd.ru/dokumentyi,-svyazannyie-s-platnyim-proezdom-po-zsd','files':[
 {'file':name,'url':URL+remote,'sha256':hashlib.sha256((SOURCES/name).read_bytes()).hexdigest()} for name,remote in FILES.items()]}
 (SOURCES/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
 print('official routes:',len(records),'seasonal routes:',len(promo))
 for key in ['shkip>shuval','shuval>shkip','south>shkip','shkip>south','leninsky>shuval','shkip>makar']:print(key,records[key])
if __name__=='__main__':main()
