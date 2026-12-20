const { chromium } = await import(process.env.RUNN_PREVIEW_PLAYWRIGHT);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({viewport:{width:830,height:810},deviceScaleFactor:2});
  await page.context().route('**/*',route=>{
    const url=new URL(route.request().url());
    return url.origin==='http://127.0.0.1:48237'?route.continue():route.abort();
  });
  page.on('pageerror',e=>console.error('preview page error:',e.message));
  await page.goto('http://127.0.0.1:48237/');
  const idle=page.frameLocator('iframe').nth(0),example=page.frameLocator('iframe').nth(1);
  await idle.getByRole('button',{name:'Pradėti',exact:true}).waitFor({state:'visible'});
  await example.getByRole('button',{name:'Pristabdyti',exact:true}).waitFor({state:'visible'});
  for(const name of ['Prieš startą','Įrašymo pavyzdys']){
    const i=name==='Prieš startą'?0:1;
    const frame=page.frameLocator('iframe').nth(i);
    const link=frame.locator('.ritmas-shell-tabs').getByRole('link',{name:'Įrašyti',exact:true});
    await link.waitFor({state:'visible'});
    if((await link.innerText()).trim())throw new Error('Record link unexpectedly displays a text label');
    const widths=await frame.locator('html').evaluate(el=>({page:el.scrollWidth,screen:el.clientWidth}));
    if(widths.page>widths.screen+1)throw new Error('Horizontal overflow: '+JSON.stringify(widths));
  }
  await page.locator('iframe').nth(0).screenshot({path:'RUNN-Android-pries-starta.png'});
  await page.locator('iframe').nth(1).screenshot({path:'RUNN-Android-irasymo-pavyzdys.png'});
} finally { await browser.close(); }
