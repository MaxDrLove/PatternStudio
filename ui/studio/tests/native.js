import {chromium} from 'playwright-core';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';

async function connectStudio(cwd) {
  const file=resolve(cwd,'profile','EBWebView','DevToolsActivePort');
  const deadline=Date.now()+15000;
  while(Date.now()<deadline) {
    try {
      const [port,path]=(await readFile(file,'utf8')).split(/\r?\n/);
      if(/^\d+$/.test(port)&&/^\/devtools\/browser\/[\w-]+$/.test(path))
        return await chromium.connectOverCDP(`ws://127.0.0.1:${port}${path}`,{timeout:5000});
    } catch(error) {
      if(error.code!=='ENOENT'&&!/ECONNREFUSED|ECONNRESET|socket hang up/.test(error.message))throw error;
    }
    await delay(100);
  }
  throw new Error('The test WebView2 did not publish a browser endpoint.');
}

async function chooseFile(page,title,path) {
  try {
    await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-File',
      resolve(import.meta.dirname,'nativeDialog.ps1'),title],{timeout:15000,env:{...process.env,STUDIO_TEST_FILE:path??''}});
  } catch(error) {
    throw new Error(`${error.message}\nStudio status: ${await page.locator('footer').innerText()}`,{cause:error});
  }
}

test('native WinUI bridge preserves applied edits and opens and saves Windows project files',async()=>{
  const cwd=process.env.STUDIO_TEST_DIR;
  assert.ok(cwd&&/^[1-9]\d*$/.test(process.env.STUDIO_TEST_PID??''));
  const browser=await connectStudio(cwd);
  try {
    const context=browser.contexts()[0];
    const page=context.pages()[0]??await context.waitForEvent('page',{timeout:8000});
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    const waitForStatus=text=>page.locator('footer').filter({hasText:text}).waitFor();
    const assign=async name=>{
      await click('Production launch');
      await page.getByLabel('Assigned to',{exact:true}).fill(name);
      await click('Save production launch');
    };
    await page.waitForURL('https://patternstudio.invalid/index.html');
    await page.locator('.studio-dashboard').waitFor();
    assert.equal(await page.locator('aside h2').innerText(),'Dashboard');
    assert.match(await page.locator('.dashboard-hero').innerText(),/Jersey T-shirt/);
    assert.equal(await page.locator('.dashboard-preview svg path').count(),3);
    await click('Sewing');
    await page.getByRole('heading',{name:'Jersey T-shirt guide',exact:true}).waitFor();
    assert.equal(await page.locator('aside .sewing-index button').count(),6);
    await page.locator('aside').getByRole('button',{name:'Attach sleeves flat',exact:true}).click();
    assert.equal(await page.locator('h3:focus').innerText(),'2. Attach sleeves flat');
    await click('Cutting');
    const placements=await page.locator('.cutting-viewport [data-layout-id]').count();
    assert.equal(placements,4);
    assert.ok(await page.getByRole('button',{name:'Print cutting layout',exact:true}).isEnabled());
    await click('Project');
    await click('Privacy and licenses');
    await page.locator('dialog.notices p').filter({hasText:'PatternStudio privacy notice'}).waitFor();
    await page.getByLabel('Document',{exact:true}).selectOption('WebView2.LICENSE.txt');
    await page.locator('dialog.notices p').filter({hasText:/Microsoft/}).waitFor();
    await click('Close');
    await click('Dashboard');
    await click('Apply to pattern');
    await waitForStatus('Changes applied to pattern');
    await click('Discard changes');
    await waitForStatus('no unapplied changes');

    await assign('Native round-trip');
    await click('Approve prototype');
    await click('Apply to pattern');
    await waitForStatus('Changes applied to pattern');
    await page.reload();
    const card=page.locator('.studio-dashboard .current-project');
    await card.waitFor();
    assert.match(await card.innerText(),/Native round-trip/);
    assert.doesNotMatch(await card.innerText(),/Prototype approval required/);

    await assign('Cancelled draft');
    await page.locator('#save-project').evaluate(button=>button.click());
    await chooseFile(page,'Save project');
    await page.waitForFunction(()=>!document.querySelector('#save-project').disabled);
    await click('Discard changes');
    await card.waitFor();
    assert.match(await card.innerText(),/Native round-trip/);

    const projectPath=resolve(cwd,'Échantillon.patproj');
    await page.locator('#save-project').evaluate(button=>button.click());
    await chooseFile(page,'Save project',projectPath);
    await waitForStatus('Saved: Échantillon.patproj');
    const saved=JSON.parse(await readFile(projectPath,'utf8'));
    assert.equal(saved.studio.design.kind,'tshirt');
    assert.equal(saved.studio.layout.placements.length,placements);
    assert.equal(saved.studio.workshop.projects[0].launch.assignee,'Native round-trip');
    assert.equal((await readdir(cwd)).some(name=>name.includes('.tmp.')),false);

    await assign('Keyboard save');
    await page.keyboard.press('Control+s');
    await waitForStatus('Saved: Échantillon.patproj');
    assert.equal(JSON.parse(await readFile(projectPath,'utf8')).studio.workshop.projects[0].launch.assignee,'Keyboard save');
    await click('Dashboard');
    assert.match(await card.innerText(),/Keyboard save/);

    await page.locator('#open-project').evaluate(button=>button.click());
    await chooseFile(page,'Open project');
    await page.waitForFunction(()=>!document.querySelector('#open-project').disabled);
    assert.match(await card.innerText(),/Keyboard save/);

    const invalid=resolve(cwd,'Invalid.patproj');
    await writeFile(invalid,'{"version":99}');
    await page.locator('#open-project').evaluate(button=>button.click());
    await chooseFile(page,'Open project',invalid);
    await waitForStatus('Unknown project version');
    assert.match(await card.innerText(),/Keyboard save/);

    const external=JSON.stringify({...saved,garment_name:'Edited outside PatternStudio'});
    await writeFile(projectPath,external);
    await assign('Keep my work');
    await page.keyboard.press('Control+s');
    await waitForStatus('changed outside PatternStudio');
    assert.equal(await readFile(projectPath,'utf8'),external);
    const copy=resolve(cwd,'Copy.patproj');
    await page.keyboard.press('Control+Shift+s');
    await chooseFile(page,'Save project as',copy);
    await waitForStatus('Saved: Copy.patproj');
    assert.equal(JSON.parse(await readFile(copy,'utf8')).studio.workshop.projects[0].launch.assignee,'Keep my work');
    assert.equal(await readFile(projectPath,'utf8'),external);

    const legacy=resolve(cwd,'Legacy.patproj');
    delete saved.studio;
    saved.garment_name='Legacy native file';
    await writeFile(legacy,'\uFEFF'+JSON.stringify(saved));
    await page.locator('#open-project').evaluate(button=>button.click());
    await chooseFile(page,'Open project',legacy);
    await waitForStatus('Opened: Legacy.patproj');
    assert.match(await page.locator('.dashboard-hero').innerText(),/Legacy native file/);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
});
