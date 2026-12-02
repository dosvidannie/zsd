const path=require('node:path'),fs=require('node:fs');
const {chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.ZSD_CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  const svg=fs.readFileSync(path.resolve(__dirname,'../icons/icon.svg'),'utf8');
  for(const [size,name] of [[192,'icon-192.png'],[512,'icon-512.png'],[180,'apple-touch-icon.png']]){
   const page=await browser.newPage({viewport:{width:size,height:size},deviceScaleFactor:1});
   await page.setContent(`<html><head><style>html,body{margin:0;width:${size}px;height:${size}px;overflow:hidden}svg{width:${size}px;height:${size}px}</style></head><body>${svg}</body></html>`);
   await page.screenshot({path:path.resolve(__dirname,'../icons',name)});await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
